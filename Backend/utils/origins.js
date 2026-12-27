// utils/origins.js - Exact allowed frontend origins (pure).
// Shared by CORS (server.js) and the CSRF Origin check (middleware/auth.js)
// so the two lists can never drift apart. No wildcard *.vercel.app rule:
// that would let ANY Vercel deployment make credentialed calls to this API.

function getAllowedOrigins(env = process.env) {
  return [
    env.FRONTEND_URL ? String(env.FRONTEND_URL).replace(/\/$/, '') : null,
    'https://folio-craft-6frg.vercel.app',
    'http://localhost:3000',
    'http://localhost:5500',
    'http://127.0.0.1:5500',
  ].filter(Boolean);
}

module.exports = { getAllowedOrigins };
