// routes/public.js - Public Portfolio View + Contact Form (no login needed)

const express   = require('express');
const router    = express.Router();
const crypto    = require('crypto');
const jwt       = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const Portfolio = require('../models/Portfolio');
const Message   = require('../models/Message');
const User      = require('../models/User');
const { sendContactNotificationEmail } = require('../config/email');
const { parseCookies, ACCESS_COOKIE } = require('../utils/cookies');
const logger = require('../config/logger');

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const isStr = (v) => typeof v === 'string';

// Resolve /p/:idOrSlug: an exact shareId match wins first (unguessable
// links keep working forever); otherwise treat the segment as a username
// and serve that owner's most recently updated published portfolio.
// Returns { portfolio, username } or { portfolio: null }.
async function resolvePublished(idOrSlug, select) {
  if (!isStr(idOrSlug) || !idOrSlug) return { portfolio: null, username: null };
  const byShareId = await Portfolio.findOne({ shareId: idOrSlug, isPublished: true })
    .select(select);
  if (byShareId) {
    const owner = await User.findById(byShareId.user).select('username').lean()
      .catch(() => null);
    return { portfolio: byShareId, username: (owner && owner.username) || null };
  }
  const owner = await User.findOne({ username: idOrSlug.toLowerCase() })
    .select('_id username').lean();
  if (!owner) return { portfolio: null, username: null };
  const portfolio = await Portfolio.findOne({ user: owner._id, isPublished: true })
    .select(select)
    .sort({ updatedAt: -1 });
  return { portfolio: portfolio || null, username: owner.username || null };
}

// GET /api/public/p/:idOrSlug - Share link se portfolio dekho
router.get('/p/:idOrSlug', async (req, res) => {
  try {
    const { portfolio, username } = await resolvePublished(
      req.params.idOrSlug, '-views' // Analytics/private data hide (toPublicObject strips user)
    );

    if (!portfolio) {
      return res.status(404).json({
        error: 'Portfolio not found or not published.'
      });
    }

    // View record karo (background mein - response delay na ho).
    // Bots, the owner, and repeats within 30 minutes are not counted.
    recordView(portfolio, req).catch((err) => logger.warn('View record failed: ' + err.message));

    res.json({
      success: true,
      username,
      portfolio: portfolio.toPublicObject()
    });

  } catch (error) {
    logger.error('Public portfolio fetch failed', error.message);
    res.status(500).json({ error: 'something went wrong bringing portfolio.' });
  }
});

// GET /api/public/check/:idOrSlug - Check karo portfolio exist karta hai
router.get('/check/:idOrSlug', async (req, res) => {
  try {
    const { portfolio, username } = await resolvePublished(
      req.params.idOrSlug, 'fullname title shareId user'
    );

    if (!portfolio) {
      return res.json({ exists: false });
    }

    res.json({
      exists: true,
      name: portfolio.fullname,
      title: portfolio.title,
      shareId: portfolio.shareId,
      username
    });

  } catch (error) {
    res.status(500).json({ error: 'something went wrong to check.' });
  }
});

// POST /api/public/contact/:idOrSlug - Visitor message to the portfolio owner
// Note: express-rate-limit uses in-memory storage, so on serverless each
// warm instance counts separately - this slows abuse down, it is not a
// hard global cap.
const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many messages. Please try again later.' },
});

