const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { requireTwilioSignature, sendSMS, generateCallTwiML, generateGatherTwiML, generateHangupTwiML, gatherSpeechHints } = require('../services/twilio');
const { processMessage, extractJobData, summarizeCall, generateMissedCallText, generateConfirmationSMS } = require('../services/ai');
const { checkAvailability, createCalendarEvent } = require('../services/calendar');
const { scheduleFollowups } = require('../services/scheduler');
const logger = require('../utils/logger');
const { fromZonedTime, toZonedTime } = require('date-fns-tz');

// Log every incoming webhook hit before signature validation for visibility
router.use((req, res, next) => {
  const sid = req.body?.CallSid || req.body?.MessageSid || 'n/a';
  const from = req.body?.From || 'n/a';
  const to = req.body?.To || 'n/a';
  const hasSig = Boolean(req.headers['x-twilio-signature']);
  logger.info(`[Webhook] ${req.method} ${req.originalUrl} sid=${sid} from=${from} to=${to} sig=${hasSig}`);
  next();
});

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

function conversationTranscript(messages = []) {
  return messages.map((message) => {
    const speaker = message.role === 'user' ? 'Caller'
      : message.role === 'assistant' ? 'AI'
        : 'Call';
    return `${speaker}: ${message.content}`;
  }).join('\n');
}

