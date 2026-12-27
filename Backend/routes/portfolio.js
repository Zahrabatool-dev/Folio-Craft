
// routes/portfolio.js - Owner portfolio CRUD, publish, share links,
// version history. All routes require login (cookie or Bearer).

const express   = require('express');
const router    = express.Router();
const mongoose  = require('mongoose');
const Portfolio = require('../models/Portfolio');
const PortfolioVersion = require('../models/PortfolioVersion');
const Message = require('../models/Message');
const { protect } = require('../middleware/auth');
const { needsVerification } = require('../utils/session');
const { buildShareUrls } = require('../utils/share');
const {
  isAllowedImageValue, cloudinaryUrlsInPortfolio, destroyByUrl,
} = require('../utils/cloudinary');
const {
  buildSnapshot, shouldSnapshot, snapshotSummary, restoreFields,
  MAX_VERSIONS_PER_PORTFOLIO,
} = require('../utils/snapshot');
const { validateCustomization, normalizeCustomization } = require('../utils/customization');
const logger = require('../config/logger');

router.use(protect);

const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://folio-craft-6frg.vercel.app').replace(/\/$/, '');
const FIELDS = [
  'portfolioName', 'fullname', 'title', 'bio', 'profile_base64',
  'location', 'email', 'phone', 'description', 'skills_summary',
  'skills', 'projects', 'experience', 'education',
  'linkedin', 'github_social', 'instagram', 'selectedTemplate',
];

// Only http(s) URLs may be stored in link fields (blocks javascript: etc.)
function safeUrl(v) {
  if (typeof v !== 'string' || !v.trim()) return '';
  const s = v.trim();
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.href;
  } catch { return ''; }
}

// Image fields accept a legacy data:image URL or a Cloudinary URL on our
// own cloud (Phase 2 uploads); any other URL is rejected to ''.
function safeImageValue(v) {
  return typeof v === 'string' && isAllowedImageValue(v) ? v : '';
}

// Throws an error with .status 400 on invalid customization (bad hex color,
// unknown font, non-boolean section) so create/update reject it consistently
// instead of silently storing or dropping it. Partial customization objects
// merge onto the portfolio's current values (defaults for a new portfolio).
function sanitize(body, baseCustomization) {
  const out = {};
  if (body && body.customization !== undefined) {
    const verdict = validateCustomization(
      body.customization,
      normalizeCustomization(baseCustomization),
    );
    if (!verdict.ok) {
      const err = new Error(verdict.error);
      err.status = 400;
      throw err;
    }
    out.customization = verdict.value;
  }
  FIELDS.forEach((f) => { if (body && body[f] !== undefined) out[f] = body[f]; });
  ['linkedin', 'github_social', 'instagram'].forEach((f) => {
    if (out[f] !== undefined) out[f] = safeUrl(out[f]);
  });
  if (Array.isArray(out.projects)) {
    out.projects = out.projects.slice(0, 50).map((p) => ({
      title: String((p && p.title) || '').slice(0, 150),
      description: String((p && p.description) || '').slice(0, 2000),
      tech: Array.isArray(p && p.tech) ? p.tech.slice(0, 20).map((t) => String(t).slice(0, 50)) : [],
      github: safeUrl(p && p.github),
      live: safeUrl(p && p.live),
      image_base64: safeImageValue(p && p.image_base64),
    })).filter((p) => p.title);
  }
  if (Array.isArray(out.skills)) {
    out.skills = out.skills.slice(0, 60).map((s) => ({
      name: String((s && s.name) || '').slice(0, 80),
      level: Math.min(100, Math.max(0, Number(s && s.level) || 0)),
      category: String((s && s.category) || 'Other').slice(0, 50),
    })).filter((s) => s.name);
  }
  ['experience', 'education'].forEach((f) => {
    if (Array.isArray(out[f])) out[f] = out[f].slice(0, 30);
  });
  if (out.profile_base64 !== undefined) {
    out.profile_base64 = safeImageValue(out.profile_base64);
  }
  return out;
}

function handleErr(res, error, msg) {
  if (error.status === 400) return res.status(400).json({ error: error.message });
  if (error.name === 'ValidationError') {
    const first = Object.values(error.errors || {})[0];
    return res.status(400).json({ error: first ? first.message : 'Invalid data.' });
  }
  if (error.name === 'CastError') return res.status(400).json({ error: 'Invalid portfolio id.' });
  return res.status(500).json({ error: msg });
}

async function findOwned(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ error: 'Portfolio not found.' });
    return null;
  }
  const portfolio = await Portfolio.findOne({ _id: req.params.id, user: req.user._id });
  if (!portfolio) res.status(404).json({ error: 'Portfolio not found.' });
  return portfolio;
}

