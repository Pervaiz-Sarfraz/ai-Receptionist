const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { requireTwilioSignature, sendSMS, generateCallTwiML, generateGatherTwiML, generateHangupTwiML } = require('../services/twilio');
const { processMessage, extractJobData, summarizeCall, generateMissedCallText, generateConfirmationSMS } = require('../services/ai');
const { checkAvailability, createCalendarEvent } = require('../services/calendar');
const { scheduleFollowups } = require('../services/scheduler');
const logger = require('../utils/logger');

// Verify Twilio cryptographic signature on all webhook endpoints
router.use(requireTwilioSignature);

/** Normalize phones so +1..., 1..., and bare digits still match. */
function normalizePhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  return digits;
}

// ─── Helper: get business by Twilio phone number ────────────────────────────
async function getBusinessByPhone(toNumber) {
  const supabase = getSupabase();
  const { data } = await supabase
    .from('businesses')
    .select('*')
    .eq('phone', toNumber)
    .maybeSingle();
  if (data) return data;

  // Match ignoring formatting (+, spaces, dashes)
  const want = normalizePhone(toNumber);
  if (want) {
    const { data: all } = await supabase.from('businesses').select('*');
    const match = (all || []).find((b) => normalizePhone(b.phone) === want);
    if (match) return match;
  }

  // Fallback for single-tenant / dev testing when TWILIO_PHONE_NUMBER is used
  const twilioPhone = process.env.TWILIO_PHONE_NUMBER;
  if (toNumber && (toNumber === twilioPhone || normalizePhone(toNumber) === normalizePhone(twilioPhone))) {
    const { data: fallback } = await supabase
      .from('businesses')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return fallback || null;
  }
  return null;
}

// ─── Helper: get or create lead ─────────────────────────────────────────────
async function getOrCreateLead(businessId, phone, name = null) {
  const supabase = getSupabase();
  let { data: lead } = await supabase
    .from('leads')
    .select('*')
    .eq('business_id', businessId)
    .eq('phone', phone)
    .maybeSingle();

  if (!lead) {
    const { data: newLead, error } = await supabase
      .from('leads')
      .insert({ business_id: businessId, phone, name, source: 'call' })
      .select()
      .single();
    if (error) throw new Error(`Lead create failed: ${error.message}`);
    lead = newLead;
  }
  return lead;
}

