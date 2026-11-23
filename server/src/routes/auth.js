const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { getSupabase } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { getAuthUrl, exchangeCode } = require('../services/calendar');
const logger = require('../utils/logger');

// ─── POST /api/auth/register ─────────────────────────────────────────────────
router.post('/register', [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('businessName').trim().notEmpty().withMessage('Business name is required'),
  body('businessPhone').optional().trim(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { name, email, password, businessName, businessPhone, businessTimezone } = req.body;
    const supabase = getSupabase();

    // Check if email already exists
    const { data: existing } = await supabase.from('users').select('id').eq('email', email).single();
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    // Create business first
    const { data: business, error: bizError } = await supabase.from('businesses').insert({
      name: businessName,
      phone: businessPhone,
      timezone: businessTimezone || 'America/New_York',
    }).select().single();

    if (bizError) throw bizError;

    // Hash password and create user
    const passwordHash = await bcrypt.hash(password, 12);
    const { data: user, error: userError } = await supabase.from('users').insert({
      business_id: business.id,
      email,
      password_hash: passwordHash,
      name,
      role: 'owner',
    }).select('id, email, name, role, business_id').single();

    if (userError) throw userError;

    const token = jwt.sign(
      { id: user.id, email: user.email, business_id: business.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      business: { id: business.id, name: business.name },
    });
  } catch (err) {
    logger.error('Register error:', err.message);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// ─── POST /api/auth/login ─────────────────────────────────────────────────────
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { email, password } = req.body;
    const supabase = getSupabase();

    const { data: user } = await supabase
      .from('users')
      .select('*, businesses(*)')
      .eq('email', email)
      .single();

    if (!user) return res.status(401).json({ error: 'Invalid email or password' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password' });

    const token = jwt.sign(
      { id: user.id, email: user.email, business_id: user.business_id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      business: user.businesses,
    });
  } catch (err) {
    logger.error('Login error:', err.message);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// ─── GET /api/auth/me ─────────────────────────────────────────────────────────
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const supabase = getSupabase();
    const { data: user } = await supabase
      .from('users')
      .select('id, name, email, role, businesses(*)')
      .eq('id', req.user.id)
      .single();

    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role }, business: user.businesses });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// ─── Google OAuth ─────────────────────────────────────────────────────────────
router.get('/google', authenticateToken, (req, res) => {
  const url = getAuthUrl(req.user.business_id);
  res.json({ url });
});

router.get('/google/callback', async (req, res) => {
  const { code, state: businessId } = req.query;
  try {
    await exchangeCode(code, businessId);
    res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}/settings?google=connected`);
  } catch (err) {
    logger.error('Google OAuth callback error:', err.message);
    res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}/settings?google=error`);
  }
});

module.exports = router;
