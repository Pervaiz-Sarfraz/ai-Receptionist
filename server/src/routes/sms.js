const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { sendSMS } = require('../services/twilio');
const { authenticateToken } = require('../middleware/auth');
const { body, param, validationResult } = require('express-validator');
const logger = require('../utils/logger');

router.use(authenticateToken);

// ─── POST /api/sms/send  — Send a manual SMS from the dashboard ─────────────
router.post('/send', [
  body('to').notEmpty().trim().matches(/^\+?[1-9]\d{6,14}$/).withMessage('Valid phone number is required'),
  body('message').notEmpty().trim().isLength({ max: 1600 }),
  body('leadId').optional({ values: 'null' }).isUUID(),
  body('bookingId').optional({ values: 'null' }).isUUID(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { to, message, leadId, bookingId } = req.body;
    const supabase = getSupabase();
    const businessId = req.user.business_id;

    // Verify ownership of optional leadId / bookingId to prevent cross-tenant IDOR
    if (leadId) {
      const { data: lead } = await supabase
        .from('leads')
        .select('id')
        .eq('id', leadId)
        .eq('business_id', businessId)
        .maybeSingle();
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
    }
    if (bookingId) {
      const { data: booking } = await supabase
        .from('bookings')
        .select('id')
        .eq('id', bookingId)
        .eq('business_id', businessId)
        .maybeSingle();
      if (!booking) return res.status(404).json({ error: 'Booking not found' });
    }

    const { data: business } = await supabase.from('businesses').select('phone').eq('id', businessId).single();
    const sent = await sendSMS({ to, body: message });

    await supabase.from('messages').insert({
      business_id: businessId,
      lead_id: leadId || null,
      booking_id: bookingId || null,
      message_sid: sent.sid,
      from_number: business.phone,
      to_number: to,
      body: message,
      direction: 'outbound',
      type: 'general',
      status: 'sent',
    });

    res.json({ success: true, sid: sent.sid });
  } catch (err) {
    logger.error('Manual SMS send error:', err.message);
    res.status(500).json({ error: 'Failed to send SMS' });
  }
});

// ─── GET /api/sms/thread/:leadId  — Full SMS thread with a lead ─────────────
router.get('/thread/:leadId', [param('leadId').isUUID()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('messages')
      .select('*')
      .eq('business_id', req.user.business_id)
      .eq('lead_id', req.params.leadId)
      .order('created_at', { ascending: true });

    res.json({ messages: data || [] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch thread' });
  }
});

module.exports = router;
