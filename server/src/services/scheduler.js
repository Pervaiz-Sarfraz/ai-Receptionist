const { getSupabase } = require('../db');
const { sendSMS } = require('./twilio');
const { generateReminderSMS, generateReviewSMS } = require('./ai');
const logger = require('../utils/logger');

/**
 * Schedule a follow-up task
 */
async function scheduleFollowups({ businessId, leadId, bookingId, type, scheduledFor, message }) {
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
  if (error) logger.error('Failed to schedule followup:', error.message);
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

  logger.info(`Processing ${dueFollowups.length} due follow-ups`);

  for (const followup of dueFollowups) {
    try {
      const lead = followup.leads;
      const booking = followup.bookings;
      const business = followup.businesses;

      let message = followup.message;

      switch (followup.type) {
        case 'reminder':
          if (booking && lead) {
            message = generateReminderSMS(business, booking, lead);
          }
          break;

        case 'review':
          if (booking && lead) {
            // Create review record
            const { data: review } = await supabase.from('reviews').insert({
              business_id: business.id,
              booking_id: booking.id,
              lead_id: lead.id,
            }).select().single();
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

      // Real-time update
      const io = app?.get('io');
      if (io) io.to(`business:${business.id}`).emit('followup:sent', { followup, lead });

    } catch (err) {
      logger.error(`Follow-up ${followup.id} failed:`, err.message);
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
      logger.error('Follow-up cron error:', err.message);
    }
  }, 60 * 1000); // Every 60 seconds
}

module.exports = { scheduleFollowups, processDueFollowups, startFollowupCron };
