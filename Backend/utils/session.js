// utils/session.js - Refresh-session + email-verification logic (pure).
// Only Node builtins, so these helpers are unit-testable with fake user
// objects and no database. Refresh tokens themselves are never stored:
// only their sha256 hash lives on the user document (refreshSessions[]),
// so a database leak does not leak usable sessions.

const crypto = require('crypto');

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_SESSIONS_PER_USER = 10;

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const newJti = () => crypto.randomBytes(16).toString('hex');
const newRawToken = () => crypto.randomBytes(32).toString('hex');

function sessionsOf(user) {
  if (!Array.isArray(user.refreshSessions)) user.refreshSessions = [];
  return user.refreshSessions;
}

// Drop expired sessions and cap the list (oldest first out) so a user who
// logs in everywhere cannot grow the document without bound.
function pruneSessions(user, now = Date.now()) {
  const kept = sessionsOf(user).filter(
    (s) => s && s.tokenHash && (!s.expiresAt || new Date(s.expiresAt).getTime() > now)
  );
  user.refreshSessions = kept.slice(-MAX_SESSIONS_PER_USER);
  return user.refreshSessions;
}

function addSession(user, { jti, tokenHash, now = Date.now() } = {}) {
  pruneSessions(user, now);
  const session = {
    jti,
    tokenHash,
    createdAt: new Date(now),
    lastUsedAt: new Date(now),
    expiresAt: new Date(now + REFRESH_TTL_MS),
  };
  sessionsOf(user).push(session);
  pruneSessions(user, now);
  return session;
}

function findSession(user, tokenHash) {
  return sessionsOf(user).find((s) => s && s.tokenHash === tokenHash) || null;
}

function removeSession(user, tokenHash) {
  const before = sessionsOf(user).length;
  user.refreshSessions = sessionsOf(user).filter((s) => !s || s.tokenHash !== tokenHash);
  return user.refreshSessions.length !== before;
}

function revokeAllSessions(user) {
  user.refreshSessions = [];
}

// Decide what a presented (already JWT-verified) refresh token means:
//  - 'ok'      : its hash is a live stored session -> rotate it.
//  - 'expired' : stored session exists but is past its expiry -> reject.
//  - 'reuse'   : JWT is valid but the hash is NOT stored. That means the
//                token was already rotated away (or revoked) and someone
//                is replaying it - treat as theft: caller must revoke
//                ALL sessions and bump tokenVersion.
function evaluateRefresh(user, presentedToken, now = Date.now()) {
  const tokenHash = hashToken(presentedToken);
  const session = findSession(user, tokenHash);
  if (!session) return { action: 'reuse', tokenHash };
  if (session.expiresAt && new Date(session.expiresAt).getTime() <= now) {
    return { action: 'expired', tokenHash, session };
  }
  return { action: 'ok', tokenHash, session };
}

// ── Email verification ──
// New email/password registrations must verify before publishing.
// Grandfather rule: accounts created before Phase 2 have
// verificationRequired undefined/false and are treated as verified, so
// existing users are never locked out of publishing.
function needsVerification(user) {
  return Boolean(user && user.verificationRequired && !user.isVerified);
}

function canPublish(user) {
  return !needsVerification(user);
}

// Stamp a fresh verification token on the user; returns the raw token to
// put in the email link (only its hash is stored).
function issueVerificationToken(user, now = Date.now()) {
  const rawToken = newRawToken();
  user.verificationToken = hashToken(rawToken);
  user.verificationTokenExpires = new Date(now + VERIFICATION_TTL_MS);
  return rawToken;
}

function checkVerificationToken(user, rawToken, now = Date.now()) {
  if (!user || typeof rawToken !== 'string' || !rawToken) return false;
  if (!user.verificationToken || !user.verificationTokenExpires) return false;
  if (new Date(user.verificationTokenExpires).getTime() <= now) return false;
  const presented = Buffer.from(hashToken(rawToken));
  const stored = Buffer.from(String(user.verificationToken));
  return presented.length === stored.length && crypto.timingSafeEqual(presented, stored);
}

module.exports = {
  REFRESH_TTL_MS,
  VERIFICATION_TTL_MS,
  MAX_SESSIONS_PER_USER,
  hashToken,
  newJti,
  newRawToken,
  pruneSessions,
  addSession,
  findSession,
  removeSession,
  revokeAllSessions,
  evaluateRefresh,
  needsVerification,
  canPublish,
  issueVerificationToken,
  checkVerificationToken,
};
