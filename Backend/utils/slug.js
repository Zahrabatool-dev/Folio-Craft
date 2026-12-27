// utils/slug.js - Username slug validation (pure, no dependencies).
// Usernames power the pretty share URL /p/<username>, so they must never
// collide with app routes or look like a shareId route segment.

const RESERVED_USERNAMES = new Set([
  'admin', 'api', 'login', 'register', 'dashboard', 'templates', 'wizard',
  'preview', 'p', 'public', 'auth', 'support', 'foliocraft', 'www', 'root',
  'null', 'undefined', 'logout', 'signup', 'signin', 'settings', 'profile',
  'account', 'me', 'user', 'users', 'portfolio', 'portfolios', 'messages',
  'analytics', 'health', 'google', 'verify-email', 'reset-password',
  'forgot-password', 'index', 'home', 'about', 'contact', 'help', 'terms',
  'privacy', 'static', 'assets', 'uploads', 'share', 'share-link',
]);

const USERNAME_RE = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/;

// Returns { ok:true, username } or { ok:false, reason }.
// Input is lowercased/trimmed first, so "Zahra-B" becomes "zahra-b".
function validateUsername(input) {
  if (typeof input !== 'string' || !input.trim()) {
    return { ok: false, reason: 'Username is required.' };
  }
  const username = input.trim().toLowerCase();
  if (username.length < 3 || username.length > 30) {
    return { ok: false, reason: 'Username must be 3-30 characters.' };
  }
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      reason: 'Username can only contain lowercase letters, numbers and hyphens, and must start and end with a letter or number.',
    };
  }
  if (username.includes('--')) {
    return { ok: false, reason: 'Username cannot contain consecutive hyphens.' };
  }
  if (RESERVED_USERNAMES.has(username)) {
    return { ok: false, reason: 'That username is reserved.' };
  }
  return { ok: true, username };
}

module.exports = { RESERVED_USERNAMES, USERNAME_RE, validateUsername };
