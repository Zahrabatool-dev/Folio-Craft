// utils/csrf.js - CSRF decision for cookie-authenticated requests (pure).
//
// Auth cookies are SameSite=None (cross-site frontend), so the browser
// will attach them to cross-site requests too. Defence in depth:
//  - CORS already restricts which origins can READ responses.
//  - For mutations authenticated via cookie we additionally require either
//    the custom X-FolioCraft-Client header (a cross-site form/simple
//    request cannot set custom headers, and setting one triggers a CORS
//    preflight that only allowed origins pass) or an Origin header that
//    is exactly on the allowed list.
// Bearer-token requests are not ambient credentials, so they need no CSRF
// check. Safe methods (GET/HEAD/OPTIONS) never need one.

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CLIENT_HEADER = 'x-foliocraft-client';
const CLIENT_HEADER_VALUE = 'web';

function hasClientHeader(headers = {}) {
  return headers[CLIENT_HEADER] === CLIENT_HEADER_VALUE;
}

// { method, authVia: 'cookie'|'bearer'|null, headers, allowedOrigins }
// -> { ok: boolean, reason?: string }
function csrfDecision({ method, authVia, headers = {}, allowedOrigins = [] } = {}) {
  if (SAFE_METHODS.has(String(method || 'GET').toUpperCase())) return { ok: true };
  if (authVia !== 'cookie') return { ok: true };
  if (hasClientHeader(headers)) return { ok: true };
  const origin = headers.origin;
  if (origin && allowedOrigins.includes(origin)) return { ok: true };
  return { ok: false, reason: 'CSRF check failed.' };
}

module.exports = { SAFE_METHODS, CLIENT_HEADER, CLIENT_HEADER_VALUE, hasClientHeader, csrfDecision };
