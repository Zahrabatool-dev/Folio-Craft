
// routes/auth.js - Register, Login, Profile, Google OAuth, Password Reset

const express   = require('express');
const router    = express.Router();
const User      = require('../models/User');
const Portfolio = require('../models/Portfolio');
const Message   = require('../models/Message');
const crypto    = require('crypto');
const { protect, generateToken } = require('../middleware/auth');
const { sendPasswordResetEmail } = require('../config/email');
const logger = require('../config/logger');

const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://folio-craft-6frg.vercel.app').replace(/\/$/, '');
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const isStr = (v) => typeof v === 'string';
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

// Dummy hash so login timing does not reveal whether an email exists.
const DUMMY_HASH = '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv';

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!isStr(name) || !isStr(email) || !isStr(password) || !name.trim() || !email.trim()) {
      return res.status(400).json({ error: 'Name, email and password are required.' });
    }
    if (!EMAIL_RE.test(email.trim())) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const cleanEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(400).json({ error: 'This email is already registered. Please login.' });
    }
    const user = await User.create({ name: name.trim(), email: cleanEmail, password });
    // No auto-created empty portfolio: the user creates their first one
    // explicitly (wizard / POST /api/portfolio/create).
    const token = generateToken(user);
    res.status(201).json({
      success: true,
      message: 'Account created! Welcome to FolioCraft.',
      token,
      user: user.toSafeObject(),
    });
  } catch (error) {
    logger.error('Register failed', error.message);
    if (error.code === 11000) return res.status(400).json({ error: 'This email is already in use.' });
    if (error.name === 'ValidationError') {
      const first = Object.values(error.errors || {})[0];
      return res.status(400).json({ error: first ? first.message : 'Invalid data.' });
    }
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!isStr(email) || !isStr(password) || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
    const bcrypt = require('bcryptjs');
    const isMatch = user && user.password
      ? await user.comparePassword(password)
      : await bcrypt.compare(password, DUMMY_HASH).catch(() => false);
    if (!user || !isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const token = generateToken(user);
    res.json({
      success: true,
      message: `Welcome back, ${user.name}!`,
      token,
      user: user.toSafeObject(),
    });
  } catch (error) {
    logger.error('Login failed', error.message);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// GET /api/auth/me
router.get('/me', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const portfolio = await Portfolio.findOne({ user: req.user._id })
      .select('-views').sort({ updatedAt: -1 });
    res.json({ success: true, user: user.toSafeObject(), portfolio: portfolio || null });
  } catch (error) {
    logger.error('Get me failed', error.message);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

// PUT /api/auth/change-password
router.put('/change-password', protect, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!isStr(currentPassword) || !isStr(newPassword)) {
      return res.status(400).json({ error: 'Current and new password are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }
    const user = await User.findById(req.user._id).select('+password');
    const isMatch = user.password ? await user.comparePassword(currentPassword) : false;
    if (!isMatch) return res.status(401).json({ error: 'Current password is incorrect.' });
    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // revoke other sessions
    await user.save();
    res.json({ success: true, message: 'Password changed successfully! Please login again.', token: generateToken(user) });
  } catch (error) {
    logger.error('Change password failed', error.message);
    res.status(500).json({ error: 'Failed to change password.' });
  }
});

// DELETE /api/auth/delete-account  (requires password or explicit confirm)
router.delete('/delete-account', protect, async (req, res) => {
  try {
    const { password, confirm } = req.body || {};
    const user = await User.findById(req.user._id).select('+password');
    let ok = confirm === 'DELETE';
    if (!ok && isStr(password) && user.password) ok = await user.comparePassword(password);
    if (!ok) {
      return res.status(400).json({ error: 'Please confirm with your password or confirm: "DELETE".' });
    }
    await Message.deleteMany({ owner: req.user._id });
    await Portfolio.deleteMany({ user: req.user._id });
    await User.findByIdAndDelete(req.user._id);
    res.json({ success: true, message: 'Account deleted successfully.' });
  } catch (error) {
    logger.error('Delete account failed', error.message);
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});

// ── Google OAuth ──
function googleRedirectUri() {
  return process.env.GOOGLE_CALLBACK_URL ||
    'https://folio-craft-two.vercel.app/api/auth/google/callback';
}

router.get('/google', (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID) {
    return res.redirect(`${FRONTEND_URL}/index.html?error=google_not_configured`);
  }
  const state = crypto.randomBytes(16).toString('hex');
  res.setHeader('Set-Cookie',
    `fc_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=600`);
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' +
    `client_id=${encodeURIComponent(process.env.GOOGLE_CLIENT_ID)}` +
    `&redirect_uri=${encodeURIComponent(googleRedirectUri())}` +
    '&response_type=code&scope=openid%20email%20profile' +
    `&state=${state}`;
  res.redirect(url);
});

router.get('/google/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    const cookieState = (req.headers.cookie || '').split(';')
      .map((c) => c.trim()).find((c) => c.startsWith('fc_oauth_state='));
    const expected = cookieState ? cookieState.split('=')[1] : '';
    res.setHeader('Set-Cookie', 'fc_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=0');
    if (!code || !state || !expected || state !== expected) {
      return res.redirect(`${FRONTEND_URL}/index.html?error=google_state_mismatch`);
    }
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: googleRedirectUri(),
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      return res.redirect(`${FRONTEND_URL}/index.html?error=token_failed`);
    }
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const googleUser = await userRes.json();
    if (!googleUser.email || googleUser.verified_email === false) {
      return res.redirect(`${FRONTEND_URL}/index.html?error=google_email_unverified`);
    }
    const email = String(googleUser.email).toLowerCase();
    let user = await User.findOne({ $or: [{ googleId: googleUser.id }, { email }] });
    if (!user) {
      user = await User.create({
        name: googleUser.name || 'FolioCraft User',
        email,
        avatar: googleUser.picture,
        // Random unusable password: Google accounts must not be reachable
        // through the normal email/password login form.
        password: crypto.randomBytes(32).toString('hex'),
        googleId: googleUser.id,
        isVerified: true,
      });
      // No auto-created empty portfolio (same as email registration).
    } else {
      // Legacy Google accounts were created with a predictable password
      // ('google_' + id). If that still matches, rotate it to random.
      const withPw = await User.findById(user._id).select('+password');
      if (withPw.password && await withPw.comparePassword('google_' + googleUser.id)) {
        withPw.password = crypto.randomBytes(32).toString('hex');
        await withPw.save();
      }
      user.googleId = googleUser.id;
      user.avatar = googleUser.picture || user.avatar;
      user.isVerified = true;
      await user.save();
    }
    const token = generateToken(user);
    res.redirect(`${FRONTEND_URL}/index.html?token=${encodeURIComponent(token)}` +
      `&name=${encodeURIComponent(user.name)}&avatar=${encodeURIComponent(user.avatar || '')}`);
  } catch (err) {
    logger.error('Google auth failed', err.message);
    res.redirect(`${FRONTEND_URL}/index.html?error=server_error`);
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res) => {
  // Always the same response, whether or not the email exists.
  const generic = {
    success: true,
    message: 'If this email is registered, a reset link has been sent.',
  };
  try {
    const { email } = req.body || {};
    if (!isStr(email) || !EMAIL_RE.test(email.trim())) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) return res.json(generic);
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = hashToken(resetToken); // store only the hash
    user.resetPasswordExpires = Date.now() + 60 * 60 * 1000;
    await user.save();
    try {
      await sendPasswordResetEmail(user.email, resetToken, user.name);
    } catch (mailErr) {
      logger.error('Reset email failed', mailErr.message);
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = undefined;
      await user.save().catch(() => {});
    }
    return res.json(generic);
  } catch (error) {
    logger.error('Forgot password failed', error.message);
    return res.json(generic);
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    // Type-check first: an object token (e.g. {"$gt":""}) must never reach
    // the query, otherwise it becomes a NoSQL operator.
    if (!isStr(token) || !isStr(newPassword) || !token) {
      return res.status(400).json({ error: 'Token and new password are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const user = await User.findOne({
      resetPasswordToken: hashToken(token),
      resetPasswordExpires: { $gt: Date.now() },
    });
    if (!user) {
      return res.status(400).json({ error: 'Reset link has expired or is invalid. Please try again.' });
    }
    user.password = newPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // revoke old sessions
    await user.save();
    res.json({ success: true, message: 'Password reset successfully! You can now login.' });
  } catch (error) {
    logger.error('Reset password failed', error.message);
    res.status(500).json({ error: 'Failed to reset password. Please try again.' });
  }
});

module.exports = router;