// Snapshot the portfolio's current content into version history.
// Fail-soft by design: a snapshot problem must never fail the save/publish
// the user actually asked for. Dedupes against the latest version and
// prunes to the newest MAX_VERSIONS_PER_PORTFOLIO.
async function snapshotPortfolio(portfolio, ownerId, reason) {
  try {
    const snapshot = buildSnapshot(portfolio);
    const latest = await PortfolioVersion.findOne({ portfolio: portfolio._id })
      .sort({ createdAt: -1 }).select('snapshot').lean();
    if (!shouldSnapshot(latest && latest.snapshot, snapshot)) return null;
    const version = await PortfolioVersion.create({
      portfolio: portfolio._id,
      owner: ownerId,
      snapshot,
      reason,
    });
    const excess = await PortfolioVersion.find({ portfolio: portfolio._id })
      .sort({ createdAt: -1 })
      .skip(MAX_VERSIONS_PER_PORTFOLIO)
      .select('_id').lean();
    if (excess.length) {
      await PortfolioVersion.deleteMany({ _id: { $in: excess.map((v) => v._id) } });
    }
    return version;
  } catch (err) {
    logger.warn('Portfolio snapshot failed: ' + err.message);
    return null;
  }
}

// GET /api/portfolio/all
router.get('/all', async (req, res) => {
  try {
    const portfolios = await Portfolio.find({ user: req.user._id })
      .select('-views').sort({ updatedAt: -1 });
    res.json({ success: true, portfolios });
  } catch (error) { handleErr(res, error, 'Something went wrong loading portfolios.'); }
});

// POST /api/portfolio/create
router.post('/create', async (req, res) => {
  try {
    const name = req.body && typeof req.body.portfolioName === 'string'
      ? req.body.portfolioName.trim().slice(0, 100) : '';
    const count = await Portfolio.countDocuments({ user: req.user._id });
    if (count >= 50) return res.status(400).json({ error: 'Portfolio limit reached (50).' });
    const fields = sanitize({ customization: req.body && req.body.customization });
    const portfolio = await Portfolio.create({
      user: req.user._id,
      portfolioName: name || 'My Portfolio ' + (count + 1),
      fullname: req.user.name,
      email: req.user.email,
      ...(fields.customization ? { customization: fields.customization } : {}),
    });
    res.status(201).json({ success: true, message: 'New portfolio created!', portfolio });
  } catch (error) { handleErr(res, error, 'Something went wrong creating the portfolio.'); }
});

// GET /api/portfolio/share-link - latest published portfolio's link
// (must be registered before /:id so "share-link" is not treated as an id)
router.get('/share-link', async (req, res) => {
  try {
    const portfolio = await Portfolio.findOne({ user: req.user._id, isPublished: true })
      .sort({ updatedAt: -1 });
    if (!portfolio) return res.status(400).json({ error: 'Publish a portfolio first.' });
    res.json({
      success: true,
      ...buildShareUrls(FRONTEND_URL, portfolio, req.user.username),
    });
  } catch (error) { handleErr(res, error, 'Failed to get share link.'); }
});

// GET /api/portfolio - most recently updated portfolio (null if none yet;
// reading must never create an empty portfolio as a side effect)
router.get('/', async (req, res) => {
  try {
    const portfolio = await Portfolio.findOne({ user: req.user._id })
      .select('-views').sort({ updatedAt: -1 });
    res.json({ success: true, portfolio: portfolio || null });
  } catch (error) { handleErr(res, error, 'Something went wrong loading the portfolio.'); }
});

// PUT /api/portfolio - update most recently updated portfolio
router.put('/', async (req, res) => {
  try {
    let portfolio = await Portfolio.findOne({ user: req.user._id }).sort({ updatedAt: -1 });
    if (!portfolio) portfolio = new Portfolio({ user: req.user._id });
    Object.assign(portfolio, sanitize(req.body, portfolio.customization));
    await portfolio.save();
    await snapshotPortfolio(portfolio, req.user._id, 'save');
    res.json({ success: true, message: 'Portfolio saved!', portfolio });
  } catch (error) { handleErr(res, error, 'Something went wrong saving the portfolio.'); }
});

// GET /api/portfolio/:id
router.get('/:id', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    const obj = portfolio.toObject();
    delete obj.views;
    res.json({ success: true, portfolio: obj });
  } catch (error) { handleErr(res, error, 'Something went wrong loading the portfolio.'); }
});

