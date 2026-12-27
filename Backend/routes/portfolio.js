
const express   = require('express');
const router    = express.Router();
const mongoose  = require('mongoose');
const Portfolio = require('../models/Portfolio');
const Message = require('../models/Message');
const { protect } = require('../middleware/auth');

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

function sanitize(body) {
  const out = {};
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
      image_base64: typeof (p && p.image_base64) === 'string' &&
        /^data:image\/(png|jpe?g|webp|gif);base64,/.test(p.image_base64) ? p.image_base64 : '',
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
  if (typeof out.profile_base64 === 'string' && out.profile_base64 &&
      !/^data:image\/(png|jpe?g|webp|gif);base64,/.test(out.profile_base64)) {
    out.profile_base64 = '';
  }
  return out;
}

function handleErr(res, error, msg) {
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
    const portfolio = await Portfolio.create({
      user: req.user._id,
      portfolioName: name || 'My Portfolio ' + (count + 1),
      fullname: req.user.name,
      email: req.user.email,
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
      shareUrl: `${FRONTEND_URL}/p/${portfolio.shareId}`,
      shareId: portfolio.shareId,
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
    Object.assign(portfolio, sanitize(req.body));
    await portfolio.save();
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
    Object.assign(portfolio, sanitize(req.body));
    portfolio.metaTitle = `${portfolio.fullname || 'Portfolio'} | Portfolio`;
    portfolio.metaDescription = portfolio.bio || portfolio.description || '';
    await portfolio.save();
    res.json({ success: true, message: 'Portfolio saved!', portfolio });
  } catch (error) { handleErr(res, error, 'Something went wrong saving the portfolio.'); }
});

// DELETE /api/portfolio/:id
router.delete('/:id', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    await Message.deleteMany({ portfolio: portfolio._id });
    await Portfolio.findByIdAndDelete(portfolio._id);
    res.json({ success: true, message: 'Portfolio deleted.' });
  } catch (error) { handleErr(res, error, 'Something went wrong deleting the portfolio.'); }
});

// POST /api/portfolio/:id/publish
router.post('/:id/publish', async (req, res) => {
  try {
    const portfolio = await findOwned(req, res);
    if (!portfolio) return;
    if (!portfolio.fullname) {
      return res.status(400).json({ error: 'Save your name before publishing.' });
    }
    if (!portfolio.shareId) {
      portfolio.shareId = require('crypto').randomBytes(9).toString('hex');
    }
    portfolio.isPublished = true;
    await portfolio.save();
    res.json({
      success: true,
      message: 'Portfolio published!',
      shareUrl: `${FRONTEND_URL}/p/${portfolio.shareId}`,
      shareId: portfolio.shareId,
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
      shareUrl: `${FRONTEND_URL}/p/${portfolio.shareId}`,
      shareId: portfolio.shareId,
    });
  } catch (error) { handleErr(res, error, 'Failed to get share link.'); }
});

module.exports = router;
