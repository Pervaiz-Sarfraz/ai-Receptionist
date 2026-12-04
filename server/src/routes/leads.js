const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { body, validationResult, query, param } = require('express-validator');

router.use(authenticateToken);

// ─── GET all leads ───────────────────────────────────────────────────────────
router.get('/', [
  query('status').optional().isIn(['new', 'qualified', 'booked', 'completed', 'lost', 'unresponsive']),
  query('search').optional().isString().isLength({ max: 100 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('page').optional().isInt({ min: 1 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { status, search } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const supabase = getSupabase();
    const businessId = req.user.business_id;

    let q = supabase
      .from('leads')
      .select('*, bookings(id, status, scheduled_at, service_type), calls(id, missed, created_at)', { count: 'exact' })
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);

    if (status) q = q.eq('status', status);
    if (search) {
      // Strip PostgREST filter syntax characters (commas, parens, wildcards, backslashes)
      const safeSearch = String(search).replace(/[,()%\\*]/g, '').trim();
      if (safeSearch) {
        q = q.or(`name.ilike.%${safeSearch}%,phone.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%`);
      }
    }

    const { data, count, error } = await q;
    if (error) throw error;

    res.json({ leads: data, total: count, page, limit });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch leads' });
  }
});

// ─── GET single lead ─────────────────────────────────────────────────────────
router.get('/:id', [param('id').isUUID()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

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
  body('phone').notEmpty().trim().isLength({ max: 30 }),
  body('name').optional().trim().isLength({ max: 120 }),
  body('email').optional().isEmail().normalizeEmail(),
  body('address').optional().trim().isLength({ max: 300 }),
  body('source').optional().isIn(['call', 'sms', 'web', 'manual']),
  body('notes').optional().trim().isLength({ max: 2000 }),
  body('tags').optional().isArray({ max: 20 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { phone, name, email, address, source, notes, tags } = req.body;
    const { data, error } = await supabase.from('leads').insert({
      business_id: req.user.business_id,
      phone,
      name: name || null,
      email: email || null,
      address: address || null,
      source: source || 'manual',
      notes: notes || null,
      tags: tags || null,
    }).select().single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create lead' });
  }
});

// ─── PATCH update lead ───────────────────────────────────────────────────────
router.patch('/:id', [
  param('id').isUUID(),
  body('status').optional().isIn(['new', 'qualified', 'booked', 'completed', 'lost', 'unresponsive']),
  body('name').optional().trim().isLength({ max: 120 }),
  body('email').optional().isEmail().normalizeEmail(),
  body('address').optional().trim().isLength({ max: 300 }),
  body('notes').optional().trim().isLength({ max: 2000 }),
  body('tags').optional().isArray({ max: 20 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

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
