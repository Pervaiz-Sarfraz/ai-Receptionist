const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { getSupabase, getAuthClient } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { getAuthUrl, exchangeCode } = require('../services/calendar');
const logger = require('../utils/logger');

function getOAuthStateSecret() {
  const secret = process.env.OAUTH_STATE_SECRET || process.env.JWT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('OAuth state secret is not configured');
  }
  return secret;
}

function signOAuthState(businessId) {
  const payload = Buffer.from(
    JSON.stringify({
      businessId,
      nonce: crypto.randomBytes(16).toString('hex'),
      exp: Date.now() + 10 * 60 * 1000, // 10 minutes
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getOAuthStateSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyOAuthState(state) {
  if (!state || typeof state !== 'string' || !state.includes('.')) return null;
  const [payload, sig] = state.split('.');
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getOAuthStateSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.businessId || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed.businessId;
  } catch {
    return null;
  }
}

// ─── POST /api/auth/register ─────────────────────────────────────────────────
router.post('/register', [
  body('name').trim().notEmpty().isLength({ max: 120 }).withMessage('Name is required'),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters'),
  body('businessName').trim().notEmpty().isLength({ max: 150 }).withMessage('Business name is required'),
  body('businessPhone').optional().trim().isLength({ max: 30 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { name, email, password, businessName, businessPhone, businessTimezone } = req.body;
    const supabase = getSupabase();

    // 1. Create user in Supabase Auth via admin API (server-side service role)
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    });

    if (authError) {
      if (authError.message?.toLowerCase().includes('already') || authError.status === 422) {
        return res.status(409).json({ error: 'Email already registered' });
      }
      return res.status(400).json({ error: authError.message });
    }

    const authUser = authData.user;

    // 2. Create business
    const { data: business, error: bizError } = await supabase.from('businesses').insert({
      name: businessName,
      phone: businessPhone,
      timezone: businessTimezone || 'America/New_York',
    }).select().single();

    if (bizError) {
      // Rollback auth user if business creation fails
      await supabase.auth.admin.deleteUser(authUser.id);
      throw bizError;
    }

    // 3. Create profile in public.users linked directly to authUser.id
    const { data: userProfile, error: profileError } = await supabase.from('users').insert({
      id: authUser.id,
      business_id: business.id,
      email,
      password_hash: 'SUPABASE_AUTH',
      name,
      role: 'owner',
    }).select('id, email, name, role, business_id').single();

    if (profileError) {
      await supabase.auth.admin.deleteUser(authUser.id);
      await supabase.from('businesses').delete().eq('id', business.id);
      throw profileError;
    }

    // 4. Sign in via fresh auth client (never use admin client for signInWithPassword)
    const authClient = getAuthClient();
    const { data: sessionData } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    const token = sessionData?.session?.access_token;

    res.status(201).json({
      token,
      user: { id: userProfile.id, name: userProfile.name, email: userProfile.email, role: userProfile.role },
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
  body('password').notEmpty().withMessage('Password is required'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { email, password } = req.body;
    const supabase = getSupabase();

    // Authenticate via fresh auth client (never use admin/service-role client for signInWithPassword)
    const authClient = getAuthClient();
    const { data: sessionData, error: authError } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (authError || !sessionData?.session) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const authUser = sessionData.user;
    const token = sessionData.session.access_token;

    // Fetch linked profile & business
    const { data: profile } = await supabase
      .from('users')
      .select('*, businesses(*)')
      .eq('id', authUser.id)
      .single();

    if (!profile) {
      return res.status(404).json({ error: 'User profile not found' });
    }

    res.json({
      token,
      user: { id: profile.id, name: profile.name, email: profile.email, role: profile.role },
      business: profile.businesses,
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

    if (!user) return res.status(404).json({ error: 'User not found' });

    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role }, business: user.businesses });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// ─── POST /api/auth/forgot-password ──────────────────────────────────────────
router.post('/forgot-password', [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { email } = req.body;
    const supabase = getSupabase();

    const redirectTo = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password`;

    const authClient = getAuthClient();
    const { error } = await authClient.auth.resetPasswordForEmail(email, { redirectTo });

    if (error) {
      logger.error('Forgot password error:', error.message);
    }

    // Always return 200 (don't reveal if email exists or leak upstream errors)
    res.json({ message: 'If that email exists, a reset link has been sent.' });
  } catch (err) {
    logger.error('Forgot password error:', err.message);
    res.status(500).json({ error: 'Failed to send reset email. Please try again.' });
  }
});

// ─── POST /api/auth/reset-password ───────────────────────────────────────────
router.post('/reset-password', [
  body('accessToken').notEmpty().withMessage('Reset token is required'),
  body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { accessToken, password } = req.body;
    const supabase = getSupabase();

    // Verify the recovery token with Supabase Auth
    const { data: { user }, error: userError } = await supabase.auth.getUser(accessToken);
    if (userError || !user) {
      return res.status(401).json({ error: 'Reset link is invalid or has expired. Please request a new one.' });
    }

    // Update the user's password via Supabase Admin API
    const { error: updateError } = await supabase.auth.admin.updateUserById(user.id, { password });
    if (updateError) {
      logger.error('Reset password update error:', updateError.message);
      return res.status(400).json({ error: 'Failed to update password. Please choose a stronger password.' });
    }

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    logger.error('Reset password error:', err.message);
    res.status(500).json({ error: 'Failed to reset password. Please try again.' });
  }
});

// ─── Google OAuth ─────────────────────────────────────────────────────────────
router.get('/google', authenticateToken, requireRole('owner', 'admin'), (req, res) => {
  const state = signOAuthState(req.user.business_id);
  const url = getAuthUrl(state);
  res.json({ url });
});

router.get('/google/callback', async (req, res) => {
  const { code, state } = req.query;
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  const businessId = verifyOAuthState(state);

  if (!code || typeof code !== 'string' || !businessId) {
    logger.warn('Invalid or expired Google OAuth state/code');
    return res.redirect(`${frontendUrl}/settings?google=error`);
  }

  try {
    await exchangeCode(code, businessId);
    res.redirect(`${frontendUrl}/settings?google=connected`);
  } catch (err) {
    logger.error('Google OAuth callback error:', err.message);
    res.redirect(`${frontendUrl}/settings?google=error`);
  }
});

module.exports = router;
