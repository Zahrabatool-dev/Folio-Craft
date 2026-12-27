// middleware/auth.js - Cookie-first authentication (Phase 2).
//
// Primary auth is the httpOnly fc_access cookie (15-minute JWT,
// type:'access'). The fc_refresh cookie (30-day JWT, type:'refresh',
// Path=/api/auth) is only read by POST /api/auth/refresh, which rotates it.
//
// Bearer fallback: `Authorization: Bearer <token>` is kept ONLY for API
// clients / backward compatibility with pre-Phase-2 tokens. The web
// frontend must use cookies and never sees a token. Bearer tokens are not
// ambient credentials, so they skip the CSRF check; cookie-authenticated
// mutations require X-FolioCraft-Client: web or an allowed Origin.

const jwt    = require('jsonwebtoken');
const User   = require('../models/User');
const logger = require('../config/logger');
const {
  ACCESS_COOKIE, REFRESH_COOKIE, accessCookie, refreshCookie,
  clearAuthCookies, parseCookies, appendSetCookies,
} = require('../utils/cookies');
const { csrfDecision } = require('../utils/csrf');
const { getAllowedOrigins } = require('../utils/origins');
const { hashToken, newJti, addSession } = require('../utils/session');

const ACCESS_TTL = '15m';
const REFRESH_TTL = '30d';

function signAccessToken(user) {
  return jwt.sign(
    { id: String(user._id), tv: user.tokenVersion || 0, type: 'access' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: ACCESS_TTL }
  );
}

function signRefreshToken(user, jti) {
  return jwt.sign(
    { id: String(user._id), tv: user.tokenVersion || 0, type: 'refresh', jti },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: REFRESH_TTL }
  );
}

// Create a new refresh session on the user document (hash only) and return
// both tokens. Caller is responsible for saving the user. The user must
// have refreshSessions loaded (select('+refreshSessions')) or existing
// sessions would be overwritten.
function issueTokens(user) {
  const jti = newJti();
  const refreshToken = signRefreshToken(user, jti);
  addSession(user, { jti, tokenHash: hashToken(refreshToken) });
  return { accessToken: signAccessToken(user), refreshToken, jti };
}

function setAuthCookies(res, { accessToken, refreshToken }) {
  appendSetCookies(res, [accessCookie(accessToken), refreshCookie(refreshToken)]);
}

function clearCookies(res) {
  appendSetCookies(res, clearAuthCookies());
}

// Issue + persist a session and set both cookies. Used by register, login,
// Google callback and change-password.
async function issueSessionCookies(res, user) {
  const tokens = issueTokens(user);
  await user.save();
  setAuthCookies(res, tokens);
  return tokens;
}

// Legacy alias kept for any old import sites; now mints a short-lived
// access token instead of the old 7-day token. New code must not return
// tokens in JSON responses - cookies only.
const generateToken = (user) => signAccessToken(
  user && user._id ? user : { _id: user, tokenVersion: 0 }
);

function verifyToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
}

const protect = async (req, res, next) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[ACCESS_COOKIE];
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.split(' ')[1]
      : null;

    if (!cookieToken && !bearerToken) {
      return res.status(401).json({ error: 'Login required, token not found.' });
    }

    // Cookie first; fall back to Bearer only if the cookie is unusable
    // (e.g. an API client that also carries a stale cookie).
    let decoded = null;
    let authVia = null;
    let cookieError = null;
    if (cookieToken) {
      try {
        const payload = verifyToken(cookieToken);
        if (payload.type !== 'access') throw new Error('wrong token type');
        decoded = payload;
        authVia = 'cookie';
      } catch (err) {
        cookieError = err;
      }
    }
    if (!decoded && bearerToken) {
      try {
        const payload = verifyToken(bearerToken);
        // Accept access tokens and legacy pre-Phase-2 tokens (no type);
        // a refresh token must never work as an access token.
        if (payload.type && payload.type !== 'access') throw new Error('wrong token type');
        decoded = payload;
        authVia = 'bearer';
      } catch (err) {
        cookieError = cookieError || err;
      }
    }
    if (!decoded) {
      if (cookieError && cookieError.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Session has expired, please login again.' });
      }
      return res.status(401).json({ error: 'Invalid token. please login again.' });
    }

    const user = await User.findById(decoded.id).select('-password');
    if (!user) return res.status(401).json({ error: 'User not found.' });
    // Tokens issued before a password change/reset/reuse-revocation carry
    // an old token version.
    if ((decoded.tv || 0) !== (user.tokenVersion || 0)) {
      return res.status(401).json({ error: 'Session has expired, please login again.' });
    }

    const csrf = csrfDecision({
      method: req.method,
      authVia,
      headers: req.headers,
      allowedOrigins: getAllowedOrigins(),
    });
    if (!csrf.ok) {
      return res.status(403).json({ error: 'CSRF check failed.' });
    }

    req.user = user;
    req.authVia = authVia;
    next();
  } catch (error) {
    logger.error('Auth middleware error', error.message);
    res.status(500).json({ error: 'Something wrong with authentication.' });
  }
};

module.exports = {
  protect,
  generateToken,
  signAccessToken,
  signRefreshToken,
  issueTokens,
  issueSessionCookies,
  setAuthCookies,
  clearCookies,
  verifyToken,
  // Re-exported helpers (also used by tests via utils/ directly).
  parseCookies,
  csrfDecision,
  ACCESS_COOKIE,
  REFRESH_COOKIE,
};
