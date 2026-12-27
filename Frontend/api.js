'use strict';

// -- Backend URL --
    const API_URL = 'https://folio-craft-two.vercel.app/api';

// -- Cookie auth (Phase 2) --
// Sessions live in httpOnly cookies (fc_access / fc_refresh) set by the
// backend; JS never sees a token. localStorage only caches the safe user
// object (fc_user) for instant nav/dashboard rendering.
// Migration cleanup: drop any legacy bearer token from before Phase 2.
localStorage.removeItem('fc_token');

const CLIENT_HEADERS = { 'X-FolioCraft-Client': 'web' };

const clearAuth = ()        => {
  // Remove everything tied to the previous user so the next person on
  // this browser does not see or edit their portfolio.
  ['fc_token', 'fc_user', 'portfolioData', 'currentPortfolioId',
   'selectedTemplate'].forEach((k) => localStorage.removeItem(k));
  sessionStorage.removeItem('fc_google_pending');
};
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Logged-in state is the cached user object; the cookie is the real
// credential and checkSession() reconciles the cache with the server.
const isLoggedIn = () => {
  const u = getCurrentUser();
  return !!(u && (u._id || u.id || u.email || u.name));
};

function storeUser(user) {
  if (user && typeof user === 'object') {
    localStorage.setItem('fc_user', JSON.stringify(user));
  }
  try {
    window.dispatchEvent(new CustomEvent('fc:session-updated',
      { detail: { user: user || null } }));
  } catch { /* CustomEvent unsupported - nav refresh is best-effort */ }
}

function redirectToLoginExpired() {
  if (!/index\.html$/.test(window.location.pathname) &&
      window.location.pathname !== '/') {
    window.location.href = 'index.html?login=expired';
  }
}

// Endpoints whose 401 must never trigger a refresh attempt or a redirect:
// wrong password / bad registration input is shown inline in the modal.
const NO_REFRESH_PREFIXES = ['/auth/login', '/auth/register',
  '/auth/refresh', '/auth/logout', '/auth/forgot-password',
  '/auth/reset-password', '/auth/verify-email'];

let refreshPromise = null;
function tryRefresh() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS }
    }).then((r) => r.ok).catch(() => false)
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

// -- Base Fetch Helper --
// Every request sends the session cookies (credentials:'include') plus the
// client header the backend requires for cookie-auth CSRF defence.
// On 401 it tries POST /auth/refresh once and retries the original request
// once; if refresh fails and we believed we were logged in, auth is cleared
// and the user is sent to the login modal (never on index itself, no loops).
// Thrown errors preserve the server message plus err.code / err.status
// (e.g. code 'EMAIL_NOT_VERIFIED' on publish, 'CLOUDINARY_NOT_CONFIGURED').
async function apiFetch(endpoint, options = {}) {
  const { _retried, ...fetchOptions } = options;
  const hadUser = isLoggedIn();

  let res;
  try {
    res = await fetch(`${API_URL}${endpoint}`, {
      ...fetchOptions,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...CLIENT_HEADERS,
        ...(fetchOptions.headers || {})
      }
    });
  } catch (err) {
    if (err.name === 'TypeError') {
      const netErr = new Error(
        'Cannot connect to server. Check your internet connection');
      netErr.code = 'NETWORK_ERROR';
      throw netErr;
    }
    throw err;
  }

  let data = {};
  try { data = await res.json(); } catch { /* non-JSON response */ }

  if (res.status === 401 && !_retried &&
      !NO_REFRESH_PREFIXES.some((pre) => endpoint.startsWith(pre))) {
    if (await tryRefresh()) {
      return apiFetch(endpoint, { ...options, _retried: true });
    }
    if (hadUser) {
      clearAuth();
      redirectToLoginExpired();
    }
  }
  if (!res.ok) {
    const err = new Error(data.error || data.message ||
      `Server error: ${res.status}`);
    err.code   = data.code || null;
    err.status = res.status;
    err.data   = data;
    throw err;
  }
  return data;
}

