const express = require('express');
const router = express.Router();
const { query, param, validationResult } = require('express-validator');
const { getSupabase } = require('../db');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

// ─── GET all calls ────────────────────────────────────────────────────────────
router.get('/', [
  query('missed').optional().isIn(['true', 'false']),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('page').optional().isInt({ min: 1 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { missed } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const supabase = getSupabase();

    let q = supabase
      .from('calls')
      .select('*, leads(name, phone)', { count: 'exact' })
      .eq('business_id', req.user.business_id)
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);

    if (missed !== undefined) q = q.eq('missed', missed === 'true');

    const { data, count, error } = await q;
    if (error) throw error;
    res.json({ calls: data, total: count, page, limit });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch calls' });
  }
});

// ─── GET single call with transcript ─────────────────────────────────────────
router.get('/:id', [param('id').isUUID()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('calls')
      .select('*, leads(*), conversations(*), messages(*)')
      .eq('id', req.params.id)
      .eq('business_id', req.user.business_id)
      .single();

    if (error || !data) return res.status(404).json({ error: 'Call not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch call' });
  }
});

module.exports = router;