// PUT /api/portfolio/:id
router.put('/:id', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    Object.assign(portfolio, sanitize(req.body, portfolio.customization));
    portfolio.metaTitle = `${portfolio.fullname || 'Portfolio'} | Portfolio`;
    portfolio.metaDescription = portfolio.bio || portfolio.description || '';
    await portfolio.save();
    await snapshotPortfolio(portfolio, req.user._id, 'save');
    res.json({ success: true, message: 'Portfolio saved!', portfolio });
  } catch (error) { handleErr(res, error, 'Something went wrong saving the portfolio.'); }
});

// DELETE /api/portfolio/:id
router.delete('/:id', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    const imageUrls = cloudinaryUrlsInPortfolio(portfolio.toObject());
    await PortfolioVersion.deleteMany({ portfolio: portfolio._id });
    await Message.deleteMany({ portfolio: portfolio._id });
    await Portfolio.findByIdAndDelete(portfolio._id);
    // Best-effort hosted-image cleanup; never fail the delete over it.
    await Promise.allSettled(imageUrls.map((url) => destroyByUrl(url)));
    res.json({ success: true, message: 'Portfolio deleted.' });
  } catch (error) { handleErr(res, error, 'Something went wrong deleting the portfolio.'); }
});

// POST /api/portfolio/:id/publish
router.post('/:id/publish', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    // Phase 2 verification gate (grandfathered/Google users pass:
    // verificationRequired is false for them).
    if (needsVerification(req.user)) {
      return res.status(403).json({
        error: 'Please verify your email before publishing.',
        code: 'EMAIL_NOT_VERIFIED',
      });
    }
    if (!portfolio.fullname) {
      return res.status(400).json({ error: 'Save your name before publishing.' });
    }
    if (!portfolio.shareId) {
      portfolio.shareId = require('crypto').randomBytes(9).toString('hex');
    }
    portfolio.isPublished = true;
    await portfolio.save();
    await snapshotPortfolio(portfolio, req.user._id, 'publish');
    res.json({
      success: true,
      message: 'Portfolio published!',
      ...buildShareUrls(FRONTEND_URL, portfolio, req.user.username),
    });
  } catch (error) { handleErr(res, error, 'Something went wrong publishing the portfolio.'); }
});

// POST /api/portfolio/:id/unpublish - take the share link offline and
// rotate the shareId so the old link can never work again.
router.post('/:id/unpublish', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    portfolio.isPublished = false;
    portfolio.shareId = require('crypto').randomBytes(9).toString('hex');
    await portfolio.save();
    res.json({ success: true, message: 'Portfolio unpublished. The old share link no longer works.' });
  } catch (error) { handleErr(res, error, 'Something went wrong unpublishing the portfolio.'); }
});

// GET /api/portfolio/:id/share-link
router.get('/:id/share-link', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    if (!portfolio.isPublished) {
      return res.status(400).json({ error: 'Publish the portfolio first.' });
    }
    res.json({
      success: true,
      ...buildShareUrls(FRONTEND_URL, portfolio, req.user.username),
    });
  } catch (error) { handleErr(res, error, 'Failed to get share link.'); }
});

// GET /api/portfolio/:id/versions - newest first, summaries only
// (full snapshots can contain base64 images; never ship them in a list).
router.get('/:id/versions', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    const versions = await PortfolioVersion.find({
      portfolio: portfolio._id,
      owner: req.user._id,
    }).sort({ createdAt: -1 }).limit(MAX_VERSIONS_PER_PORTFOLIO).lean();
    res.json({
      success: true,
      versions: versions.map((v) => ({
        _id: v._id,
        reason: v.reason,
        createdAt: v.createdAt,
        summary: snapshotSummary(v.snapshot),
      })),
    });
  } catch (error) { handleErr(res, error, 'Failed to load version history.'); }
});

// POST /api/portfolio/:id/versions/:versionId/restore
// Snapshots the current state first (reason 'pre-restore', so restore is
// itself undoable), then applies the snapshot's content fields only -
// isPublished/shareId/views/totalViews are untouched.
router.post('/:id/versions/:versionId/restore', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    if (!mongoose.isValidObjectId(req.params.versionId)) {
      return res.status(404).json({ error: 'Version not found.' });
    }
    const version = await PortfolioVersion.findOne({
      _id: req.params.versionId,
      portfolio: portfolio._id,
      owner: req.user._id,
    }).lean();
    if (!version) return res.status(404).json({ error: 'Version not found.' });
    await snapshotPortfolio(portfolio, req.user._id, 'pre-restore');
    Object.assign(portfolio, restoreFields(version.snapshot));
    portfolio.customization = normalizeCustomization(portfolio.customization);
    await portfolio.save();
    const obj = portfolio.toObject();
    delete obj.views;
    res.json({ success: true, message: 'Version restored!', portfolio: obj });
  } catch (error) { handleErr(res, error, 'Failed to restore version.'); }
});

module.exports = router;