// ─── Helper: get or create SMS conversation ─────────────────────────────────
async function getOrCreateConversation(businessId, leadId, channel = 'sms') {
  const supabase = getSupabase();

  // Find active conversation from last 24h
  const { data: existing } = await supabase
    .from('conversations')
    .select('*')
    .eq('business_id', businessId)
    .eq('lead_id', leadId)
    .eq('channel', channel)
    .eq('status', 'active')
    .gte('updated_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  if (existing) return existing;

  const { data: convo } = await supabase
    .from('conversations')
    .insert({
      business_id: businessId,
      lead_id: leadId,
      channel,
      messages: [],
      state: {},
    })
    .select()
    .single();

  return convo;
}

// ─── Emit real-time update ───────────────────────────────────────────────────
function emitUpdate(app, businessId, event, data) {
  const io = app.get('io');
  if (io) io.to(`business:${businessId}`).emit(event, data);
}

// ════════════════════════════════════════════════════════════════════════════
// INBOUND CALL — Step 1: Twilio calls this when someone dials the number
// ════════════════════════════════════════════════════════════════════════════
router.post('/voice/inbound', async (req, res) => {
  res.type('text/xml');

  try {
    const { To, From, CallSid } = req.body;
    const isOutboundTest = From && From === process.env.TWILIO_PHONE_NUMBER;
    const businessPhone = isOutboundTest ? From : To;
    const customerPhone = isOutboundTest ? To : From;
    const business = await getBusinessByPhone(businessPhone);

    if (!business) {
      logger.warn(`No business found for phone: ${businessPhone}`);
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, this number is not configured. Goodbye.</Say><Hangup/></Response>`);
      return;
    }

    const supabase = getSupabase();
    const lead = await getOrCreateLead(business.id, customerPhone);
    if (!lead) {
      throw new Error(`Failed to get/create lead for ${customerPhone}`);
    }

    // Create call record (upsert-friendly if Twilio retries the same CallSid)
    let { data: call, error: callErr } = await supabase
      .from('calls')
      .insert({
        business_id: business.id,
        lead_id: lead.id,
        call_sid: CallSid,
        from_number: customerPhone,
        to_number: businessPhone,
        direction: isOutboundTest ? 'outbound' : 'inbound',
        status: 'in-progress',
      })
      .select()
      .single();

    if (callErr || !call) {
      const { data: existing } = await supabase
        .from('calls')
        .select('*')
        .eq('call_sid', CallSid)
        .maybeSingle();
      call = existing;
      if (!call) throw new Error(callErr?.message || 'Failed to create call record');
    }

    // Emit to dashboard
    emitUpdate(req.app, business.id, 'call:new', { call, lead });

    // Create a conversation for this call (skip if one already exists for this call)
    const { data: existingConvo } = await supabase
      .from('conversations')
      .select('id')
      .eq('call_id', call.id)
      .maybeSingle();

    if (!existingConvo) {
      const { error: convoErr } = await supabase.from('conversations').insert({
        business_id: business.id,
        lead_id: lead.id,
        call_id: call.id,
        channel: 'call',
        messages: [],
        state: { callSid: CallSid },
      });
      if (convoErr) throw new Error(`Conversation create failed: ${convoErr.message}`);
    }

    const greeting = business.greeting || `Thank you for calling ${business.name}! How can I help you today?`;
    logger.info(`Voice inbound OK business=${business.name} from=${customerPhone} callSid=${CallSid}`);
    res.send(generateCallTwiML({ action: 'greet', businessName: business.name, greeting }));
  } catch (err) {
    logger.error(`Voice inbound error: ${err.message}`, { stack: err.stack });
    res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>We're experiencing technical difficulties. Please call back shortly.</Say><Hangup/></Response>`);
  }
});

// ════════════════════════════════════════════════════════════════════════════
// INBOUND CALL — Step 2: AI processes each spoken input
// ════════════════════════════════════════════════════════════════════════════
router.post('/voice/gather', async (req, res) => {
  res.type('text/xml');

  try {
    const { CallSid, SpeechResult, To, From } = req.body;
    const isOutboundTest = From && From === process.env.TWILIO_PHONE_NUMBER;
    const business = await getBusinessByPhone(isOutboundTest ? From : To);
    if (!business) return res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`);

    const supabase = getSupabase();

    // Find the conversation for this call
    const { data: call } = await supabase
      .from('calls')
      .select('*, conversations(*)')
      .eq('call_sid', CallSid)
      .single();

    const { data: conversation } = await supabase
      .from('conversations')
      .select('*')
      .eq('call_id', call?.id)
      .single();

    if (!conversation) {
      return res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Thank you for calling. Goodbye.</Say><Hangup/></Response>`);
    }

    const userMessage = SpeechResult || "(no speech detected)";

    // Add user message to conversation
    const updatedMessages = [
      ...(conversation.messages || []),
      { role: 'user', content: userMessage, timestamp: new Date().toISOString() },
    ];

    // Get AI response
    const aiReply = await processMessage({
      business,
      conversation: { ...conversation, messages: updatedMessages },
      userMessage,
      channel: 'call',
    });

    // Add AI response
    updatedMessages.push({ role: 'assistant', content: aiReply, timestamp: new Date().toISOString() });

    // Check if booking should be wrapped up (simple heuristic: 6+ exchanges)
    const isWrapping = updatedMessages.length >= 12;

    // Save updated conversation
    await supabase
      .from('conversations')
      .update({ messages: updatedMessages })
      .eq('id', conversation.id);

    if (isWrapping) {
      // Try to extract and save job data
      const jobData = await extractJobData(updatedMessages);
      if (jobData) {
        await supabase
          .from('conversations')
          .update({ state: jobData, status: 'completed' })
          .eq('id', conversation.id);
      }

      res.send(generateHangupTwiML({
        message: aiReply + ' We will send you a confirmation SMS shortly. Thank you and have a great day!',
      }));
    } else {
      res.send(generateGatherTwiML({ message: aiReply }));
    }

  } catch (err) {
    logger.error(`Voice gather error: ${err.message}`, { stack: err.stack });
    res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>I'm having trouble right now. Someone will call you back shortly. Goodbye.</Say><Hangup/></Response>`);
  }
});

