const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');

router.use(authenticateToken);

// ─── GET business settings ───────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('businesses')
      .select('id, name, phone, email, address, timezone, hours_start, hours_end, business_days, service_types, knowledge_base, greeting, subscription_tier, google_tokens')
      .eq('id', req.user.business_id)
      .single();

    if (error) throw error;

    const { google_tokens, ...safeData } = data;
    res.json({ ...safeData, google_connected: Boolean(google_tokens) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch business settings' });
  }
});

// ─── PATCH update business settings ─────────────────────────────────────────
router.patch('/', requireRole('owner', 'admin'), [
  body('name').optional().trim().notEmpty().isLength({ max: 150 }),
  body('phone').optional().trim().isLength({ max: 30 }),
  body('email').optional().isEmail().normalizeEmail(),
  body('address').optional().trim().isLength({ max: 300 }),
  body('timezone').optional().trim().isLength({ max: 64 }),
  body('hours_start').optional().matches(/^\d{2}:\d{2}$/),
  body('hours_end').optional().matches(/^\d{2}:\d{2}$/),
  body('business_days').optional().isArray({ max: 7 }),
  body('service_types').optional().isArray({ max: 50 }),
  body('knowledge_base').optional().trim().isLength({ max: 10000 }),
  body('greeting').optional().trim().isLength({ max: 1000 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const allowedFields = ['name', 'phone', 'email', 'address', 'timezone', 'hours_start', 'hours_end', 'business_days', 'service_types', 'knowledge_base', 'greeting'];
    const updates = {};
    for (const f of allowedFields) {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    }

    const { data, error } = await supabase
      .from('businesses')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', req.user.business_id)
      .select('id, name, phone, email, address, timezone, hours_start, hours_end, business_days, service_types, knowledge_base, greeting, subscription_tier, google_tokens')
      .single();

    if (error) throw error;
    const { google_tokens, stripe_customer_id, ...safeData } = data;
    res.json({ ...safeData, google_connected: Boolean(google_tokens) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update business settings' });
  }
});

module.exports = router;