function parseClockTime(value) {
  const match = String(value || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const meridiem = match[3]?.toLowerCase();
  if (minute > 59 || hour > (meridiem ? 12 : 23) || hour < 0 || (meridiem && hour < 1)) return null;
  if (meridiem === 'pm' && hour !== 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  return { hour, minute };
}

function nextBusinessOpening(business, now = new Date()) {
  const timezone = business.timezone || 'America/New_York';
  const opening = parseClockTime(business.hours_start || '8:00 AM') || { hour: 8, minute: 0 };
  const configuredDays = (business.business_days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])
    .map(day => String(day).slice(0, 3).toLowerCase());
  const localNow = toZonedTime(now, timezone);

  for (let offset = 0; offset < 14; offset += 1) {
    const localCandidate = new Date(localNow);
    localCandidate.setDate(localCandidate.getDate() + offset);
    localCandidate.setHours(opening.hour, opening.minute, 0, 0);
    const weekday = localCandidate.toLocaleDateString('en-US', { weekday: 'short' }).toLowerCase();
    if (!configuredDays.includes(weekday)) continue;
    const candidate = fromZonedTime(localCandidate, timezone);
    if (candidate > now) return candidate;
  }

  return new Date(now.getTime() + 60 * 60 * 1000);
}

function requestedAppointmentTime(jobData, business, now = new Date()) {
  const timezone = business.timezone || 'America/New_York';
  const dateMatch = String(jobData.preferred_date || '').match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const clock = parseClockTime(jobData.preferred_time);
  if (dateMatch) {
    const opening = parseClockTime(business.hours_start || '8:00 AM') || { hour: 8, minute: 0 };
    const localDate = new Date(`${dateMatch[1]}T00:00:00`);
    localDate.setHours(clock?.hour ?? opening.hour, clock?.minute ?? opening.minute, 0, 0);
    const requested = fromZonedTime(localDate, timezone);
    if (requested > now) return requested;
  }
  return nextBusinessOpening(business, now);
}

function hasServiceRequestDetails(jobData) {
  return Boolean(
    jobData.customer_phone &&
    jobData.customer_address &&
    jobData.service_type &&
    jobData.description
  );
}

function askedForCallerPhone(message = '') {
  const text = String(message).toLowerCase();
  return /\bwhat(?:'s| is)\s+(?:my|the)\s+(?:current\s+)?(?:phone\s+)?number\b/.test(text) ||
    /\b(?:tell me|read back|can you tell me|do you know)\b.{0,50}\b(?:phone number|caller id|number.{0,25}(?:calling from|called from|for this call))\b/.test(text) ||
    /\bwhat\b.{0,40}\b(?:phone number|caller id|number.{0,25}(?:calling from|called from))\b/.test(text);
}

function asksForAdditionalServiceRequest(message = '') {
  const text = String(message).toLowerCase();
  return /\b(?:another|additional|separate|second|one more|different)\s+(?:appointment|visit|booking)\b/.test(text) ||
    /\b(?:another|additional|separate|second|one more)\s+service\s+(?:visit|appointment|call)\b/.test(text) ||
    /\b(?:book|schedule)\b.{0,40}\b(?:another|additional|separate|second|one more)\b.{0,30}\b(?:appointment|visit|booking)\b/.test(text);
}

async function ensureCallServiceRequest({ call, business, lead, jobData, supabase, app }) {
  if (!call?.id || !hasServiceRequestDetails(jobData)) return { booking: null, created: false };

  // A call can contain more than one service request. Only update the active
  // request referenced by conversation state; never select an arbitrary booking
  // by call_id and overwrite a previously saved appointment.
  let existing = null;
  if (jobData.booking_id) {
    const { data } = await supabase
      .from('bookings')
      .select('*')
      .eq('id', jobData.booking_id)
      .eq('business_id', business.id)
      .eq('call_id', call.id)
      .maybeSingle();
    existing = data;
  }
  if (existing) {
    if (existing.status !== 'pending') return { booking: existing, created: false };
    const emergency = jobData.urgency === 'emergency';
    const hasRequestedSlot = Boolean(jobData.preferred_date || jobData.preferred_time);
    const updates = {
      service_type: jobData.service_type,
      description: jobData.description,
      address: jobData.customer_address,
      urgency: emergency ? 'emergency' : (jobData.urgency || existing.urgency || 'normal'),
      notes: emergency
        ? 'Emergency request. Contact the customer and dispatch a technician as soon as possible.'
        : hasRequestedSlot
          ? 'Pending customer confirmation. The requested time has not been confirmed by the team.'
          : 'Pending scheduling. The caller did not provide a preferred appointment time; contact them to confirm one.',
      updated_at: new Date().toISOString(),
    };
    if (emergency) updates.scheduled_at = new Date().toISOString();
    else if (hasRequestedSlot) updates.scheduled_at = requestedAppointmentTime(jobData, business).toISOString();

    const { data: updatedBooking, error } = await supabase
      .from('bookings')
      .update(updates)
      .eq('id', existing.id)
      .select()
      .single();
    if (!error && updatedBooking) {
      if (lead?.id) {
        await supabase.from('leads').update({
          ...(jobData.customer_name ? { name: jobData.customer_name } : {}),
          address: jobData.customer_address,
          status: 'booked',
          updated_at: new Date().toISOString(),
        }).eq('id', lead.id);
      }
      const io = app?.get('io');
      if (io) io.to(`business:${business.id}`).emit('booking:updated', { booking: updatedBooking, lead });
      return { booking: updatedBooking, created: false };
    }
    return { booking: existing, created: false };
  }

  try {
    const emergency = jobData.urgency === 'emergency';
    const now = new Date();
    const scheduledAt = emergency ? now : requestedAppointmentTime(jobData, business, now);
    const hasRequestedSlot = Boolean(jobData.preferred_date || jobData.preferred_time);
    const notes = emergency
      ? 'Emergency request. Contact the customer and dispatch a technician as soon as possible.'
      : hasRequestedSlot
        ? 'Pending customer confirmation. The requested time has not been confirmed by the team.'
        : 'Pending scheduling. The caller did not provide a preferred appointment time; contact them to confirm one.';

    const { data: booking, error } = await supabase.from('bookings').insert({
      business_id: business.id,
      lead_id: lead?.id || call.lead_id,
      call_id: call.id,
      service_type: jobData.service_type,
      description: jobData.description,
      address: jobData.customer_address,
      scheduled_at: scheduledAt.toISOString(),
      duration_min: 60,
      status: 'pending',
      urgency: emergency ? 'emergency' : (jobData.urgency || 'normal'),
      notes,
    }).select().single();
    if (error) throw error;

    if (lead?.id) {
      await supabase.from('leads').update({
        ...(jobData.customer_name ? { name: jobData.customer_name } : {}),
        address: jobData.customer_address,
        status: 'booked',
        updated_at: now.toISOString(),
      }).eq('id', lead.id);
    }

    const io = app?.get('io');
    if (io) io.to(`business:${business.id}`).emit('booking:new', { booking, lead });
    logger.info(`Created pending call request ${booking.id} for call ${call.call_sid}`);
    return { booking, created: true };
  } catch (err) {
    logger.error('Failed to create pending call request:', err.message);
    return { booking: null, created: false };
  }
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
    const greeting = business.greeting || `Thank you for calling ${business.name}! How can I help you today?`;
    const greetingMessage = {
      role: 'assistant',
      content: greeting,
      timestamp: new Date().toISOString(),
    };
    const { data: existingConvo } = await supabase
      .from('conversations')
      .select('id, messages')
      .eq('call_id', call.id)
      .maybeSingle();

    if (!existingConvo) {
      const { error: convoErr } = await supabase.from('conversations').insert({
        business_id: business.id,
        lead_id: lead.id,
        call_id: call.id,
        channel: 'call',
        messages: [greetingMessage],
        state: { callSid: CallSid, customer_phone: customerPhone },
      });
      if (convoErr) throw new Error(`Conversation create failed: ${convoErr.message}`);
    } else if (!(existingConvo.messages || []).length) {
      await supabase.from('conversations').update({
        messages: [greetingMessage],
        state: { callSid: CallSid, customer_phone: customerPhone },
      }).eq('id', existingConvo.id);
    }

    logger.info(`Voice inbound OK business=${business.name} from=${customerPhone} callSid=${CallSid}`);
    res.send(generateCallTwiML({
      action: 'greet',
      businessName: business.name,
      greeting,
      speechHints: gatherSpeechHints(business.service_types),
    }));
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
      .select('*, conversations(*), leads(*)')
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

    const callerPhone = call?.from_number || (isOutboundTest ? To : From);
    const speech = String(SpeechResult || '').trim();
    const timestamp = new Date().toISOString();
    const messages = [...(conversation.messages || [])];

    if (!speech) {
      const diagnostic = {
        role: 'system',
        event: 'no_speech',
        content: 'Twilio did not return recognized speech for this listening turn.',
        timestamp,
      };
      const retryReply = "Sorry, I didn't catch that. Please say that once more.";
      messages.push(diagnostic, { role: 'assistant', content: retryReply, timestamp: new Date().toISOString() });
      await supabase.from('conversations').update({ messages, updated_at: new Date().toISOString() }).eq('id', conversation.id);
      await supabase.from('calls').update({ transcript: conversationTranscript(messages) }).eq('id', call.id);
      res.send(generateGatherTwiML({ message: retryReply, speechHints: gatherSpeechHints(business.service_types) }));
      return;
    }

    logger.info(`[Voice Gather] callSid=${CallSid} recognized ${speech.length} characters`);
    messages.push({ role: 'user', content: speech, timestamp });

    // Generate the next short spoken turn and extract job details in parallel.
    const [draftReply, extracted] = await Promise.all([
      processMessage({
        business,
        conversation: { ...conversation, messages, callerPhone },
        userMessage: speech,
        channel: 'call',
      }),
      extractJobData(messages, { callerPhone, timeZone: business.timezone || 'America/New_York' }),
    ]);

    let jobData = { ...(conversation.state || {}) };
    const startsNewRequest = Boolean(jobData.booking_id) && (
      extracted?.new_service_request === true || asksForAdditionalServiceRequest(speech)
    );
    if (startsNewRequest) {
      // Keep caller identity, but don't carry appointment-specific fields into
      // the next request. The prior booking remains linked to its own ID.
      jobData = {
        customer_name: jobData.customer_name || null,
        customer_phone: jobData.customer_phone || callerPhone,
        urgency: 'normal',
        preferred_date: null,
        preferred_time: null,
        request_created: false,
        booking_id: null,
      };
    }
    for (const [key, value] of Object.entries(extracted || {})) {
      if (key === 'new_service_request') continue;
      if (value !== null && value !== undefined && value !== '') jobData[key] = value;
    }
    jobData.customer_phone = jobData.customer_phone || callerPhone;
    jobData.new_service_request = false;

    const request = await ensureCallServiceRequest({
      call,
      business,
      lead: call.leads,
      jobData,
      supabase,
      app: req.app,
    });

    let aiReply = draftReply;
    if (request.created) {
      jobData.request_created = true;
      jobData.booking_id = request.booking.id;
      aiReply = jobData.urgency === 'emergency'
        ? `I've saved your emergency ${jobData.service_type} request for ${jobData.customer_address}. A dispatcher will call you at ${jobData.customer_phone} as soon as possible. Is there anything else I should add?`
        : `I've saved your ${jobData.service_type} service request for ${jobData.customer_address}. What day and time would work best? The team will call you at ${jobData.customer_phone} to confirm it.`;
    } else if (request.booking) {
      jobData.request_created = true;
      jobData.booking_id = request.booking.id;
    }

    if (askedForCallerPhone(speech)) {
      aiReply = callerPhone
        ? `The caller ID for this call is ${callerPhone}. Should I use that as your callback number?`
        : 'I cannot see a caller ID for this call. What callback number should I use?';
    }

    messages.push({ role: 'assistant', content: aiReply, timestamp: new Date().toISOString() });
    const transcript = conversationTranscript(messages);

    await supabase.from('conversations').update({
      messages,
      state: jobData,
      updated_at: new Date().toISOString(),
    }).eq('id', conversation.id);
    await supabase.from('calls').update({ transcript, ai_data: jobData }).eq('id', call.id);

    res.send(generateGatherTwiML({
      message: aiReply,
      speechHints: gatherSpeechHints(business.service_types),
      phoneNumber: callerPhone,
    }));

  } catch (err) {
    logger.error(`Voice gather error: ${err.message}`, { stack: err.stack });
    res.send(generateGatherTwiML({
      message: "I'm sorry, I had a brief technical issue. Please repeat your last answer and I'll keep helping.",
    }));
  }
});

