
// routes/auth.js - Register, Login, Refresh/Logout (cookie sessions),
// Profile, Username slug, Email verification, Google OAuth, Password Reset
//
// Phase 2: auth tokens live ONLY in httpOnly cookies (fc_access 15m,
// fc_refresh 30d). No endpoint returns a token in JSON anymore.

const express   = require('express');
const router    = express.Router();
const jwt       = require('jsonwebtoken');
const User      = require('../models/User');
const Portfolio = require('../models/Portfolio');
const PortfolioVersion = require('../models/PortfolioVersion');
const Message   = require('../models/Message');
const crypto    = require('crypto');
const {
  protect, issueTokens, issueSessionCookies, setAuthCookies, clearCookies,
} = require('../middleware/auth');
const { sendPasswordResetEmail, sendVerificationEmail } = require('../config/email');
const { parseCookies, appendSetCookies, REFRESH_COOKIE } = require('../utils/cookies');
const { hasClientHeader } = require('../utils/csrf');
const {
  hashToken, evaluateRefresh, removeSession, revokeAllSessions,
  issueVerificationToken, checkVerificationToken, needsVerification,
} = require('../utils/session');
const { validateUsername } = require('../utils/slug');
const { cloudinaryUrlsInPortfolio, destroyByUrl } = require('../utils/cloudinary');
const logger = require('../config/logger');

