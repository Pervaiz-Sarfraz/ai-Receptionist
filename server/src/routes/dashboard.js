const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const logger = require('../utils/logger');
const { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subDays } = require('date-fns');

router.use(authenticateToken);

// ─── GET /api/dashboard/stats ────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const supabase = getSupabase();
    const businessId = req.user.business_id;
    const now = new Date();
    const todayStart = startOfDay(now).toISOString();
    const todayEnd = endOfDay(now).toISOString();
    const weekStart = startOfWeek(now).toISOString();
    const monthStart = startOfMonth(now).toISOString();
    const last30Days = subDays(now, 30).toISOString();

    // Run all queries in parallel
    const [
      { count: totalCalls },
      { count: todayCalls },
      { count: missedCalls },
      { count: totalBookings },
      { count: todayBookings },
      { count: pendingBookings },
      { count: totalLeads },
      { count: newLeadsToday },
      { data: recentCalls },
      { data: upcomingBookings },
      { data: recentLeads },
      { data: callsByDay },
    ] = await Promise.all([
      supabase.from('calls').select('*', { count: 'exact', head: true }).eq('business_id', businessId).gte('created_at', monthStart),
      supabase.from('calls').select('*', { count: 'exact', head: true }).eq('business_id', businessId).gte('created_at', todayStart),
      supabase.from('calls').select('*', { count: 'exact', head: true }).eq('business_id', businessId).eq('missed', true).gte('created_at', last30Days),
      supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('business_id', businessId).gte('created_at', monthStart),
      supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('business_id', businessId).gte('scheduled_at', todayStart).lte('scheduled_at', todayEnd),
      supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('business_id', businessId).in('status', ['pending', 'confirmed']),
      supabase.from('leads').select('*', { count: 'exact', head: true }).eq('business_id', businessId),
      supabase.from('leads').select('*', { count: 'exact', head: true }).eq('business_id', businessId).gte('created_at', todayStart),
      supabase.from('calls').select('*, leads(name, phone)').eq('business_id', businessId).order('created_at', { ascending: false }).limit(10),
      supabase.from('bookings').select('*, leads(name, phone)').eq('business_id', businessId).in('status', ['confirmed', 'pending']).gte('scheduled_at', now.toISOString()).order('scheduled_at').limit(10),
      supabase.from('leads').select('*').eq('business_id', businessId).order('created_at', { ascending: false }).limit(10),
      supabase.from('calls').select('created_at').eq('business_id', businessId).gte('created_at', last30Days).order('created_at'),
    ]);

    // Aggregate calls by day for the chart
    const callsChart = {};
    for (const call of callsByDay || []) {
      const day = call.created_at.substring(0, 10);
      callsChart[day] = (callsChart[day] || 0) + 1;
    }
    const callsChartData = Object.entries(callsChart).map(([date, count]) => ({ date, count }));

    res.json({
      stats: {
        calls: { total: totalCalls || 0, today: todayCalls || 0, missed: missedCalls || 0 },
        bookings: { total: totalBookings || 0, today: todayBookings || 0, pending: pendingBookings || 0 },
        leads: { total: totalLeads || 0, newToday: newLeadsToday || 0 },
      },
      recentCalls: recentCalls || [],
      upcomingBookings: upcomingBookings || [],
      recentLeads: recentLeads || [],
      callsChart: callsChartData,
    });
  } catch (err) {
    logger.error('Dashboard stats error:', err.message);
    res.status(500).json({ error: 'Failed to load dashboard stats' });
  }
});

// ─── GET /api/dashboard/activity ─────────────────────────────────────────────
router.get('/activity', async (req, res) => {
  try {
    const supabase = getSupabase();
    const businessId = req.user.business_id;

    const { data: messages } = await supabase
      .from('messages')
      .select('*, leads(name, phone)')
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .limit(30);

    res.json({ activity: messages || [] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load activity' });
  }
});

module.exports = router;