// ════════════════════════════════════════════════════════════════════════════
// CALL STATUS CALLBACK — Twilio notifies when a call ends
// ════════════════════════════════════════════════════════════════════════════
router.post('/voice/status', async (req, res) => {
  res.sendStatus(204);
  try {
    const { CallSid, CallStatus, CallDuration, To, From } = req.body;
    const supabase = getSupabase();

    const { data: call } = await supabase
      .from('calls')
      .select('*, businesses(*), leads(*)')
      .eq('call_sid', CallSid)
      .single();

    if (!call) return;

    const missed = ['no-answer', 'busy', 'failed', 'canceled'].includes(CallStatus);

    await supabase.from('calls').update({
      status: CallStatus,
      duration: parseInt(CallDuration) || 0,
      missed,
      ended_at: new Date().toISOString(),
    }).eq('call_sid', CallSid);

    const business = call.businesses;
    const lead = call.leads;
    const customerPhone = call.from_number || From;

    // Missed call → send automatic text-back
    if (missed && !call.textback_sent) {
      const textback = await generateMissedCallText(business, customerPhone);
      await sendSMS({ to: customerPhone, body: textback });

      await supabase.from('calls').update({ textback_sent: true }).eq('id', call.id);

      await supabase.from('messages').insert({
        business_id: business.id,
        lead_id: lead?.id,
        call_id: call.id,
        from_number: business.phone,
        to_number: customerPhone,
        body: textback,
        direction: 'outbound',
        type: 'missed_call',
        status: 'sent',
      });

      // Schedule a follow-up if no reply in 2 hours
      await scheduleFollowups({
        businessId: business.id,
        leadId: lead?.id,
        type: 'no_response',
        scheduledFor: new Date(Date.now() + 2 * 60 * 60 * 1000),
        message: textback,
      });

      emitUpdate(req.app, business.id, 'call:missed', { call, lead, textbackSent: true });
    }

    // Update lead status
    if (lead && missed) {
      await supabase.from('leads').update({ status: 'new', updated_at: new Date().toISOString() }).eq('id', lead.id);
    }

    // Real-time dashboard update
    emitUpdate(req.app, business.id, 'call:ended', { callSid: CallSid, status: CallStatus, missed });

  } catch (err) {
    logger.error('Call status callback error:', err.message);
  }
});