const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://folio-craft-6frg.vercel.app').replace(/\/$/, '');
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const isStr = (v) => typeof v === 'string';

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
    const user = new User({
      name: name.trim(),
      email: cleanEmail,
      password,
      isVerified: false,
      verificationRequired: true,
    });
    const rawVerificationToken = issueVerificationToken(user);
    // Sets fc_access + fc_refresh cookies and saves the user (with the
    // verification-token hash and the first refresh session).
    // No auto-created empty portfolio: the user creates their first one
    // explicitly (wizard / POST /api/portfolio/create).
    await issueSessionCookies(res, user);
    // Fail-soft: registration succeeds even if email is not configured;
    // the user can resend from the app once EMAIL_* vars are set.
    await sendVerificationEmail(user.email, rawVerificationToken, user.name)
      .catch((err) => logger.warn('Verification email failed: ' + err.message));
    res.status(201).json({
      success: true,
      message: 'Account created! Please verify your email using the link we sent you before publishing your portfolio.',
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
    const user = await User.findOne({ email: email.trim().toLowerCase() })
      .select('+password +refreshSessions');
    const bcrypt = require('bcryptjs');
    const isMatch = user && user.password
      ? await user.comparePassword(password)
      : await bcrypt.compare(password, DUMMY_HASH).catch(() => false);
    if (!user || !isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    // Grandfather rule: pre-Phase-2 users have verificationRequired
    // undefined/false and are treated as verified (see toSafeObject /
    // utils/session.needsVerification). Nothing to migrate here.
    await issueSessionCookies(res, user);
    res.json({
      success: true,
      message: `Welcome back, ${user.name}!`,
      user: user.toSafeObject(),
    });
  } catch (error) {
    logger.error('Login failed', error.message);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// POST /api/auth/refresh - rotate the refresh cookie, mint a new access
// cookie. Cookie-authenticated mutation, so the CSRF client header is
// mandatory. Reuse of an already-rotated refresh token revokes everything.
router.post('/refresh', async (req, res) => {
  try {
    if (!hasClientHeader(req.headers)) {
      return res.status(403).json({ error: 'CSRF check failed.' });
    }
    const presented = parseCookies(req.headers.cookie)[REFRESH_COOKIE];
    if (!presented) {
      return res.status(401).json({ error: 'Session has expired, please login again.' });
    }
    let decoded;
    try {
      decoded = jwt.verify(presented, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      clearCookies(res);
      return res.status(401).json({ error: 'Session has expired, please login again.' });
    }
    if (decoded.type !== 'refresh' || !decoded.id) {
      clearCookies(res);
      return res.status(401).json({ error: 'Invalid session, please login again.' });
    }
    const user = await User.findById(decoded.id).select('+refreshSessions');
    if (!user) {
      clearCookies(res);
      return res.status(401).json({ error: 'User not found.' });
    }
    if ((decoded.tv || 0) !== (user.tokenVersion || 0)) {
      clearCookies(res);
      return res.status(401).json({ error: 'Session has expired, please login again.' });
    }

    const verdict = evaluateRefresh(user, presented);
    if (verdict.action === 'reuse') {
      // Valid JWT, unknown session hash: this token was already rotated
      // away or revoked and is being replayed. Assume theft - kill every
      // session and invalidate outstanding access tokens too.
      revokeAllSessions(user);
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();
      clearCookies(res);
      logger.warn(`Refresh token reuse detected for user ${user._id}; all sessions revoked.`);
      return res.status(401).json({
        error: 'Session reuse detected. Please login again.',
        code: 'REFRESH_REUSE_DETECTED',
      });
    }
    if (verdict.action === 'expired') {
      removeSession(user, verdict.tokenHash);
      await user.save();
      clearCookies(res);
      return res.status(401).json({ error: 'Session has expired, please login again.' });
    }

    // Rotate: old session out, new session in, fresh cookies.
    removeSession(user, verdict.tokenHash);
    const tokens = issueTokens(user);
    await user.save();
    setAuthCookies(res, tokens);
    res.json({ success: true, message: 'Session refreshed.', user: user.toSafeObject() });
  } catch (error) {
    logger.error('Refresh failed', error.message);
    res.status(500).json({ error: 'Failed to refresh session. Please login again.' });
  }
});

// POST /api/auth/logout - revoke the presented refresh session and clear
// both cookies. Idempotent: always succeeds (with the CSRF header).
router.post('/logout', async (req, res) => {
  try {
    if (!hasClientHeader(req.headers)) {
      return res.status(403).json({ error: 'CSRF check failed.' });
    }
    const presented = parseCookies(req.headers.cookie)[REFRESH_COOKIE];
    if (presented) {
      try {
        // ignoreExpiration: even an expired refresh token's session should
        // be removed from the stored list.
        const decoded = jwt.verify(presented, process.env.JWT_SECRET, {
          algorithms: ['HS256'], ignoreExpiration: true,
        });
        if (decoded && decoded.type === 'refresh' && decoded.id) {
          const user = await User.findById(decoded.id).select('+refreshSessions');
          if (user && removeSession(user, hashToken(presented))) {
            await user.save();
          }
        }
      } catch { /* unparseable cookie: just clear it below */ }
    }
    clearCookies(res);
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (error) {
    logger.error('Logout failed', error.message);
    clearCookies(res);
    res.json({ success: true, message: 'Logged out successfully.' });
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

// GET /api/auth/verify-email?token=... - single-use, 24h, hashed at rest.
router.get('/verify-email', async (req, res) => {
  try {
    const { token } = req.query;
    if (!isStr(token) || !token) {
      return res.status(400).json({ success: false, error: 'Verification token is required.' });
    }
    const user = await User.findOne({ verificationToken: hashToken(token) });
    if (!user || !checkVerificationToken(user, token)) {
      return res.status(400).json({
        success: false,
        error: 'Verification link has expired or is invalid. Please request a new one.',
      });
    }
    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpires = undefined;
    await user.save();
    res.json({ success: true, message: 'Email verified successfully! You can now publish your portfolio.' });
  } catch (error) {
    logger.error('Verify email failed', error.message);
    res.status(500).json({ success: false, error: 'Failed to verify email. Please try again.' });
  }
});

// POST /api/auth/resend-verification (rate-limited in server.js)
router.post('/resend-verification', protect, async (req, res) => {
  // Generic response either way; only actually send when verification is
  // still outstanding for this account.
  const generic = {
    success: true,
    message: 'If your email still needs verification, a new verification link has been sent.',
  };
  try {
    const user = await User.findById(req.user._id);
    if (!user || !needsVerification(user)) return res.json(generic);
    const rawToken = issueVerificationToken(user);
    await user.save();
    await sendVerificationEmail(user.email, rawToken, user.name)
      .catch((err) => logger.warn('Verification resend failed: ' + err.message));
    return res.json(generic);
  } catch (error) {
    logger.error('Resend verification failed', error.message);
    return res.json(generic);
  }
});

// GET /api/auth/username-available?username=
router.get('/username-available', protect, async (req, res) => {
  try {
    const verdict = validateUsername(req.query.username);
    if (!verdict.ok) return res.json({ available: false, reason: verdict.reason });
    if (req.user.username === verdict.username) {
      return res.json({ available: true, username: verdict.username, reason: 'This is your current username.' });
    }
    const taken = await User.findOne({ username: verdict.username }).select('_id').lean();
    if (taken) return res.json({ available: false, username: verdict.username, reason: 'Username is already taken.' });
    return res.json({ available: true, username: verdict.username });
  } catch (error) {
    logger.error('Username availability failed', error.message);
    res.status(500).json({ error: 'Failed to check username availability.' });
  }
});

// PUT /api/auth/username { username }
router.put('/username', protect, async (req, res) => {
  try {
    const verdict = validateUsername(req.body && req.body.username);
    if (!verdict.ok) return res.status(400).json({ error: verdict.reason });
    const taken = await User.findOne({
      username: verdict.username,
      _id: { $ne: req.user._id },
    }).select('_id').lean();
    if (taken) return res.status(409).json({ error: 'Username is already taken.' });
    const user = await User.findById(req.user._id);
    user.username = verdict.username;
    await user.save();
    res.json({
      success: true,
      message: 'Username updated!',
      username: user.username,
      user: user.toSafeObject(),
    });
  } catch (error) {
    logger.error('Username update failed', error.message);
    if (error.code === 11000) return res.status(409).json({ error: 'Username is already taken.' });
    if (error.name === 'ValidationError') {
      const first = Object.values(error.errors || {})[0];
      return res.status(400).json({ error: first ? first.message : 'Invalid username.' });
    }
    res.status(500).json({ error: 'Failed to update username.' });
  }
});

// PUT /api/auth/change-password - revokes every session, then issues
// fresh cookies so this browser stays logged in.
router.put('/change-password', protect, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!isStr(currentPassword) || !isStr(newPassword)) {
      return res.status(400).json({ error: 'Current and new password are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }
    const user = await User.findById(req.user._id).select('+password +refreshSessions');
    const isMatch = user.password ? await user.comparePassword(currentPassword) : false;
    if (!isMatch) return res.status(401).json({ error: 'Current password is incorrect.' });
    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // revoke other access tokens
    revokeAllSessions(user); // revoke every refresh session
    await issueSessionCookies(res, user); // fresh session for this browser
    res.json({
      success: true,
      message: 'Password changed successfully!',
      user: user.toSafeObject(),
    });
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
    // Best-effort Cloudinary cleanup for hosted images in their portfolios.
    const portfolios = await Portfolio.find({ user: req.user._id })
      .select('profile_base64 projects.image_base64').lean();
    const imageUrls = portfolios.flatMap((p) => cloudinaryUrlsInPortfolio(p));
    await PortfolioVersion.deleteMany({ owner: req.user._id });
    await Message.deleteMany({ owner: req.user._id });
    await Portfolio.deleteMany({ user: req.user._id });
    await User.findByIdAndDelete(req.user._id);
    await Promise.allSettled(imageUrls.map((url) => destroyByUrl(url)));
    clearCookies(res);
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
  appendSetCookies(res,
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
    const expected = parseCookies(req.headers.cookie).fc_oauth_state || '';
    appendSetCookies(res,
      'fc_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=0');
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
    let user = await User.findOne({ $or: [{ googleId: googleUser.id }, { email }] })
      .select('+refreshSessions');
    if (!user) {
      user = new User({
        name: googleUser.name || 'FolioCraft User',
        email,
        avatar: googleUser.picture,
        // Random unusable password: Google accounts must not be reachable
        // through the normal email/password login form.
        password: crypto.randomBytes(32).toString('hex'),
        googleId: googleUser.id,
        isVerified: true, // Google already verified this email
        verificationRequired: false,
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
      user.verificationRequired = false;
    }
    // Cookies only - no token/name/avatar in the redirect URL. The
    // frontend loads the profile from GET /api/auth/me.
    await issueSessionCookies(res, user);
    res.redirect(`${FRONTEND_URL}/index.html?google=success`);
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

// POST /api/auth/reset-password - revokes every session.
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
    user.tokenVersion = (user.tokenVersion || 0) + 1; // revoke old access tokens
    revokeAllSessions(user); // revoke every refresh session
    await user.save();
    clearCookies(res);
    res.json({ success: true, message: 'Password reset successfully! You can now login.' });
  } catch (error) {
    logger.error('Reset password failed', error.message);
    res.status(500).json({ error: 'Failed to reset password. Please try again.' });
  }
});

module.exports = router;
