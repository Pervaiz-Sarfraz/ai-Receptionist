const { getSupabase } = require('../db');
const {
  sendSMS,
  isOwnTwilioNumber,
  getAccountTwilioNumbers,
  formatTwilioError,
} = require('./twilio');
const { generateReminderSMS, generateReviewSMS } = require('./ai');
const logger = require('../utils/logger');

const MAX_FOLLOWUP_RETRIES = Math.max(1, parseInt(process.env.FOLLOWUP_MAX_RETRIES, 10) || 3);
const PERMANENT_TWILIO_ERROR_CODES = new Set([21211, 21266, 21408, 21610, 21614, 'OWN_TWILIO_NUMBER']);
const followupRetryCounts = new Map();

/**
 * Schedule a follow-up task
 */
async function scheduleFollowups({ businessId, leadId, bookingId, type, scheduledFor, message }) {
  if (leadId) {
    const supabase = getSupabase();
    const { data: lead } = await supabase.from('leads').select('phone').eq('id', leadId).maybeSingle();
    if (lead?.phone && isOwnTwilioNumber(lead.phone)) {
      logger.warn(`Skipping scheduling ${type} follow-up: destination ${lead.phone} is our own Twilio number`);
      return;
    }
  }

  const supabase = getSupabase();
  const { error } = await supabase.from('followups').insert({
    business_id: businessId,
    lead_id: leadId,
    booking_id: bookingId,
    type,
    scheduled_for: scheduledFor instanceof Date ? scheduledFor.toISOString() : scheduledFor,
    message,
    status: 'pending',
  });
  if (error) logger.error(`Failed to schedule followup: ${error.message}`);
}

/**
 * Process due follow-ups — called every minute by the cron
 */
async function processDueFollowups(app) {
  const supabase = getSupabase();

  const { data: dueFollowups } = await supabase
    .from('followups')
    .select('*, leads(*), bookings(*), businesses(*)')
    .eq('status', 'pending')
    .lte('scheduled_for', new Date().toISOString())
    .limit(50);

  if (!dueFollowups?.length) return;

  await getAccountTwilioNumbers();
  logger.info(`Processing ${dueFollowups.length} due follow-ups`);

  for (const followup of dueFollowups) {
    try {
      const lead = followup.leads;
      const booking = followup.bookings;
      const business = followup.businesses;

      // Reject follow-ups with missing destination or pointing to our own Twilio numbers
      if (!lead?.phone || isOwnTwilioNumber(lead.phone, [business?.phone])) {
        logger.warn(
          `Cancelling follow-up ${followup.id}: destination "${lead?.phone || 'missing'}" matches our own Twilio number or is invalid`
        );
        await supabase.from('followups').update({ status: 'cancelled' }).eq('id', followup.id);
        followupRetryCounts.delete(followup.id);
        continue;
      }

      let message = followup.message;

      switch (followup.type) {
        case 'reminder':
          if (booking && lead) {
            message = generateReminderSMS(business, booking, lead);
          }
          break;

        case 'review':
          if (booking && lead) {
            // Reuse existing review record if one was created on an earlier attempt
            let { data: review } = await supabase
              .from('reviews')
              .select('*')
              .eq('booking_id', booking.id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();

            if (!review) {
              const inserted = await supabase.from('reviews').insert({
                business_id: business.id,
                booking_id: booking.id,
                lead_id: lead.id,
              }).select().single();
              review = inserted.data;
            }
            message = generateReviewSMS(business, booking, review.token);
            await supabase.from('bookings').update({ review_sent: true }).eq('id', booking.id);
          }
          break;

        case 'no_response':
          // Check if they've responded since the textback
          const { data: recentMsg } = await supabase
            .from('messages')
            .select('id')
            .eq('lead_id', lead?.id)
            .eq('direction', 'inbound')
            .gte('created_at', new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString())
            .limit(1)
            .single();

          if (recentMsg) {
            // They responded, cancel follow-up
            await supabase.from('followups').update({ status: 'cancelled' }).eq('id', followup.id);
            followupRetryCounts.delete(followup.id);
            continue;
          }
          // Send another nudge
          message = message || `Hi! Just following up — still need help with ${business.name}? Reply here and we'll get you booked right away! 📅`;
          break;

        case 'missed_call':
          message = message || `Hi! You missed a call from ${business.name}. How can we help? Reply here!`;
          break;

        case 'payment':
          message = message || `Hi! Just a friendly reminder that your invoice from ${business.name} is ready. ${booking?.payment_link || ''}`;
          break;
      }

      // Send SMS
      if (message && lead?.phone) {
        await sendSMS({ to: lead.phone, body: message });

        await supabase.from('messages').insert({
          business_id: business.id,
          lead_id: lead.id,
          booking_id: booking?.id,
          from_number: business.phone,
          to_number: lead.phone,
          body: message,
          direction: 'outbound',
          type: followup.type,
          status: 'sent',
        });
      }

      // Mark as sent
      await supabase.from('followups').update({
        status: 'sent',
        sent_at: new Date().toISOString(),
      }).eq('id', followup.id);
      followupRetryCounts.delete(followup.id);

      // Real-time update
      const io = app?.get('io');
      if (io) io.to(`business:${business.id}`).emit('followup:sent', { followup, lead });

    } catch (err) {
      const attempts = (followupRetryCounts.get(followup.id) || 0) + 1;
      followupRetryCounts.set(followup.id, attempts);
      const errDetail = formatTwilioError(err);
      const isPermanent = PERMANENT_TWILIO_ERROR_CODES.has(err?.code);

      if (isPermanent || attempts >= MAX_FOLLOWUP_RETRIES) {
        logger.error(
          `Follow-up ${followup.id} permanently cancelled (${isPermanent ? 'non-retryable error' : `max retries ${attempts}/${MAX_FOLLOWUP_RETRIES}`}): ${errDetail}`
        );
        await supabase.from('followups').update({ status: 'cancelled' }).eq('id', followup.id);
        followupRetryCounts.delete(followup.id);
      } else {
        logger.error(`Follow-up ${followup.id} failed (attempt ${attempts}/${MAX_FOLLOWUP_RETRIES}): ${errDetail}`);
      }
    }
  }
}

/**
 * Start the follow-up cron (runs every 60 seconds)
 */
function startFollowupCron(app) {
  logger.info('⏰ Follow-up cron started');
  setInterval(async () => {
    try {
      await processDueFollowups(app);
    } catch (err) {
      logger.error(`Follow-up cron error: ${err.message}`);
    }
  }, 60 * 1000); // Every 60 seconds
}

module.exports = {
  scheduleFollowups,
  processDueFollowups,
  startFollowupCron,
  MAX_FOLLOWUP_RETRIES,
  followupRetryCounts,
};
