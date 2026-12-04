const { getSupabase } = require('../db');
const logger = require('../utils/logger');

async function verifyAccessToken(token) {
  const supabase = getSupabase();
  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    return { error: 'Invalid or expired token', status: 401 };
  }

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('id, email, role, business_id')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    return { error: 'User profile not found', status: 403 };
  }

  return {
    user: {
      id: profile.id,
      email: profile.email,
      business_id: profile.business_id,
      role: profile.role,
    },
  };
}

async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const result = await verifyAccessToken(token);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    req.user = result.user;
    next();
  } catch (err) {
    logger.error('Authentication error:', err.message);
    return res.status(403).json({ error: 'Failed to authenticate token' });
  }
}

async function authenticateSocket(socket, next) {
  try {
    const authToken = socket.handshake.auth?.token;
    const header = socket.handshake.headers?.authorization;
    const bearerToken = header && header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    const token = authToken || bearerToken;

    if (!token) {
      return next(new Error('Authentication required'));
    }

    const result = await verifyAccessToken(token);
    if (result.error) {
      return next(new Error('Authentication failed'));
    }

    socket.user = result.user;
    next();
  } catch (err) {
    logger.error('Socket authentication error:', err.message);
    next(new Error('Authentication failed'));
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

module.exports = { authenticateToken, authenticateSocket, requireRole };
