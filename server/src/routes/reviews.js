const express = require('express');
const router = express.Router();
const { getSupabase } = require('../db');
const { body, param, validationResult } = require('express-validator');

// ─── GET review form (public — for customer) ─────────────────────────────────
router.get('/:token', [param('token').isUUID()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { data: review } = await supabase
      .from('reviews')
      .select('*, businesses(name), bookings(service_type)')
      .eq('token', req.params.token)
      .single();

    if (!review) return res.status(404).json({ error: 'Review link not found or expired' });
    if (review.submitted_at) return res.json({ alreadySubmitted: true });

    res.json({
      businessName: review.businesses?.name,
      serviceType: review.bookings?.service_type,
      token: review.token,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load review' });
  }
});

// ─── POST submit review (public) ─────────────────────────────────────────────
router.post('/:token', [
  param('token').isUUID(),
  body('rating').isInt({ min: 1, max: 5 }),
  body('feedback').optional().trim().isLength({ max: 2000 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const supabase = getSupabase();
    const { rating, feedback } = req.body;

    const { data: review } = await supabase
      .from('reviews')
      .select('*')
      .eq('token', req.params.token)
      .single();

    if (!review) return res.status(404).json({ error: 'Invalid review link' });
    if (review.submitted_at) return res.status(409).json({ error: 'Review already submitted' });

    await supabase.from('reviews').update({
      rating,
      feedback,
      submitted_at: new Date().toISOString(),
    }).eq('token', req.params.token);

    // If 4-5 stars, suggest Google review
    if (rating >= 4) {
      const { data: business } = await supabase.from('businesses').select('name').eq('id', review.business_id).single();
      res.json({
        success: true,
        message: `Thank you for your ${rating}-star review!`,
        suggestGoogle: true,
        businessName: business?.name,
      });
    } else {
      res.json({ success: true, message: 'Thank you for your feedback. We will improve!' });
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit review' });
  }
});

// ─── GET all reviews (authenticated) ─────────────────────────────────────────
const { authenticateToken } = require('../middleware/auth');
router.get('/', authenticateToken, async (req, res) => {
  const supabase = getSupabase();
  const { data } = await supabase
    .from('reviews')
    .select('*, leads(name, phone), bookings(service_type)')
    .eq('business_id', req.user.business_id)
    .not('submitted_at', 'is', null)
    .order('submitted_at', { ascending: false });
  res.json({ reviews: data || [] });
});

module.exports = router;