router.post('/contact/:idOrSlug', contactLimiter, async (req, res) => {
  try {
    const { name, email, message, website } = req.body || {};

    // Honeypot: real visitors never fill the hidden "website" field.
    // Pretend success so bots don't learn they were caught; save nothing.
    if (isStr(website) && website.trim()) {
      return res.status(201).json({ success: true, message: 'Message sent.' });
    }

    if (!isStr(name) || !isStr(email) || !isStr(message)) {
      return res.status(400).json({ error: 'Name, email and message are required.' });
    }
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanMessage = message.trim();
    if (cleanName.length < 1 || cleanName.length > 100) {
      return res.status(400).json({ error: 'Name must be 1-100 characters.' });
    }
    if (cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (cleanMessage.length < 1 || cleanMessage.length > 2000) {
      return res.status(400).json({ error: 'Message must be 1-2000 characters.' });
    }

    const { portfolio } = await resolvePublished(
      req.params.idOrSlug, '_id user portfolioName fullname'
    );
    if (!portfolio) {
      return res.status(404).json({ error: 'Portfolio not found or not published.' });
    }

    await Message.create({
      portfolio: portfolio._id,
      owner: portfolio.user,
      senderName: cleanName,
      senderEmail: cleanEmail,
      message: cleanMessage,
    });

    // Notify the owner by email, fail-soft: the message is already saved,
    // so a mail problem must never fail this request. Awaited (not
    // fire-and-forget) because serverless may freeze after the response.
    try {
      const owner = await User.findById(portfolio.user).select('name email').lean();
      if (owner && owner.email) {
        await sendContactNotificationEmail(
          owner.email,
          owner.name,
          cleanName,
          cleanEmail,
          cleanMessage,
          portfolio.portfolioName || portfolio.fullname || 'your portfolio'
        ).catch((err) => logger.warn('Contact notification failed: ' + err.message));
      }
    } catch (err) {
      logger.warn('Contact notification lookup failed: ' + err.message);
    }

    res.status(201).json({ success: true, message: 'Message sent.' });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const first = Object.values(error.errors || {})[0];
      return res.status(400).json({ error: first ? first.message : 'Invalid data.' });
    }
    logger.error('Contact message failed', error.message);
    res.status(500).json({ error: 'Something went wrong sending your message. Please try again.' });
  }
});

// Helper: View Record karo (bots / owner / 30-min repeats skipped)
const BOT_UA_RE = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegram|discord|slack|headless|lighthouse|pingdom|uptimerobot|curl|wget|python-requests/i;
const DEDUPE_WINDOW_MS = 30 * 60 * 1000;

async function recordView(portfolio, req) {
  const ua = req.headers['user-agent'] || '';

  // Link-preview fetchers (WhatsApp/Telegram/Discord/...) and crawlers
  // are not real visits.
  if (BOT_UA_RE.test(ua)) return;

  // Owner viewing their own portfolio doesn't count. An invalid/expired
  // token just means "treat as a normal visitor" - never error here.
  // Phase 2: the owner is recognised via the fc_access cookie as well as
  // a legacy Bearer token.
  if (process.env.JWT_SECRET) {
    const authHeader = req.headers.authorization;
    const candidates = [
      parseCookies(req.headers.cookie)[ACCESS_COOKIE],
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null,
    ].filter(Boolean);
    for (const token of candidates) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        if (decoded && decoded.type !== 'refresh' &&
            String(decoded.id) === String(portfolio.user)) return;
      } catch { /* invalid token = visitor */ }
    }
  }

  // User agent se device detect karo
  let device = 'desktop';
  if (/mobile/i.test(ua))  device = 'mobile';
  if (/tablet/i.test(ua))  device = 'tablet';

  let referrer = 'direct';
  try {
    const ref = req.headers.referer || req.headers.referrer;
    if (ref) referrer = new URL(ref).hostname || 'direct';
  } catch { referrer = 'direct'; }

  // Repeat dedupe: hash ip+ua+portfolio (salted, raw IP never stored).
  const ip = req.ip ||
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    'unknown';
  const salt = process.env.VISITOR_HASH_SALT || process.env.JWT_SECRET || '';
  const visitorHash = crypto.createHash('sha256')
    .update(`${ip}|${ua}|${portfolio._id}|${salt}`)
    .digest('hex');

  const cutoff = new Date(Date.now() - DEDUPE_WINDOW_MS);
  await Portfolio.recordViewAtomic(
    portfolio._id,
    { date: new Date(), device, referrer, visitorHash },
    cutoff
  );
}

module.exports = router;
