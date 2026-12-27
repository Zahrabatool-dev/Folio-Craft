const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateUsername, RESERVED_USERNAMES } = require('../utils/slug');

test('valid usernames pass and are lowercased', () => {
  assert.deepEqual(validateUsername('zahra'), { ok: true, username: 'zahra' });
  assert.deepEqual(validateUsername('  Zahra-Batool1 '), { ok: true, username: 'zahra-batool1' });
  assert.equal(validateUsername('a1b').ok, true);
  assert.equal(validateUsername('a'.repeat(30)).ok, true);
});

test('length limits enforced (3-30)', () => {
  assert.equal(validateUsername('ab').ok, false);
  assert.equal(validateUsername('a'.repeat(31)).ok, false);
  assert.equal(validateUsername('').ok, false);
  assert.equal(validateUsername(undefined).ok, false);
  assert.equal(validateUsername(123).ok, false);
});

test('charset and hyphen rules enforced', () => {
  assert.equal(validateUsername('-zahra').ok, false);
  assert.equal(validateUsername('zahra-').ok, false);
  assert.equal(validateUsername('zahra--b').ok, false);
  assert.equal(validateUsername('zahra_b').ok, false);
  assert.equal(validateUsername('zahra.b').ok, false);
  assert.equal(validateUsername('zahra b').ok, false);
  assert.equal(validateUsername('zahra!').ok, false);
});

test('reserved words rejected (case-insensitive)', () => {
  for (const word of ['admin', 'api', 'login', 'register', 'dashboard',
    'templates', 'wizard', 'preview', 'public', 'auth', 'support',
    'foliocraft', 'www', 'root', 'null', 'undefined']) {
    assert.equal(validateUsername(word).ok, false, word);
    assert.equal(RESERVED_USERNAMES.has(word), true, word);
  }
  assert.equal(validateUsername('ADMIN').ok, false);
  // Single-char reserved 'p' is also caught by the length rule.
  assert.equal(validateUsername('p').ok, false);
});
