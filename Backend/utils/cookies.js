// utils/cookies.js - Auth cookie names/attributes (pure, no dependencies).
//
// Phase 2 cookie auth: the frontend (folio-craft-6frg.vercel.app) and the
// backend (folio-craft-two.vercel.app) are cross-origin AND cross-site, so
// auth cookies must be SameSite=None + Secure or browsers will not send
// them on fetch() calls. Secure cookies are also accepted on
// http://localhost by browsers, so Secure stays on for local dev too;
// COOKIE_SECURE=false is an explicit override for local HTTP tests only
// (never set it in production - SameSite=None without Secure is rejected
// by browsers anyway).

const ACCESS_COOKIE = 'fc_access';
const REFRESH_COOKIE = 'fc_refresh';
const ACCESS_MAX_AGE_SECONDS = 15 * 60; // 900 - matches the 15m access JWT
const REFRESH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30d - matches refresh JWT
const REFRESH_COOKIE_PATH = '/api/auth'; // refresh cookie only sent to auth routes

function cookieSecure(env = process.env) {
  return String(env.COOKIE_SECURE || '').toLowerCase() !== 'false';
}

function buildCookie(name, value, { path = '/', maxAgeSeconds, env = process.env } = {}) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'SameSite=None',
    `Path=${path}`,
  ];
  if (cookieSecure(env)) parts.push('Secure');
  if (typeof maxAgeSeconds === 'number') parts.push(`Max-Age=${maxAgeSeconds}`);
  return parts.join('; ');
}

function accessCookie(token, env = process.env) {
  return buildCookie(ACCESS_COOKIE, token, { path: '/', maxAgeSeconds: ACCESS_MAX_AGE_SECONDS, env });
}

function refreshCookie(token, env = process.env) {
  return buildCookie(REFRESH_COOKIE, token, { path: REFRESH_COOKIE_PATH, maxAgeSeconds: REFRESH_MAX_AGE_SECONDS, env });
}

// Clearing must use the same Path (and SameSite/Secure) as setting,
// otherwise the browser keeps the original cookie.
function clearAccessCookie(env = process.env) {
  return buildCookie(ACCESS_COOKIE, '', { path: '/', maxAgeSeconds: 0, env });
}

function clearRefreshCookie(env = process.env) {
  return buildCookie(REFRESH_COOKIE, '', { path: REFRESH_COOKIE_PATH, maxAgeSeconds: 0, env });
}

function clearAuthCookies(env = process.env) {
  return [clearAccessCookie(env), clearRefreshCookie(env)];
}

// Minimal Cookie-header parser (no cookie-parser dependency).
function parseCookies(header) {
  const out = {};
  if (typeof header !== 'string' || !header) return out;
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx <= 0) return;
    const name = part.slice(0, idx).trim();
    if (!name || out[name] !== undefined) return; // first value wins
    let value = part.slice(idx + 1).trim();
    try { value = decodeURIComponent(value); } catch { /* keep raw value */ }
    out[name] = value;
  });
  return out;
}

// Append Set-Cookie values without clobbering ones already set on the
// response (e.g. the Google OAuth state cookie).
function appendSetCookies(res, cookies) {
  const list = (Array.isArray(cookies) ? cookies : [cookies]).filter(Boolean);
  if (!list.length) return;
  const existing = res.getHeader ? res.getHeader('Set-Cookie') : undefined;
  const merged = existing
    ? [...(Array.isArray(existing) ? existing : [existing]), ...list]
    : list;
  res.setHeader('Set-Cookie', merged);
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  ACCESS_MAX_AGE_SECONDS,
  REFRESH_MAX_AGE_SECONDS,
  REFRESH_COOKIE_PATH,
  cookieSecure,
  buildCookie,
  accessCookie,
  refreshCookie,
  clearAccessCookie,
  clearRefreshCookie,
  clearAuthCookies,
  parseCookies,
  appendSetCookies,
};