//   AUTH FUNCTIONS

// Register - backend sets session cookies; response is {success,message,user}
// with NO token. New users are unverified (verificationRequired) until they
// click the link in the verification email.
async function register(name, email, password) {
  const data = await apiFetch('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password })
  });
  if (!data.user) throw new Error('Registration failed. Please try again.');
  localStorage.removeItem('fc_token'); // migration cleanup
  storeUser(data.user);
  return data;
}

// Login - backend sets session cookies; response is {success,message,user}.
async function login(email, password) {
  const data = await apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
  if (!data.user) throw new Error('Login failed. Please try again.');
  localStorage.removeItem('fc_token'); // migration cleanup
  storeUser(data.user);

  if (data.portfolio) {
    localStorage.setItem('portfolioData', JSON.stringify(data.portfolio));
  }

  return data;
}

// Logout - revoke + clear cookies server-side (best effort), then locally.
async function logout() {
  try {
    await apiFetch('/auth/logout', { method: 'POST' });
  } catch { /* already logged out / offline: still clear locally */ }
  clearAuth();
  window.location.href = 'index.html';
}

// Reconcile the cached fc_user with the cookie session. Resolves with the
// fresh user; rejects (401, after one refresh attempt) when logged out.
async function checkSession() {
  const data = await apiFetch('/auth/me');
  const user = data.user || data;
  if (!user || typeof user !== 'object' || !(user._id || user.id || user.email)) {
    throw new Error('Not logged in');
  }
  storeUser(user);
  return user;
}

// Resend the verification email to the logged-in user.
async function resendVerification() {
  return apiFetch('/auth/resend-verification', { method: 'POST' });
}

// -- Username / slug --
async function checkUsername(username) {
  return apiFetch('/auth/username-available?username=' +
    encodeURIComponent(username));
}

async function setUsername(username) {
  const data = await apiFetch('/auth/username', {
    method: 'PUT',
    body: JSON.stringify({ username })
  });
  if (data.user) storeUser(data.user);
  else {
    const u = getCurrentUser() || {};
    u.username = data.username || username;
    storeUser(u);
  }
  return data;
}

// -- Version history --
async function getVersions(portfolioId) {
  const data = await apiFetch(
    `/portfolio/${encodeURIComponent(portfolioId)}/versions`);
  return data.versions || [];
}

async function restoreVersion(portfolioId, versionId) {
  const data = await apiFetch(
    `/portfolio/${encodeURIComponent(portfolioId)}/versions/` +
    `${encodeURIComponent(versionId)}/restore`,
    { method: 'POST' });
  return data.portfolio || data;
}

// -- Image upload --
// Resolves {success,url,publicId}. When Cloudinary is not configured the
// backend returns 501 with err.code 'CLOUDINARY_NOT_CONFIGURED' - callers
// catch that (or any failure) and fall back to storing base64.
async function uploadImage(dataUrl, kind) {
  return apiFetch('/uploads/image', {
    method: 'POST',
    body: JSON.stringify({ image: dataUrl, kind: kind || 'image' })
  });
}