// ════════════════════════════════════════════════════════════════════════════
// CALL STATUS CALLBACK — Twilio notifies when a call ends
// ════════════════════════════════════════════════════════════════════════════
router.post('/voice/status', async (req, res) => {
  res.sendStatus(204);
  try {
    const { CallSid, CallStatus, CallDuration, To, From } = req.body;
    logger.info(`[Voice Status] callSid=${CallSid} status=${CallStatus} duration=${CallDuration || 0}s`);
    const supabase = getSupabase();

    const { data: call } = await supabase
      .from('calls')
      .select('*, businesses(*), leads(*), conversations(*)')
      .eq('call_sid', CallSid)
      .single();

    if (!call) return;

    const terminal = ['completed', 'no-answer', 'busy', 'failed', 'canceled'].includes(CallStatus);
    const missed = ['no-answer', 'busy', 'failed', 'canceled'].includes(CallStatus);
    const conversation = call.conversations?.[0];
    let jobData = conversation?.state || call.ai_data || {};
    let transcript = conversationTranscript(conversation?.messages || []);

    if (terminal && conversation && call.businesses) {
      // Re-extract once when the call ends so a slow or interrupted gather turn
      // cannot leave complete details stranded only in the saved transcript.
      if (!hasServiceRequestDetails(jobData) && (conversation.messages || []).some(message => message.role === 'user')) {
        const extracted = await extractJobData(conversation.messages, {
          callerPhone: call.from_number,
          timeZone: call.businesses.timezone || 'America/New_York',
        });
        for (const [key, value] of Object.entries(extracted || {})) {
          if (value !== null && value !== undefined && value !== '') jobData[key] = value;
        }
        jobData.customer_phone = jobData.customer_phone || call.from_number;
      }

      const request = await ensureCallServiceRequest({
        call,
        business: call.businesses,
        lead: call.leads,
        jobData,
        supabase,
        app: req.app,
      });
      if (request.booking) {
        jobData = {
          ...jobData,
          request_created: true,
          booking_id: request.booking.id,
        };
      }

      await supabase.from('conversations').update({
        state: jobData,
        status: CallStatus === 'completed' ? 'completed' : 'abandoned',
        updated_at: new Date().toISOString(),
      }).eq('id', conversation.id);
    }

    await supabase.from('calls').update({
      status: CallStatus,
      ...(terminal ? { duration: parseInt(CallDuration, 10) || 0 } : {}),
      missed,
      ...(terminal ? { ended_at: new Date().toISOString() } : {}),
      ...(transcript ? { transcript } : {}),
      ...(Object.keys(jobData).length ? { ai_data: jobData } : {}),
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