// ════════════════════════════════════════════════════════════════════════════
// INBOUND SMS — Customer texts the business number
// ════════════════════════════════════════════════════════════════════════════
router.post('/sms/inbound', async (req, res) => {
  res.type('text/xml');
  res.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`); // Acknowledge immediately

  try {
    const { To, From, Body, MessageSid, NumMedia, MediaUrl0 } = req.body;
    const business = await getBusinessByPhone(To);
    if (!business) return;

    const supabase = getSupabase();
    const lead = await getOrCreateLead(business.id, From);

    // Store incoming message
    const mediaUrls = NumMedia > 0 ? [MediaUrl0].filter(Boolean) : [];
    await supabase.from('messages').insert({
      business_id: business.id,
      lead_id: lead.id,
      message_sid: MessageSid,
      from_number: From,
      to_number: To,
      body: Body,
      media_urls: mediaUrls,
      direction: 'inbound',
      type: 'general',
      status: 'received',
    });

    // Get/create conversation
    const conversation = await getOrCreateConversation(business.id, lead.id, 'sms');

    // Add customer message to history
    const updatedMessages = [
      ...(conversation.messages || []),
      { role: 'user', content: Body, timestamp: new Date().toISOString(), media: mediaUrls },
    ];

    // AI response
    const aiReply = await processMessage({
      business,
      conversation: { ...conversation, messages: updatedMessages },
      userMessage: Body,
      channel: 'sms',
    });

    updatedMessages.push({ role: 'assistant', content: aiReply, timestamp: new Date().toISOString() });

    // Update conversation
    await supabase.from('conversations').update({
      messages: updatedMessages,
      updated_at: new Date().toISOString(),
    }).eq('id', conversation.id);

    // Send SMS reply
    const sentMsg = await sendSMS({ to: From, body: aiReply });

    await supabase.from('messages').insert({
      business_id: business.id,
      lead_id: lead.id,
      message_sid: sentMsg.sid,
      from_number: To,
      to_number: From,
      body: aiReply,
      direction: 'outbound',
      type: 'general',
      status: 'sent',
    });

    // Try to extract job data after a few exchanges
    if (updatedMessages.length >= 6) {
      const jobData = await extractJobData(updatedMessages);
      if (jobData?.booking_confirmed || jobData?.customer_name) {
        await supabase.from('conversations').update({ state: jobData }).eq('id', conversation.id);

        // Auto-create a booking if we have enough data
        if (jobData.booking_confirmed && jobData.preferred_date) {
          await autoCreateBooking({ business, lead, conversation, jobData, supabase, app: req.app });
        }
      }
    }

    // Real-time update
    emitUpdate(req.app, business.id, 'sms:new', { from: From, body: Body, reply: aiReply, lead });

  } catch (err) {
    logger.error('SMS inbound error:', err.message);
  }
});

// ─── Auto-create booking from AI-extracted data ──────────────────────────────
async function autoCreateBooking({ business, lead, conversation, jobData, supabase, app }) {
  try {
    const scheduledAt = new Date(`${jobData.preferred_date} ${jobData.preferred_time || '09:00'}`);

    // Check availability
    const avail = await checkAvailability({
      businessId: business.id,
      dateTime: scheduledAt,
      durationMin: 60,
    });

    if (!avail.available) {
      logger.info(`Slot not available for ${business.name}: ${avail.reason}`);
      return;
    }

    // Update lead info
    if (jobData.customer_name) {
      await supabase.from('leads').update({
        name: jobData.customer_name,
        address: jobData.customer_address,
        status: 'booked',
      }).eq('id', lead.id);
    }

    // Create booking
    const { data: booking } = await supabase.from('bookings').insert({
      business_id: business.id,
      lead_id: lead.id,
      service_type: jobData.service_type || 'General Service',
      description: jobData.description,
      address: jobData.customer_address,
      scheduled_at: scheduledAt.toISOString(),
      urgency: jobData.urgency || 'normal',
      status: 'confirmed',
    }).select().single();

    // Google Calendar event
    const eventId = await createCalendarEvent({ businessId: business.id, booking, lead });
    if (eventId) {
      await supabase.from('bookings').update({ google_event_id: eventId }).eq('id', booking.id);
    }

    // Send confirmation SMS
    const confirmSMS = generateConfirmationSMS(business, booking, lead);
    await sendSMS({ to: lead.phone, body: confirmSMS });

    await supabase.from('messages').insert({
      business_id: business.id,
      lead_id: lead.id,
      booking_id: booking.id,
      from_number: business.phone,
      to_number: lead.phone,
      body: confirmSMS,
      direction: 'outbound',
      type: 'confirmation',
      status: 'sent',
    });

    // Schedule 24h reminder
    const { scheduleFollowups } = require('../services/scheduler');
    const reminderTime = new Date(scheduledAt.getTime() - 24 * 60 * 60 * 1000);
    if (reminderTime > new Date()) {
      await scheduleFollowups({
        businessId: business.id,
        leadId: lead.id,
        bookingId: booking.id,
        type: 'reminder',
        scheduledFor: reminderTime,
      });
    }

    emitUpdate(app, business.id, 'booking:new', { booking, lead });
    logger.info(`✅ Auto-created booking ${booking.id} for ${lead.phone}`);
  } catch (err) {
    logger.error('Auto-create booking failed:', err.message);
  }
}

// ════════════════════════════════════════════════════════════════════════════
// SMS DELIVERY STATUS — Track message delivery
// ════════════════════════════════════════════════════════════════════════════
router.post('/sms/status', async (req, res) => {
  res.sendStatus(204);
  try {
    const { MessageSid, MessageStatus } = req.body;
    const supabase = getSupabase();
    await supabase.from('messages').update({ status: MessageStatus }).eq('message_sid', MessageSid);
  } catch (err) {
    logger.error('SMS status callback error:', err.message);
  }
});

module.exports = router;
