const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { listGoogleEvents } = require('../services/calendar');
const { body, param, query, validationResult } = require('express-validator');

router.use(authenticateToken);

// ─── GET calendar events (bookings + Google Calendar events) ──────────────────
router.get('/events', [
  query('start').optional().isISO8601(),
  query('end').optional().isISO8601(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { start, end } = req.query;
    const supabase = getSupabase();

    let q = supabase
      .from('bookings')
      .select('*, leads(name, phone)')
      .eq('business_id', req.user.business_id)
      .not('status', 'eq', 'cancelled');

    if (start) q = q.gte('scheduled_at', start);
    if (end) q = q.lte('scheduled_at', end);

    const [{ data, error }, googleItems] = await Promise.all([
      q.order('scheduled_at'),
      listGoogleEvents({ businessId: req.user.business_id, timeMin: start, timeMax: end }),
    ]);
    if (error) throw error;

    const syncedGoogleIds = new Set((data || []).map(b => b.google_event_id).filter(Boolean));

    // Format local bookings
    const bookingEvents = (data || []).map(b => ({
      id: b.id,
      title: `${b.service_type} — ${b.leads?.name || b.leads?.phone || 'Customer'}`,
      start: b.scheduled_at,
      end: new Date(new Date(b.scheduled_at).getTime() + (b.duration_min || 60) * 60000).toISOString(),
      status: b.status,
      urgency: b.urgency,
      source: 'booking',
      color: b.urgency === 'emergency' ? '#ef4444' : b.urgency === 'urgent' ? '#f59e0b' : '#10b981',
      booking: b,
    }));

    // Format Google Calendar events (skip ones already represented by a local booking)
    const googleEvents = (googleItems || [])
      .filter(g => !syncedGoogleIds.has(g.id))
      .map(g => ({
        id: `gcal-${g.id}`,
        title: g.summary || '(No title)',
        start: g.start?.dateTime || g.start?.date,
        end: g.end?.dateTime || g.end?.date,
        allDay: Boolean(g.start?.date && !g.start?.dateTime),
        source: 'google',
        color: '#6366f1',
        description: g.description,
        location: g.location,
      }))
      .filter(e => e.start);

    const events = [...bookingEvents, ...googleEvents].sort(
      (a, b) => new Date(a.start) - new Date(b.start)
    );

    res.json({ events });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch calendar events' });
  }
});

// ─── GET/POST availability blocks ────────────────────────────────────────────
router.get('/blocks', async (req, res) => {
  const supabase = getSupabase();
  const { data } = await supabase
    .from('availability_blocks')
    .select('*')
    .eq('business_id', req.user.business_id)
    .order('date');
  res.json({ blocks: data || [] });
});

router.post('/blocks', requireRole('owner', 'admin'), [
  body('date').notEmpty().matches(/^\d{4}-\d{2}-\d{2}$/),
  body('start_time').notEmpty().matches(/^\d{2}:\d{2}(:\d{2})?$/),
  body('end_time').notEmpty().matches(/^\d{2}:\d{2}(:\d{2})?$/),
  body('type').optional().isIn(['blocked', 'available_override']),
  body('reason').optional().trim().isLength({ max: 200 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { date, start_time, end_time, type, reason } = req.body;
    const { data, error } = await supabase.from('availability_blocks').insert({
      business_id: req.user.business_id,
      date,
      start_time,
      end_time,
      type: type || 'blocked',
      reason: reason || null,
    }).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create block' });
  }
});

router.delete('/blocks/:id', requireRole('owner', 'admin'), [param('id').isUUID()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const supabase = getSupabase();
  await supabase.from('availability_blocks').delete().eq('id', req.params.id).eq('business_id', req.user.business_id);
  res.json({ success: true });
});

module.exports = router;
