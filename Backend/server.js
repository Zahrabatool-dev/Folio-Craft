require('dotenv').config();
const express   = require('express');
const cors      = require('cors');
const helmet    = require('helmet');
const rateLimit = require('express-rate-limit');
const mongoose  = require('mongoose');
const connectDB = require('./config/database');
const logger    = require('./config/logger');

const authRoutes      = require('./routes/auth');
const portfolioRoutes = require('./routes/portfolio');
const publicRoutes    = require('./routes/public');
const analyticsRoutes = require('./routes/analytics');
const messagesRoutes  = require('./routes/messages');
const uploadsRoutes   = require('./routes/uploads');
const importRoutes    = require('./routes/import');
const aiRoutes        = require('./routes/ai');
const { getAllowedOrigins } = require('./utils/origins');

const app = express();
app.set('trust proxy', 1);

// Warn early (names only, never values) if required config is missing.
['MONGODB_URI', 'JWT_SECRET'].forEach((name) => {
  if (!process.env[name]) logger.warn(`${name} is not set - API calls that need it will fail.`);
});

app.use(helmet());

// Exact origins only. A wildcard *.vercel.app rule would let ANY Vercel
// deployment make credentialed calls to this API. Shared with the CSRF
// Origin check via utils/origins.js so the lists cannot drift.
const allowedOrigins = getAllowedOrigins();

app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  // X-FolioCraft-Client is the CSRF header required on cookie-authenticated
  // mutations (see utils/csrf.js); it must be allowed through preflight.
  allowedHeaders: ['Content-Type', 'Authorization', 'X-FolioCraft-Client'],
  optionsSuccessStatus: 204,
}));

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many requests. Please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
});

// Phase 3: imports call external APIs / parse PDFs, AI calls a paid-quota
// model API - both get tighter per-IP limits than the general one.
const importLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many import requests. Please try again later.' },
});

const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many AI requests. Please try again in an hour.' },
});

app.use('/api/', generalLimiter);
app.use('/api/import', importLimiter);
app.use('/api/ai', aiLimiter);
['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password',
 '/api/auth/reset-password', '/api/auth/change-password',
 '/api/auth/resend-verification'].forEach((path) => {
  app.use(path, authLimiter);
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'FolioCraft Backend is running!',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'not-connected',
    timestamp: new Date().toISOString(),
  });
});

// Make sure the DB connection is ready before handling API requests
// (important on serverless cold starts).
app.use('/api', async (req, res, next) => {
  if (req.method === 'GET' && req.path === '/auth/google') return next();
  try {
    await connectDB();
    next();
  } catch (err) {
    logger.error('Database unavailable', err.message);
    res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });
  }
});

app.use('/api/auth',      authRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/public',    publicRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/messages',  messagesRoutes);
app.use('/api/uploads',   uploadsRoutes);
// Import/AI handlers themselves need no DB, but `protect` loads the user
// from MongoDB, so they mount after the DB-ready middleware like the rest.
app.use('/api/import',    importRoutes);
app.use('/api/ai',        aiRoutes);

app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found.` });
});

app.use((err, req, res, next) => {
  if (err && err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload too large. Please use smaller images.' });
  }
  if (err && err.name === 'ValidationError') {
    const first = Object.values(err.errors || {})[0];
    return res.status(400).json({ error: first ? first.message : 'Invalid data.' });
  }
  if (err && err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid id.' });
  }
  logger.error('Server Error', err.message);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'Something went wrong.' : err.message,
  });
});

// Only listen when run directly (local dev). On Vercel the exported app
// is invoked as a serverless function.
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;
  connectDB().catch((err) => logger.error('MongoDB connection failed', err.message));
  app.listen(PORT, () => {
    logger.banner();
    logger.success(`Server running on port ${PORT}`);
    logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
    logger.info('Health check: /api/health');
  });
}

module.exports = app;
