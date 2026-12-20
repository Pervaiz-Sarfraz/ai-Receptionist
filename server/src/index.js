require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { getRateLimitKey } = require('./utils/rate-limit-ip');

const logger = require('./utils/logger');
const { initializeDatabase } = require('./db');
const { startFollowupCron } = require('./services/scheduler');
const { verifyTwilioWebhooks } = require('./services/twilio');
const { authenticateSocket } = require('./middleware/auth');

// Routes
const authRoutes = require('./routes/auth');
const webhookRoutes = require('./routes/webhooks');
const bookingRoutes = require('./routes/bookings');
const callRoutes = require('./routes/calls');
const leadRoutes = require('./routes/leads');
const calendarRoutes = require('./routes/calendar');
const dashboardRoutes = require('./routes/dashboard');
const businessRoutes = require('./routes/business');
const reviewRoutes = require('./routes/reviews');
const uploadRoutes = require('./routes/uploads');
const smsRoutes    = require('./routes/sms');

const app = express();
const server = http.createServer(app);

// ─── Trust proxy (required for ngrok / reverse proxies) ────────────────────
// Without this, express-rate-limit throws ERR_ERL_UNEXPECTED_X_FORWARDED_FOR
app.set('trust proxy', 1);

function getAllowedOrigins() {
  if (process.env.NODE_ENV !== 'production' && !isWorker) {
    return ['http://localhost:5173', 'http://localhost:3000'];
  }
  return process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map(s => s.trim()).filter(Boolean)
    : [];
}

const corsOrigin = (origin, callback) => {
  // Allow same-origin / server-to-server requests with no Origin header
  if (!origin) return callback(null, true);
  if (getAllowedOrigins().includes(origin)) return callback(null, true);
  return callback(new Error('Not allowed by CORS'));
};

const isWorker = typeof WebSocketPair !== 'undefined' || process.env.CLOUDFLARE_WORKER === 'true';
const ipKeyGenerator = rateLimit.ipKeyGenerator;

/** Worker-safe rate-limit store without top-level setInterval (CF Workers disallow timers in global scope). */
function createLazyRateLimitStore(windowMs) {
  const hits = new Map();
  return {
    localKeys: true,
    increment(key) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.resetTime <= now) {
        const next = { totalHits: 1, resetTime: new Date(now + windowMs) };
        hits.set(key, next);
        return next;
      }
      entry.totalHits += 1;
      return { totalHits: entry.totalHits, resetTime: entry.resetTime };
    },
    decrement(key) {
      const entry = hits.get(key);
      if (entry && entry.totalHits > 0) entry.totalHits -= 1;
    },
    resetKey(key) {
      hits.delete(key);
    },
    resetAll() {
      hits.clear();
    },
  };
}

// ─── Socket.IO (real-time dashboard updates — disabled in stateless Workers) ─
let io = null;
if (!isWorker) {
  io = new Server(server, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Make io available globally for event emissions from services
  app.set('io', io);

  // Require valid Supabase JWT on every WebSocket connection
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    logger.info(`Socket connected: ${socket.id} (business=${socket.user.business_id})`);
    // Automatically join the authenticated user's own business room
    socket.join(`business:${socket.user.business_id}`);

    socket.on('join:business', (businessId) => {
      // Prevent cross-tenant room eavesdropping
      if (businessId !== socket.user.business_id) {
        logger.warn(`Socket ${socket.id} attempted unauthorized join to business:${businessId}`);
        return;
      }
      socket.join(`business:${socket.user.business_id}`);
    });

    socket.on('disconnect', () => {
      logger.info(`Socket disconnected: ${socket.id}`);
    });
  });
}

// ─── HTTPS Enforcement (Production) ─────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    if (req.path === '/health') return next();
    if (req.headers['x-forwarded-proto'] === 'http') {
      return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    }
    next();
  });
}

// ─── Security Middleware ────────────────────────────────────────────────────
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https://res.cloudinary.com'],
      connectSrc: ["'self'", 'wss:', 'ws:'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
    },
  },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: process.env.NODE_ENV === 'production'
    ? { maxAge: 31536000, includeSubDomains: true, preload: true }
    : false,
}));

