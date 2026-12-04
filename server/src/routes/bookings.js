const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { sendSMS } = require('../services/twilio');
const { createCalendarEvent, checkAvailability, getAvailableSlots } = require('../services/calendar');
const { generateConfirmationSMS, generateReminderSMS } = require('../services/ai');
const { scheduleFollowups } = require('../services/scheduler');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { body, validationResult, param, query } = require('express-validator');
const logger = require('../utils/logger');

// All booking routes require authentication
router.use(authenticateToken);

// ─── GET all bookings (with filters) ────────────────────────────────────────
router.get('/', [
  query('status').optional().isString(),
  query('from').optional().isISO8601(),
  query('to').optional().isISO8601(),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('page').optional().isInt({ min: 1 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { status, from, to } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const businessId = req.user.business_id;
    const supabase = getSupabase();

    let queryBuilder = supabase
      .from('bookings')
      .select('*, leads(name, phone, email)', { count: 'exact' })
      .eq('business_id', businessId)
      .order('scheduled_at', { ascending: true })
      .range((page - 1) * limit, page * limit - 1);

    if (status) queryBuilder = queryBuilder.eq('status', status);
    if (from) queryBuilder = queryBuilder.gte('scheduled_at', from);
    if (to) queryBuilder = queryBuilder.lte('scheduled_at', to);

    const { data, count, error } = await queryBuilder;
    if (error) throw error;

    res.json({ bookings: data, total: count, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    logger.error('Get bookings error:', err.message);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

// ─── GET single booking ──────────────────────────────────────────────────────
router.get('/:id', [param('id').isUUID()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('bookings')
      .select('*, leads(*), calls(*), messages(*)')
      .eq('id', req.params.id)
      .eq('business_id', req.user.business_id)
      .single();

    if (error || !data) return res.status(404).json({ error: 'Booking not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch booking' });
  }
});

// ─── POST create booking manually ───────────────────────────────────────────
router.post('/', [
  body('lead_id').notEmpty().isUUID(),
  body('service_type').notEmpty().trim(),
  body('scheduled_at').notEmpty().isISO8601(),
  body('address').notEmpty().trim(),
  body('urgency').optional().isIn(['emergency', 'urgent', 'normal', 'scheduled']),
  body('duration_min').optional().isInt({ min: 15, max: 480 }),
  body('description').optional().trim(),
  body('estimated_cost').optional().isNumeric(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const businessId = req.user.business_id;
    const { lead_id, service_type, scheduled_at, address, urgency, duration_min, description, estimated_cost } = req.body;

    // Check availability
    const avail = await checkAvailability({ businessId, dateTime: new Date(scheduled_at), durationMin: duration_min || 60 });
    if (!avail.available) {
      return res.status(409).json({ error: `Time slot unavailable: ${avail.reason}` });
    }

    // Get lead info (scoped to authenticated user's business to prevent IDOR)
    const { data: lead } = await supabase
      .from('leads')
      .select('*')
      .eq('id', lead_id)
      .eq('business_id', businessId)
      .single();
    if (!lead) return res.status(404).json({ error: 'Lead not found' });

    // Create booking
    const { data: booking, error } = await supabase.from('bookings').insert({
      business_id: businessId,
      lead_id,
      service_type,
      scheduled_at,
      address,
      urgency: urgency || 'normal',
      duration_min: duration_min || 60,
      description,
      estimated_cost,
      status: 'confirmed',
    }).select().single();

    if (error) throw error;

    // Get business for SMS/calendar
    const { data: business } = await supabase.from('businesses').select('*').eq('id', businessId).single();

    // Create Google Calendar event
    const eventId = await createCalendarEvent({ businessId, booking, lead });
    if (eventId) await supabase.from('bookings').update({ google_event_id: eventId }).eq('id', booking.id);

    // Update lead status (scoped to business)
    await supabase.from('leads').update({ status: 'booked' }).eq('id', lead_id).eq('business_id', businessId);

    // Send confirmation SMS (non-fatal if Twilio trial rejects unverified number)
    if (lead.phone) {
      try {
        const confirmSMS = generateConfirmationSMS(business, booking, lead);
        await sendSMS({ to: lead.phone, body: confirmSMS });
        await supabase.from('messages').insert({
          business_id: businessId, lead_id, booking_id: booking.id,
          from_number: business.phone, to_number: lead.phone,
          body: confirmSMS, direction: 'outbound', type: 'confirmation', status: 'sent',
        });
      } catch (smsErr) {
        logger.warn(`Confirmation SMS skipped/failed for ${lead.phone}: ${smsErr.message}`);
      }
    }

    // Schedule reminder
    const reminderTime = new Date(new Date(scheduled_at).getTime() - 24 * 60 * 60 * 1000);
    if (reminderTime > new Date()) {
      await scheduleFollowups({
        businessId, leadId: lead_id, bookingId: booking.id,
        type: 'reminder', scheduledFor: reminderTime,
      });
    }

    // Real-time update
    const io = req.app.get('io');
    if (io) io.to(`business:${businessId}`).emit('booking:new', { booking, lead });

    res.status(201).json(booking);
  } catch (err) {
    logger.error('Create booking error:', err.message);
    res.status(500).json({ error: 'Failed to create booking' });
  }
});

// ─── PATCH update booking ────────────────────────────────────────────────────
router.patch('/:id', [
  param('id').isUUID(),
  body('status').optional().isIn(['pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show']),
  body('scheduled_at').optional().isISO8601(),
  body('final_cost').optional().isNumeric(),
  body('notes').optional().trim().isLength({ max: 2000 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const allowedFields = ['status', 'scheduled_at', 'final_cost', 'notes', 'description', 'address', 'urgency', 'duration_min'];
    const updates = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }

    const { data, error } = await supabase
      .from('bookings')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('business_id', req.user.business_id)
      .select('*, leads(*)')
      .single();

    if (error || !data) return res.status(404).json({ error: 'Booking not found' });

    // If completed, schedule review request
    if (updates.status === 'completed' && !data.review_sent) {
      const reviewTime = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2h after completion
      await scheduleFollowups({
        businessId: req.user.business_id,
        leadId: data.lead_id,
        bookingId: data.id,
        type: 'review',
        scheduledFor: reviewTime,
      });
    }

    const io = req.app.get('io');
    if (io) io.to(`business:${req.user.business_id}`).emit('booking:updated', data);

    res.json(data);
  } catch (err) {
    logger.error('Update booking error:', err.message);
    res.status(500).json({ error: 'Failed to update booking' });
  }
});

// ─── DELETE (cancel) booking ─────────────────────────────────────────────────
router.delete('/:id', requireRole('owner', 'admin'), [param('id').isUUID()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('bookings')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('business_id', req.user.business_id);

    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel booking' });
  }
});

// ─── GET available slots ─────────────────────────────────────────────────────
router.get('/availability/slots', [
  query('date').notEmpty().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('duration').optional().isInt({ min: 15, max: 480 }),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const slots = await getAvailableSlots({
      businessId: req.user.business_id,
      date: req.query.date,
      durationMin: parseInt(req.query.duration) || 60,
    });
    res.json({ slots });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get availability' });
  }
});

// ─── POST send manual reminder ───────────────────────────────────────────────
router.post('/:id/remind', [param('id').isUUID()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { data: booking } = await supabase
      .from('bookings')
      .select('*, leads(*), businesses(*)')
      .eq('id', req.params.id)
      .eq('business_id', req.user.business_id)
      .single();

    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    const reminderSMS = generateReminderSMS(booking.businesses, booking, booking.leads);
    await sendSMS({ to: booking.leads.phone, body: reminderSMS });
    await supabase.from('bookings').update({ reminder_sent: true }).eq('id', booking.id);

    res.json({ success: true, message: reminderSMS });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send reminder' });
  }
});

module.exports = router;
