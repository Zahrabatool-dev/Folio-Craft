const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  accessCookie, refreshCookie, clearAuthCookies, parseCookies, cookieSecure,
} = require('../utils/cookies');
const { csrfDecision, hasClientHeader } = require('../utils/csrf');
const { getAllowedOrigins } = require('../utils/origins');

test('access cookie attributes match the contract', () => {
  const c = accessCookie('tok123', {});
  assert.match(c, /^fc_access=tok123; HttpOnly; SameSite=None; Path=\/; Secure; Max-Age=900$/);
});

test('refresh cookie is scoped to /api/auth with 30d max-age', () => {
  const c = refreshCookie('tok456', {});
  assert.match(c, /^fc_refresh=tok456; HttpOnly; SameSite=None; Path=\/api\/auth; Secure; Max-Age=2592000$/);
});

test('COOKIE_SECURE=false drops Secure (local HTTP tests only)', () => {
  assert.equal(cookieSecure({}), true);
  assert.equal(cookieSecure({ COOKIE_SECURE: 'false' }), false);
  assert.equal(cookieSecure({ COOKIE_SECURE: 'FALSE' }), false);
  assert.equal(cookieSecure({ COOKIE_SECURE: 'true' }), true);
  assert.doesNotMatch(accessCookie('t', { COOKIE_SECURE: 'false' }), /Secure/);
});

test('clear cookies mirror paths with Max-Age=0', () => {
  const [access, refresh] = clearAuthCookies({});
  assert.match(access, /^fc_access=;.*Path=\/;.*Max-Age=0$/);
  assert.match(refresh, /^fc_refresh=;.*Path=\/api\/auth;.*Max-Age=0$/);
});

test('parseCookies handles real-world headers', () => {
  assert.deepEqual(parseCookies('fc_access=abc; fc_refresh=def; theme=dark'),
    { fc_access: 'abc', fc_refresh: 'def', theme: 'dark' });
  assert.deepEqual(parseCookies(''), {});
  assert.deepEqual(parseCookies(undefined), {});
  assert.deepEqual(parseCookies('noequals; =orphan; a=1; a=2'), { a: '1' });
  assert.deepEqual(parseCookies('fc_access=a%20b'), { fc_access: 'a b' });
  assert.deepEqual(parseCookies('fc_access=xyz=='), { fc_access: 'xyz==' });
});

const ORIGINS = getAllowedOrigins({ FRONTEND_URL: 'https://folio-craft-6frg.vercel.app/' });

test('allowed origins include frontend + localhost, no wildcards', () => {
  assert.ok(ORIGINS.includes('https://folio-craft-6frg.vercel.app'));
  assert.ok(ORIGINS.includes('http://localhost:5500'));
  assert.ok(ORIGINS.every((o) => !o.includes('*')));
});

test('CSRF: safe methods and Bearer auth never need the header', () => {
  assert.equal(csrfDecision({ method: 'GET', authVia: 'cookie', headers: {}, allowedOrigins: ORIGINS }).ok, true);
  assert.equal(csrfDecision({ method: 'HEAD', authVia: 'cookie', headers: {}, allowedOrigins: ORIGINS }).ok, true);
  assert.equal(csrfDecision({ method: 'POST', authVia: 'bearer', headers: {}, allowedOrigins: ORIGINS }).ok, true);
});

test('CSRF: cookie mutation needs client header or allowed Origin', () => {
  const base = { method: 'POST', authVia: 'cookie', allowedOrigins: ORIGINS };
  assert.equal(csrfDecision({ ...base, headers: {} }).ok, false);
  assert.equal(csrfDecision({ ...base, headers: { 'x-foliocraft-client': 'web' } }).ok, true);
  assert.equal(csrfDecision({ ...base, headers: { 'x-foliocraft-client': 'evil' } }).ok, false);
  assert.equal(csrfDecision({ ...base, headers: { origin: 'https://folio-craft-6frg.vercel.app' } }).ok, true);
  assert.equal(csrfDecision({ ...base, headers: { origin: 'https://evil.example.com' } }).ok, false);
  assert.equal(csrfDecision({ ...base, method: 'DELETE', headers: {} }).ok, false);
  assert.equal(csrfDecision({ ...base, method: 'PUT', headers: {} }).reason, 'CSRF check failed.');
});

test('hasClientHeader is exact', () => {
  assert.equal(hasClientHeader({ 'x-foliocraft-client': 'web' }), true);
  assert.equal(hasClientHeader({ 'x-foliocraft-client': 'Web' }), false);
  assert.equal(hasClientHeader({}), false);
});
