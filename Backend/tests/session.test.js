const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  hashToken, addSession, findSession, removeSession, revokeAllSessions,
  evaluateRefresh, pruneSessions, MAX_SESSIONS_PER_USER,
  needsVerification, canPublish, issueVerificationToken, checkVerificationToken,
  VERIFICATION_TTL_MS,
} = require('../utils/session');

function fakeUser() {
  return { _id: 'u1', tokenVersion: 0, refreshSessions: [] };
}

test('only the hash of a refresh token is stored', () => {
  const user = fakeUser();
  addSession(user, { jti: 'j1', tokenHash: hashToken('raw-refresh-token') });
  assert.equal(user.refreshSessions.length, 1);
  assert.equal(user.refreshSessions[0].tokenHash, hashToken('raw-refresh-token'));
  assert.notEqual(user.refreshSessions[0].tokenHash, 'raw-refresh-token');
  assert.ok(findSession(user, hashToken('raw-refresh-token')));
});

test('rotation: presented live session is ok, replay after rotation is reuse', () => {
  const user = fakeUser();
  addSession(user, { jti: 'j1', tokenHash: hashToken('token-A') });
  assert.equal(evaluateRefresh(user, 'token-A').action, 'ok');
  // Simulate the route rotating A -> B.
  removeSession(user, hashToken('token-A'));
  addSession(user, { jti: 'j2', tokenHash: hashToken('token-B') });
  assert.equal(evaluateRefresh(user, 'token-B').action, 'ok');
  // Replaying the rotated-away token A must be flagged as reuse.
  assert.equal(evaluateRefresh(user, 'token-A').action, 'reuse');
  // A never-issued (but hypothetically valid-JWT) token is also reuse.
  assert.equal(evaluateRefresh(user, 'token-never-issued').action, 'reuse');
});

test('expired stored session is reported expired, not reuse', () => {
  const user = fakeUser();
  const now = Date.now();
  addSession(user, { jti: 'j1', tokenHash: hashToken('old'), now: now - 31 * 24 * 3600 * 1000 });
  // addSession prunes expired entries on the next add; force it back in.
  user.refreshSessions = [{
    jti: 'j1', tokenHash: hashToken('old'),
    createdAt: new Date(now - 1000), expiresAt: new Date(now - 1),
  }];
  assert.equal(evaluateRefresh(user, 'old', now).action, 'expired');
});

test('revokeAllSessions + session cap + pruning', () => {
  const user = fakeUser();
  for (let i = 0; i < MAX_SESSIONS_PER_USER + 5; i += 1) {
    addSession(user, { jti: `j${i}`, tokenHash: hashToken(`t${i}`) });
  }
  assert.equal(user.refreshSessions.length, MAX_SESSIONS_PER_USER);
  assert.equal(findSession(user, hashToken('t0')), null); // oldest pruned
  pruneSessions(user, Date.now() + 31 * 24 * 3600 * 1000);
  assert.equal(user.refreshSessions.length, 0); // all expired
  addSession(user, { jti: 'jx', tokenHash: hashToken('tx') });
  revokeAllSessions(user);
  assert.deepEqual(user.refreshSessions, []);
});

test('verification gate: grandfathered and Google users can publish', () => {
  assert.equal(canPublish({}), true); // pre-Phase-2: fields undefined
  assert.equal(canPublish({ verificationRequired: false, isVerified: false }), true);
  assert.equal(canPublish({ verificationRequired: false, isVerified: true }), true); // Google
  assert.equal(canPublish({ verificationRequired: true, isVerified: true }), true);
  assert.equal(canPublish({ verificationRequired: true, isVerified: false }), false);
  assert.equal(needsVerification({ verificationRequired: true, isVerified: false }), true);
  assert.equal(needsVerification(null), false);
});

test('verification token: hashed at rest, single check, 24h expiry', () => {
  const user = fakeUser();
  const now = Date.now();
  const raw = issueVerificationToken(user, now);
  assert.notEqual(user.verificationToken, raw);
  assert.equal(user.verificationToken, hashToken(raw));
  assert.equal(new Date(user.verificationTokenExpires).getTime(), now + VERIFICATION_TTL_MS);
  assert.equal(checkVerificationToken(user, raw, now + 1000), true);
  assert.equal(checkVerificationToken(user, 'wrong-token', now + 1000), false);
  assert.equal(checkVerificationToken(user, raw, now + VERIFICATION_TTL_MS + 1), false);
  assert.equal(checkVerificationToken(user, '', now), false);
  assert.equal(checkVerificationToken({}, raw, now), false);
});