app.use(cors({
  origin: corsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-twilio-signature'],
}));

// ─── Rate Limiting ──────────────────────────────────────────────────────────
const makeLimiter = (windowMs, max, message) => rateLimit({
  windowMs,
  max,
  ...(message ? { message } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getRateLimitKey(req, {
    workerMode: isWorker,
    ipKeyGenerator,
  }),
  ...(isWorker ? { store: createLazyRateLimitStore(windowMs) } : {}),
});

const generalLimiter = makeLimiter(15 * 60 * 1000, 200, { error: 'Too many requests, please try again later.' });
const authLimiter    = makeLimiter(15 * 60 * 1000, 15,  { error: 'Too many authentication attempts, please try again later.' });
const smsLimiter     = makeLimiter(15 * 60 * 1000, 30,  { error: 'Too many SMS requests, please slow down.' });
const uploadLimiter  = makeLimiter(15 * 60 * 1000, 30,  { error: 'Too many upload requests, please slow down.' });
const reviewLimiter  = makeLimiter(15 * 60 * 1000, 20,  { error: 'Too many requests, please try again later.' });
const webhookLimiter = makeLimiter(1 * 60 * 1000,  100);

// Apply general limiter to all routes EXCEPT webhooks (they have their own limiter)
app.use((req, res, next) => {
  if (req.path.startsWith('/api/webhooks')) return next();
  return generalLimiter(req, res, next);
});

// ─── Body Parsing ───────────────────────────────────────────────────────────
// Raw body needed for Twilio signature validation
app.use('/api/webhooks', (req, res, next) => {
  express.raw({ type: 'application/x-www-form-urlencoded', limit: '256kb' })(req, res, () => {
    if (req.body) {
      req.rawBody = req.body;
      req.body = Object.fromEntries(new URLSearchParams(req.body.toString()));
    }
    next();
  });
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
if (!isWorker) app.use(compression());

// ─── Logging ────────────────────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined', {
    stream: { write: (msg) => logger.http(msg.trim()) },
  }));
}

// ─── Health Check ───────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ name: 'AI Receptionist API', status: 'ok' });
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    commit: process.env.RENDER_GIT_COMMIT || null,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ─── API Routes ─────────────────────────────────────────────────────────────
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/webhooks', webhookLimiter, webhookRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/calls', callRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/business', businessRoutes);
app.use('/api/reviews', reviewLimiter, reviewRoutes);
app.use('/api/uploads', uploadLimiter, uploadRoutes);
app.use('/api/sms/send', smsLimiter);
app.use('/api/sms', smsRoutes);

// ─── Serve React in production (skip in Cloudflare Workers; frontend is on Pages) ──
if (process.env.NODE_ENV === 'production' && process.env.CLOUDFLARE_WORKER !== 'true') {
  app.use(express.static(path.join(__dirname, '../../client/dist')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../../client/dist/index.html'));
  });
}

// ─── Global Error Handler ────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, next) => {
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: 'File upload error: ' + err.message });
  }
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  logger.error(`Unhandled error: ${err.message}`, { stack: err.stack, path: req.path });
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    error: statusCode >= 500 || process.env.NODE_ENV === 'production'
      ? 'An unexpected error occurred.'
      : err.message,
  });
});

// ─── Start Server ────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

async function start() {
  try {
    await initializeDatabase();
    server.listen(PORT, () => {
      logger.info(`🚀 AI Receptionist server running on port ${PORT}`);
      logger.info(`📡 WebSocket server ready`);
      logger.info(`🌍 Environment: ${process.env.NODE_ENV}`);
      // Warn if Twilio's live voiceUrl doesn't match our public webhook base URL
      verifyTwilioWebhooks().catch(() => {});
      // Start the follow-up cron (runs every 60 seconds)
      startFollowupCron(app);
    });
  } catch (err) {
    logger.error('Failed to start server:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  start();
}

module.exports = { app, server, io, start };
