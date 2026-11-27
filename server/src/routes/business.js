const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { authenticateToken } = require('../middleware/auth');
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
router.patch('/', [
  body('name').optional().trim().notEmpty(),
  body('phone').optional().trim(),
  body('email').optional().isEmail(),
  body('timezone').optional().trim(),
  body('hours_start').optional().matches(/^\d{2}:\d{2}$/),
  body('hours_end').optional().matches(/^\d{2}:\d{2}$/),
  body('business_days').optional().isArray(),
  body('service_types').optional().isArray(),
  body('knowledge_base').optional().trim(),
  body('greeting').optional().trim(),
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
      .select()
      .single();

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update business settings' });
  }
});

module.exports = router;