// Current user
function getCurrentUser() {
  try {
    const u = localStorage.getItem('fc_user');
    const parsed = u ? JSON.parse(u) : null;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}


//   PORTFOLIO FUNCTIONS

async function loadPortfolio() {
  const data = await apiFetch('/portfolio');

  if (data.portfolio) {
    // LocalStorage mein bhi save karo templates ke liye
    localStorage.setItem('portfolioData', JSON.stringify(data.portfolio));
    localStorage.setItem('selectedTemplate', data.portfolio.selectedTemplate || 'modern-dark');
  }

  return data.portfolio;
}

async function savePortfolio(portfolioData) {

  localStorage.setItem('portfolioData', JSON.stringify(portfolioData));

  if (isLoggedIn()) {
    const data = await apiFetch('/portfolio', {
      method: 'PUT',
      body: JSON.stringify(portfolioData)
    });
    return data;
  }

  return { success: true, local: true };
}

// Publish Portfolio
async function publishPortfolio() {
  const currentId = localStorage.getItem('currentPortfolioId');
  if (!currentId) {
    throw new Error('No portfolio selected. Please generate a portfolio first.');
  }
  const data = await apiFetch(`/portfolio/${currentId}/publish`, { method: 'POST' });
  return data;
}

// Take Share link
async function getShareLink() {
  const currentId = localStorage.getItem('currentPortfolioId');
  const data = await apiFetch(currentId
    ? `/portfolio/${currentId}/share-link`
    : '/portfolio/share-link');
  return data.shareUrl;
}

async function unpublishPortfolio() {
  const currentId = localStorage.getItem('currentPortfolioId');
  if (!currentId) throw new Error('No portfolio selected.');
  return apiFetch(`/portfolio/${currentId}/unpublish`, { method: 'POST' });
}

//   ANALYTICS FUNCTIONS
async function getAnalytics() {
  const data = await apiFetch('/analytics/overview');
  return data.stats;
}
//   PUBLIC PORTFOLIO (Share link)


async function getPublicPortfolio(shareId) {
  const data = await apiFetch(`/public/p/${shareId}`);
  return data.portfolio;
}

//   MULTIPLE PORTFOLIO FUNCTIONS
async function getAllPortfolios() {
  const data = await apiFetch('/portfolio/all');
  return data.portfolios;
}

// Make new Portfolio
async function createPortfolio(name) {
  const data = await apiFetch('/portfolio/create', {
    method: 'POST',
    body: JSON.stringify({ portfolioName: name })
  });
  return data.portfolio;
}

// Load specific Portfolio
async function loadPortfolioById(id) {
  const data = await apiFetch('/portfolio/' + id);
  if (data.portfolio) {
    localStorage.setItem('portfolioData', JSON.stringify(data.portfolio));
    localStorage.setItem('currentPortfolioId', id);
  }
  return data.portfolio;
}

// Save your specific porfolio
async function savePortfolioById(id, portfolioData) {
  const data = await apiFetch('/portfolio/' + id, {
    method: 'PUT',
    body: JSON.stringify(portfolioData)
  });
  return data;
}

// Delete Portfolio
async function deletePortfolio(id) {
  const data = await apiFetch('/portfolio/' + id, {
    method: 'DELETE'
  });
  return data;
}
// Google Login
function loginWithGoogle() {
  // Mark that THIS browser started Google login. The callback handler
  // below only auto-redirects to the dashboard when this flag is present,
  // so a crafted ?google=success link cannot bounce a visitor around.
  // The session itself arrives as httpOnly cookies, never in the URL.
  sessionStorage.setItem('fc_google_pending', '1');
  window.location.href = API_URL + '/auth/google';
}

// -- Phase 3: import + AI helpers --
// All go through apiFetch, so cookie auth + X-FolioCraft-Client CSRF
// header + refresh-on-401 apply exactly like every other call.
// importGithub(username) -> {username, projects:[{title,description,
//   tech[],github,live,stars,language,updatedAt}]}
// importResume(filename, dataBase64) -> {fields:{...}, warnings[]}
//   (422 for scanned/image-only PDFs; err.status/err.code preserved)
// aiImprove({kind:'bio'|'project', text, title?, length?}) -> {text}
//   (501 with err.code 'AI_NOT_CONFIGURED' when no AI key is set)
async function importGithub(username) {
  return apiFetch('/import/github', {
    method: 'POST',
    body: JSON.stringify({ username })
  });
}

async function importResume(filename, dataBase64) {
  return apiFetch('/import/resume', {
    method: 'POST',
    body: JSON.stringify({ filename, dataBase64 })
  });
}

async function aiImprove(payload) {
  return apiFetch('/ai/improve', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

// -- Export --
window.FolioAPI = {
  // Auth
  register,
  login,
  logout,
  isLoggedIn,
  getCurrentUser,
  loginWithGoogle,
  checkSession,
  resendVerification,
  checkUsername,
  setUsername,
  getVersions,
  restoreVersion,
  uploadImage,
  clearAuth,

  // Portfolio
  loadPortfolio,
  savePortfolio,
  publishPortfolio,
  unpublishPortfolio,
  getShareLink,

  // Multiple Portfolios  
  getAllPortfolios,
  createPortfolio,
  loadPortfolioById,
  savePortfolioById,
  deletePortfolio,

  // Analytics
  getAnalytics,

  // Phase 3 import + AI
  importGithub,
  importResume,
  aiImprove,

  // Public
  getPublicPortfolio,
  apiFetch,
  API_URL,
  escHtml
};

// -- Custom Confirm Modal --
function showConfirmModal(message, options) {
  // options: 'Delete' or { confirmLabel: 'Delete', cancelLabel: 'Cancel' }
  const opts = typeof options === 'string' ? { confirmLabel: options } : (options || {});
  const confirmLabel = opts.confirmLabel || 'Confirm';
  const cancelLabel  = opts.cancelLabel  || 'Cancel';
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 99999;
      background: rgba(0,0,0,0.65);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      display: flex; align-items: center; justify-content: center;
      padding: 16px;
      animation: fcFadeIn 0.2s ease;
    `;

    overlay.innerHTML = `
      <style>
        @keyframes fcFadeIn  { from { opacity:0 } to { opacity:1 } }
        @keyframes fcSlideUp { from { opacity:0; transform:translateY(16px) scale(0.97) } to { opacity:1; transform:translateY(0) scale(1) } }
      </style>
      <div style="
        background: var(--bg-card, #fff);
        border: 1px solid var(--border-hi, rgba(0,0,0,0.1));
        border-radius: 24px;
        padding: 36px 32px;
        max-width: 380px;
        width: 100%;
        box-shadow: 0 32px 64px rgba(0,0,0,0.18), 0 8px 24px rgba(0,0,0,0.08);
        animation: fcSlideUp 0.25s cubic-bezier(0.34,1.56,0.64,1);
      ">
        <div style="
          width: 52px; height: 52px;
          background: rgba(220,38,38,0.08);
          border: 1px solid rgba(220,38,38,0.18);
          border-radius: 16px;
          display: flex; align-items: center; justify-content: center;
          margin: 0 auto 20px;
          box-shadow: 0 4px 12px rgba(220,38,38,0.1);
        ">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2" stroke-linecap="round">
            <polyline points="3,6 5,6 21,6"/>
            <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
            <path d="M10 11v6M14 11v6"/>
          </svg>
        </div>

        <p style="
          text-align: center;
          font-size: 16px;
          font-weight: 700;
          color: var(--text, #0f1623);
          margin: 0 0 8px;
          font-family: 'Bricolage Grotesque', sans-serif;
          letter-spacing: -0.02em;
        ">Are you sure?</p>

        <p style="
          text-align: center;
          font-size: 13.5px;
          color: var(--text-2, #556070);
          margin: 0 0 28px;
          line-height: 1.6;
          font-family: 'Instrument Sans', sans-serif;
        ">${escHtml(message)}</p>

        <div style="display: flex; gap: 10px;">
          <button id="cancelBtn" style="
            flex: 1; padding: 12px 16px;
            border-radius: 14px;
            border: 1px solid var(--border-hi, rgba(0,0,0,0.1));
            background: transparent;
            color: var(--text-2, #556070);
            font-size: 14px; font-weight: 500;
            cursor: pointer;
            font-family: 'Instrument Sans', sans-serif;
            transition: all 0.2s ease;
            letter-spacing: 0.01em;
          "
          onmouseover="this.style.background='var(--a-dim, rgba(91,77,232,0.08))';this.style.borderColor='var(--a, #5b4de8)';this.style.color='var(--a, #5b4de8)'"
          onmouseout="this.style.background='transparent';this.style.borderColor='var(--border-hi, rgba(0,0,0,0.1))';this.style.color='var(--text-2, #556070)'"
          >${escHtml(cancelLabel)}</button>

          <button id="confirmBtn" style="
            flex: 1; padding: 12px 16px;
            border-radius: 14px;
            border: 1px solid rgba(220,38,38,0.3);
            background: linear-gradient(135deg, #dc2626, #b91c1c);
            color: white;
            font-size: 14px; font-weight: 600;
            cursor: pointer;
            font-family: 'Instrument Sans', sans-serif;
            transition: all 0.2s ease;
            letter-spacing: 0.01em;
            box-shadow: 0 4px 14px rgba(220,38,38,0.25), inset 0 1px 0 rgba(255,255,255,0.12);
          "
          onmouseover="this.style.transform='translateY(-1px)';this.style.boxShadow='0 8px 20px rgba(220,38,38,0.35), inset 0 1px 0 rgba(255,255,255,0.12)'"
          onmouseout="this.style.transform='translateY(0)';this.style.boxShadow='0 4px 14px rgba(220,38,38,0.25), inset 0 1px 0 rgba(255,255,255,0.12)'"
          >${escHtml(confirmLabel)}</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

   function safeRemove() {
  try {
    if (document.body.contains(overlay)) {
      document.body.removeChild(overlay);
    }
  } catch(e) {}
}

    overlay.querySelector('#cancelBtn').onclick  = () => { safeRemove(); resolve(false); };
    overlay.querySelector('#confirmBtn').onclick = () => { safeRemove(); resolve(true);  };
  });
}

// -- Custom Input Modal --
function showInputModal(label, placeholder = '') {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 99999;
      background: rgba(0,0,0,0.65);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      display: flex; align-items: center; justify-content: center;
      padding: 16px;
      animation: fcFadeIn 0.2s ease;
    `;

    overlay.innerHTML = `
      <style>
        @keyframes fcFadeIn  { from { opacity:0 } to { opacity:1 } }
        @keyframes fcSlideUp { from { opacity:0; transform:translateY(16px) scale(0.97) } to { opacity:1; transform:translateY(0) scale(1) } }
      </style>
      <div style="
        background: var(--bg-card, #fff);
        border: 1px solid var(--border-hi, rgba(0,0,0,0.1));
        border-radius: 24px;
        padding: 36px 32px;
        max-width: 420px;
        width: 100%;
        box-shadow: 0 32px 64px rgba(0,0,0,0.18), 0 8px 24px rgba(0,0,0,0.08);
        animation: fcSlideUp 0.25s cubic-bezier(0.34,1.56,0.64,1);
      ">
        <p style="
          font-size: 16px;
          font-weight: 700;
          color: var(--text, #0f1623);
          margin: 0 0 16px;
          font-family: 'Bricolage Grotesque', sans-serif;
          letter-spacing: -0.02em;
        ">${escHtml(label)}</p>

        <div style="position: relative; margin-bottom: 20px;">
          <input id="modalInput" type="text" placeholder="${escHtml(placeholder)}" style="
            width: 100%;
            padding: 13px 16px;
            border-radius: 14px;
            border: 1px solid var(--border, rgba(0,0,0,0.1));
            background: var(--bg-card, #fff);
            color: var(--text, #0f1623);
            font-size: 14px;
            font-family: 'Instrument Sans', sans-serif;
            outline: none;
            box-sizing: border-box;
            transition: border-color 0.2s, box-shadow 0.2s;
            caret-color: var(--a, #5b4de8);
          "/>
        </div>

        <div style="display: flex; gap: 10px;">
          <button id="cancelBtn" style="
            flex: 1; padding: 12px 16px;
            border-radius: 14px;
            border: 1px solid var(--border-hi, rgba(0,0,0,0.1));
            background: transparent;
            color: var(--text-2, #556070);
            font-size: 14px; font-weight: 500;
            cursor: pointer;
            font-family: 'Instrument Sans', sans-serif;
            transition: all 0.2s ease;
            letter-spacing: 0.01em;
          "
          onmouseover="this.style.background='var(--a-dim, rgba(91,77,232,0.08))';this.style.borderColor='var(--a, #5b4de8)';this.style.color='var(--a, #5b4de8)'"
          onmouseout="this.style.background='transparent';this.style.borderColor='var(--border-hi, rgba(0,0,0,0.1))';this.style.color='var(--text-2, #556070)'"
          >Cancel</button>

          <button id="okBtn" style="
            flex: 1; padding: 12px 16px;
            border-radius: 14px;
            border: none;
            background: linear-gradient(135deg, #5b4de8, #0ba89a);
            color: white;
            font-size: 14px; font-weight: 600;
            cursor: pointer;
            font-family: 'Instrument Sans', sans-serif;
            transition: all 0.2s ease;
            letter-spacing: 0.01em;
            box-shadow: 0 4px 14px rgba(91,77,232,0.25), inset 0 1px 0 rgba(255,255,255,0.12);
          "
          onmouseover="this.style.transform='translateY(-1px)';this.style.boxShadow='0 8px 20px rgba(91,77,232,0.35), inset 0 1px 0 rgba(255,255,255,0.12)'"
          onmouseout="this.style.transform='translateY(0)';this.style.boxShadow='0 4px 14px rgba(91,77,232,0.25), inset 0 1px 0 rgba(255,255,255,0.12)'"
          >OK</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const input = overlay.querySelector('#modalInput');
    input.focus();

    input.addEventListener('focus', () => {
      input.style.borderColor = 'var(--a, #5b4de8)';
      input.style.boxShadow   = '0 0 0 3px var(--a-dim, rgba(91,77,232,0.12))';
    });
    input.addEventListener('blur', () => {
      input.style.borderColor = 'var(--border, rgba(0,0,0,0.1))';
      input.style.boxShadow   = 'none';
    });

    function safeRemove() {
  try {
    if (document.body.contains(overlay)) {
      document.body.removeChild(overlay);
    }
  } catch(e) {}
}

    const submit = () => {
      const val = input.value.trim();
      safeRemove();
      resolve(val || null);
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter')  submit();
      if (e.key === 'Escape') { safeRemove(); resolve(null); }
    });

    overlay.querySelector('#cancelBtn').onclick = () => { safeRemove(); resolve(null);  };
    overlay.querySelector('#okBtn').onclick      = submit;
  });
}

window.showConfirmModal = showConfirmModal;
window.showInputModal   = showInputModal;

(function handleAuthCallback() {
  const params = new URLSearchParams(window.location.search);
  const legacyToken = params.get('token');
  const google = params.get('google');

  function stripParams(names) {
    names.forEach((n) => params.delete(n));
    const qs = params.toString();
    window.history.replaceState({}, document.title,
      window.location.pathname + (qs ? '?' + qs : ''));
  }

  if (legacyToken) {
    // Legacy ?token= links (pre-cookie auth): never store the token.
    // If a cookie session exists, continue to the dashboard; otherwise
    // send the user to the login modal with the expired-session message.
    stripParams(['token', 'name', 'avatar']);
    sessionStorage.removeItem('fc_google_pending');
    checkSession()
      .then(() => { window.location.href = 'dashboard.html'; })
      .catch(() => {
        if (/index\.html$/.test(window.location.pathname) ||
            window.location.pathname === '/') {
          window.location.href = 'index.html?login=expired';
        }
        // Off-index, apiFetch already redirected when a cached user existed;
        // with no cached user there is nothing to expire, so just stay.
        else if (!isLoggedIn()) {
          window.location.href = 'index.html?login=expired';
        }
      });
    return;
  }

  if (google === 'success' && sessionStorage.getItem('fc_google_pending')) {
    // Google callback: cookies are already set, no token in the URL.
    sessionStorage.removeItem('fc_google_pending');
    stripParams(['google']);
    checkSession()
      .then(() => { window.location.href = 'dashboard.html'; })
      .catch(() => { window.location.href = 'index.html?login=expired'; });
  }
  // ?google=success without our pending flag is left for script.js, which
  // syncs the nav from the cookie session without redirecting.
})();
