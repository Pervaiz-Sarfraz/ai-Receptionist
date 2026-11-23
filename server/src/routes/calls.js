const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

// ─── GET all calls ────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { missed, limit = 20, page = 1 } = req.query;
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
    res.json({ calls: data, total: count, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch calls' });
  }
});

// ─── GET single call with transcript ─────────────────────────────────────────
router.get('/:id', async (req, res) => {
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
