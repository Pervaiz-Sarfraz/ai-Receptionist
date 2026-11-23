const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { body, validationResult, query } = require('express-validator');

router.use(authenticateToken);

// ─── GET all leads ───────────────────────────────────────────────────────────
router.get('/', [
  query('status').optional().isString(),
  query('search').optional().isString(),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('page').optional().isInt({ min: 1 }),
], async (req, res) => {
  try {
    const { status, search, limit = 20, page = 1 } = req.query;
    const supabase = getSupabase();
    const businessId = req.user.business_id;

    let q = supabase
      .from('leads')
      .select('*, bookings(id, status, scheduled_at, service_type), calls(id, missed, created_at)', { count: 'exact' })
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);

    if (status) q = q.eq('status', status);
    if (search) q = q.or(`name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`);

    const { data, count, error } = await q;
    if (error) throw error;

    res.json({ leads: data, total: count, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch leads' });
  }
});

// ─── GET single lead ─────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('leads')
      .select('*, bookings(*), calls(*), messages(*, body, direction, created_at), conversations(*)')
      .eq('id', req.params.id)
      .eq('business_id', req.user.business_id)
      .single();

    if (error || !data) return res.status(404).json({ error: 'Lead not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch lead' });
  }
});

// ─── POST create lead manually ───────────────────────────────────────────────
router.post('/', [
  body('phone').notEmpty().trim(),
  body('name').optional().trim(),
  body('email').optional().isEmail(),
  body('address').optional().trim(),
  body('source').optional().isIn(['call', 'sms', 'web', 'manual']),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase.from('leads').insert({
      ...req.body,
      business_id: req.user.business_id,
      source: req.body.source || 'manual',
    }).select().single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create lead' });
  }
});

// ─── PATCH update lead ───────────────────────────────────────────────────────
router.patch('/:id', [
  body('status').optional().isIn(['new', 'qualified', 'booked', 'completed', 'lost', 'unresponsive']),
  body('name').optional().trim(),
  body('email').optional().isEmail(),
  body('address').optional().trim(),
  body('notes').optional().trim(),
], async (req, res) => {
  try {
    const supabase = getSupabase();
    const allowedFields = ['name', 'email', 'address', 'status', 'notes', 'tags'];
    const updates = {};
    for (const f of allowedFields) {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    }

    const { data, error } = await supabase
      .from('leads')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('business_id', req.user.business_id)
      .select()
      .single();

    if (error || !data) return res.status(404).json({ error: 'Lead not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update lead' });
  }
});

module.exports = router;
