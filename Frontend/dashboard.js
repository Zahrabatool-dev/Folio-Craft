'use strict';

const THEME_KEY = 'fc_theme';

//  Theme 
function applyTheme(t) {
  document.body.classList.remove('light', 'dark');
  document.body.classList.add(t);
  localStorage.setItem(THEME_KEY, t);
}

applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light');

document.getElementById('themeBtn')?.addEventListener('click', () => {
  applyTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
});

// Auth Check — cookie session; cached fc_user is the instant signal and
// checkSession() below reconciles it with the server (401 -> login).
if (!window.FolioAPI || !window.FolioAPI.isLoggedIn()) {
  window.location.replace('index.html?login=required');
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// User Info
let user = {};
try { user = JSON.parse(localStorage.getItem('fc_user') || '{}') || {}; } catch { user = {}; }

function renderUser(u) {
  user = u || {};
  if (!user.name) return;
  const firstName    = String(user.name).split(' ')[0];
  const avatarLetter = String(user.name).charAt(0).toUpperCase();

  document.getElementById('userName').textContent  = firstName;
  document.getElementById('userName2').textContent = firstName;

  const sidebarName = document.getElementById('sidebarUserName');
  if (sidebarName) sidebarName.textContent = firstName;

  const safeAvatar = typeof user.avatar === 'string' &&
    /^https:\/\//.test(user.avatar) ? user.avatar : '';
  const avatarHTML = safeAvatar
    ? `<img src="${esc(safeAvatar)}"
        style="width:100%;height:100%;border-radius:50%;object-fit:cover;"
        alt="avatar"/>`
    : esc(avatarLetter);

  const mainAvatar    = document.getElementById('userAvatar');
  const sidebarAvatar = document.getElementById('sidebarAvatar');

  if (mainAvatar)    mainAvatar.innerHTML    = avatarHTML;
  if (sidebarAvatar) sidebarAvatar.innerHTML = avatarHTML;
}
renderUser(user);

// ── Email verification banner ──
function renderVerifyBanner(u) {
  const banner = document.getElementById('verifyBanner');
  if (!banner) return;
  const show = !!(u && u.verificationRequired && !u.isVerified);
  banner.style.display = show ? '' : 'none';
}

document.getElementById('resendVerifyBtn')?.addEventListener('click', async function() {
  const status = document.getElementById('verifyBannerStatus');
  this.disabled = true;
  if (status) status.textContent = 'Sending…';
  try {
    const data = await window.FolioAPI.resendVerification();
    if (status) status.textContent =
      data.message || 'Verification email sent. Please check your inbox.';
  } catch (err) {
    if (status) status.textContent =
      err.message || 'Could not resend. Please try again.';
  } finally {
    this.disabled = false;
  }
});
renderVerifyBanner(user);

//  Mobile Sidebar 
const sidebar        = document.getElementById('sidebar');
const sidebarOverlay = document.getElementById('sidebarOverlay');

document.getElementById('menuBtn')?.addEventListener('click', () => {
  sidebar.classList.toggle('open');
  sidebarOverlay.classList.toggle('show');
});

sidebarOverlay?.addEventListener('click', () => {
  sidebar.classList.remove('open');
  sidebarOverlay.classList.remove('show');
});

// Logout 
document.getElementById('logoutBtn')?.addEventListener('click', () => {
  if (window.FolioAPI) window.FolioAPI.logout();
  else window.location.href = 'index.html';
});

// New Portfolio
function newPortfolio() {
  localStorage.removeItem('currentPortfolioId');
  localStorage.removeItem('portfolioData');
}

// Format Date + Time 
function formatDateTime(dateStr) {
  const d = new Date(dateStr);
  const dateFormatted = d.toLocaleDateString('en-US', {
    month: 'short',
    day:   'numeric',
    year:  'numeric'
  });
  // User's local timezone (browser default) with its short name, e.g.
  // "Dec 27, 2026, 03:22 PM PKT" — version history + updated stamps.
  const timeFormatted = d.toLocaleTimeString('en-US', {
    hour:   '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short'
  });
  return `${dateFormatted}, ${timeFormatted}`;
}

// (date + time on 2 lines)
function formatDateTimeShort(dateStr) {
  const d = new Date(dateStr);
  const dateFormatted = d.toLocaleDateString('en-US', {
    month: 'short',
    day:   'numeric'
  });
  const timeFormatted = d.toLocaleTimeString('en-US', {
    hour:   '2-digit',
    minute: '2-digit',
    hour12: true
  });
  return `${dateFormatted} · ${timeFormatted}`;
}

// API Helper — FolioAPI.apiFetch sends session cookies, refreshes once on
// 401, and throws errors preserving the server message + err.code.
function apiFetch(endpoint, options = {}) {
  return window.FolioAPI.apiFetch(endpoint, options);
}

// Load Portfolios
async function loadPortfolios() {
  try {
    const data       = await apiFetch('/portfolio/all');
    const portfolios = data.portfolios || [];

    document.getElementById('totalPortfolios').textContent = portfolios.length;
    document.getElementById('publishedCount').textContent  =
      portfolios.filter(p => p.isPublished).length;

    const countEl = document.getElementById('sectionCount');
    if (countEl) {
      countEl.textContent = `${portfolios.length} item${portfolios.length !== 1 ? 's' : ''}`;
    }

    if (portfolios.length > 0) {
      const latest = [...portfolios].sort(
        (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
      )[0];
      // Show date + time in Last Active stat
      document.getElementById('lastActive').textContent =
        formatDateTimeShort(latest.updatedAt);
    }

    const grid = document.getElementById('portfolioGrid');
    document.getElementById('loadingState')?.remove();

    if (portfolios.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
              <polyline points="14,2 14,8 20,8"/>
              <line x1="12" y1="18" x2="12" y2="12"/>
              <line x1="9" y1="15" x2="15" y2="15"/>
            </svg>
          </div>
          <h3>No portfolios yet</h3>
          <p>Build your first portfolio in under 5 minutes - no code needed.</p>
          <a href="wizard.html" class="btn-primary" onclick="newPortfolio()">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2.5" stroke-linecap="round">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Create Portfolio
          </a>
        </div>`;
      return;
    }

    grid.innerHTML = portfolios.map(p => `
      <div class="portfolio-card">
        <div class="portfolio-card-header">
          <span class="portfolio-card-name">
            ${esc(p.portfolioName || 'My Portfolio')}
          </span>
          <span class="portfolio-badge ${p.isPublished
            ? 'portfolio-badge--published'
            : 'portfolio-badge--draft'}">
            ${p.isPublished ? 'Published' : 'Draft'}
          </span>
        </div>

        <div class="portfolio-card-meta">
          ${p.fullname ? `
          <span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
              <circle cx="12" cy="7" r="4"/>
            </svg>
            ${esc(p.fullname)}
          </span>` : ''}

          ${p.title ? `
          <span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="7" width="20" height="14" rx="2"/>
              <path d="M16 7V5a2 2 0 00-4 0v2"/>
            </svg>
            ${esc(p.title)}
          </span>` : ''}

          <span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12,6 12,12 16,14"/>
            </svg>
            Updated ${formatDateTime(p.updatedAt)}
          </span>
        </div>

        <div class="portfolio-card-actions">
          <a href="wizard.html" class="btn-action btn-action--edit"
             data-select-portfolio="${esc(p._id)}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
            Edit
          </a>
          <a href="preview.html" class="btn-action btn-action--preview"
             data-select-portfolio="${esc(p._id)}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
            Preview
          </a>
          <button class="btn-action"
                  data-versions-portfolio="${esc(p._id)}"
                  data-portfolio-name="${esc(p.portfolioName || 'My Portfolio')}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="1,4 1,10 7,10"/>
              <path d="M3.51 15a9 9 0 102.13-9.36L1 10"/>
              <polyline points="12,7 12,12 15,15"/>
            </svg>
            History
          </button>
          <button class="btn-action btn-action--danger"
                  data-delete-portfolio="${esc(p._id)}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3,6 5,6 21,6"/>
              <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
              <path d="M10 11v6M14 11v6"/>
              <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/>
            </svg>
            Delete
          </button>
        </div>
      </div>
    `).join('');

  } catch (err) {
    console.error('Load error:', err);
    const ls = document.getElementById('loadingState');
    if (ls) ls.innerHTML = `
      <svg width="38" height="38" viewBox="0 0 24 24" fill="none"
           stroke="#dc2626" stroke-width="1.5" stroke-linecap="round">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="8" x2="12" y2="12"/>
        <line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
      <p style="color:#dc2626;font-size:13px;margin-top:8px;">Failed to load. Please refresh.</p>`;
  }
}

// Select Portfolio
function selectPortfolio(id) {
  localStorage.setItem('currentPortfolioId', id);
}

document.addEventListener('click', async (e) => {
  const sel = e.target.closest('[data-select-portfolio]');
  if (sel) {
    selectPortfolio(sel.dataset.selectPortfolio);
    return;
  }
  const del = e.target.closest('[data-delete-portfolio]');
  if (del) { deletePortfolio(del.dataset.deletePortfolio); return; }
  const ver = e.target.closest('[data-versions-portfolio]');
  if (ver) openVersions(ver.dataset.versionsPortfolio, ver.dataset.portfolioName);
});

// Delete Portfolio
async function deletePortfolio(id) {
  const confirmed = await showConfirmModal('Delete this portfolio? This cannot be undone.', 'Delete');
if (!confirmed) return;

  try {
    await apiFetch('/portfolio/' + encodeURIComponent(id), { method: 'DELETE' });
    loadPortfolios();
  } catch (err) {
    alert(err.message || 'Failed to delete. Please try again.');
  }
}

// Init 
loadPortfolios();

// Analytics

let chartsRendered = false;

document.getElementById('analyticsNavBtn')?.addEventListener('click', function(e) {
  e.preventDefault();

  const portfolioSection  = document.querySelector('.section:not(#analyticsSection):not(#messagesSection):not(#settingsSection)');
  const messagesSection   = document.getElementById('messagesSection');
  const settingsSection   = document.getElementById('settingsSection');
  const analyticsSection  = document.getElementById('analyticsSection');

  // Toggle
  const isShowing = analyticsSection.style.display !== 'none';

  if (isShowing) {
    analyticsSection.style.display = 'none';
    portfolioSection.style.display = '';
    if (messagesSection) messagesSection.style.display = '';
    if (settingsSection) settingsSection.style.display = '';
    this.classList.remove('active');
    document.querySelector('.nav-item.active:not(#analyticsNavBtn)')?.classList.add('active');
  } else {
    portfolioSection.style.display  = 'none';
    if (messagesSection) messagesSection.style.display = 'none';
    if (settingsSection) settingsSection.style.display = 'none';
    analyticsSection.style.display  = '';
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    this.classList.add('active');
    renderAnalyticsCharts();
  }
});

async function renderAnalyticsCharts() {
  if (chartsRendered) return;
  if (typeof Chart === 'undefined') {
    document.getElementById('anTotalViews').textContent = '—';
    return; // CDN failed; allow retry next time the tab is opened
  }
  chartsRendered = true;

  const isDark    = document.body.classList.contains('dark');
  const gridColor = isDark ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.06)';
  const textColor = isDark ? 'rgba(255,255,255,.45)' : 'rgba(0,0,0,.45)';

  // Real data fetch
  let stats = null;
  try {
    const data = await apiFetch('/analytics/overview');
    stats      = data.stats;
  } catch(e) { if (e.status === 401) return; }

  // Stats update
  document.getElementById('anTotalViews').textContent = stats?.totalViews || 0;
  document.getElementById('anVisitors').textContent   = stats?.last30Days || 0;
  document.getElementById('anLast7').textContent      = stats?.last7Days  || 0;
  document.getElementById('anLast30').textContent     = stats?.last30Days || 0;

  // Views line chart
  const dailyViews = stats?.dailyViews || [];
  const labels = dailyViews.length
    ? dailyViews.slice(-7).map(d => new Date(d.date).toLocaleDateString('en', { weekday: 'short' }))
    : ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const viewData = dailyViews.length
    ? dailyViews.slice(-7).map(d => d.views)
    : [0,0,0,0,0,0,0];

  new Chart(document.getElementById('viewsChart'), {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: viewData,
        borderColor: '#7b6ef6',
        backgroundColor: 'rgba(123,110,246,.08)',
        borderWidth: 2,
        tension: .4,
        fill: true,
        pointBackgroundColor: '#7b6ef6',
        pointRadius: 3,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: gridColor }, ticks: { color: textColor, font: { size: 11 } } },
        y: { grid: { color: gridColor }, ticks: { color: textColor, font: { size: 11 } }, beginAtZero: true }
      }
    }
  });

  // Device donut chart
  const deviceBreakdown = stats?.deviceBreakdown || {};
  const deviceLabels = Object.keys(deviceBreakdown).length ? Object.keys(deviceBreakdown) : ['Mobile','Desktop','Tablet'];
  const deviceValues = Object.keys(deviceBreakdown).length ? Object.values(deviceBreakdown) : [0,0,0];
  const deviceColors = ['#7b6ef6','#34d1bf','#f97316'];

  new Chart(document.getElementById('deviceChart'), {
    type: 'doughnut',
    data: {
      labels: deviceLabels,
      datasets: [{ data: deviceValues, backgroundColor: deviceColors, borderWidth: 0, hoverOffset: 4 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      cutout: '72%'
    }
  });

  const total = deviceValues.reduce((a,b) => a+b, 0) || 1;
  document.getElementById('deviceList').innerHTML = deviceLabels.map((d,i) => `
    <div class="an-device-row">
      <div class="an-device-dot" style="background:${deviceColors[i % deviceColors.length]}"></div>
      <span class="an-device-name">${esc(d)}</span>
      <span class="an-device-pct">${Math.round(deviceValues[i]/total*100)}%</span>
    </div>
  `).join('');

  // Portfolio bar chart
  let portfolios = [];
  try {
    const data = await apiFetch('/portfolio/all');
    portfolios = data.portfolios || [];
  } catch(e) {}

  new Chart(document.getElementById('portfolioViewsChart'), {
    type: 'bar',
    data: {
      labels: portfolios.length ? portfolios.map(p => p.portfolioName || 'Portfolio') : ['No portfolios'],
      datasets: [{
        data: portfolios.length ? portfolios.map(p => p.totalViews || 0) : [0],
        backgroundColor: 'rgba(123,110,246,.7)',
        borderRadius: 8,
        borderSkipped: false,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { color: textColor, font: { size: 12 } } },
        y: { grid: { color: gridColor }, ticks: { color: textColor, font: { size: 11 } }, beginAtZero: true }
      }
    }
  });
}
// ── Messages / Inbox ──
// GET /api/messages -> { success, messages: [...], unreadCount }
// PATCH /api/messages/:id/read, DELETE /api/messages/:id
// Uses FolioAPI.apiFetch (session cookies; refresh-on-401, then login redirect).
let inboxMessages = [];

function updateUnreadBadges(unreadCount) {
  const count = typeof unreadCount === 'number'
    ? unreadCount
    : inboxMessages.filter(m => !m.isRead).length;
  const navBadge = document.getElementById('messagesNavBadge');
  if (navBadge) {
    navBadge.textContent = count > 99 ? '99+' : String(count);
    navBadge.style.display = count > 0 ? '' : 'none';
  }
  const sectionBadge = document.getElementById('messagesUnreadBadge');
  if (sectionBadge) {
    sectionBadge.textContent = count + ' unread';
    sectionBadge.style.display = count > 0 ? '' : 'none';
  }
}

function renderMessages() {
  const list = document.getElementById('messagesList');
  if (!list) return;

  if (!inboxMessages.length) {
    list.innerHTML = `
      <div class="empty-state msg-empty">
        <div class="empty-state-icon">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
            <polyline points="22,6 12,13 2,6"/>
          </svg>
        </div>
        <h3>No messages yet</h3>
        <p>When someone contacts you through your published portfolio, their message will appear here.</p>
      </div>`;
    return;
  }

  list.innerHTML = inboxMessages.map(m => {
    const email = String(m.senderEmail || '');
    const emailHtml = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)
      ? `<a class="msg-email" href="mailto:${esc(email)}">${esc(email)}</a>`
      : `<span class="msg-email">${esc(email)}</span>`;
    const portfolioName = m.portfolio && typeof m.portfolio === 'object'
      ? (m.portfolio.portfolioName || m.portfolio.fullname || m.portfolio.title || '')
      : '';
    return `
    <article class="msg-card${m.isRead ? '' : ' msg-card--unread'}"
             data-msg-id="${esc(m._id)}" ${m.isRead ? '' : 'title="Click to mark as read"'}>
      <div class="msg-head">
        <span class="msg-sender">${m.isRead ? '' : '<span class="msg-dot" aria-label="Unread"></span>'}${esc(m.senderName || 'Anonymous')}</span>
        <span class="msg-date">${esc(m.createdAt ? formatDateTime(m.createdAt) : '')}</span>
      </div>
      <div class="msg-meta">${emailHtml}${portfolioName
        ? `<span class="msg-portfolio">via ${esc(portfolioName)}</span>` : ''}</div>
      <p class="msg-body">${esc(m.message || '')}</p>
      <div class="msg-actions">
        ${m.isRead ? '' : `<button class="btn-action" data-msg-read="${esc(m._id)}">Mark read</button>`}
        <button class="btn-action btn-action--danger" data-msg-delete="${esc(m._id)}">Delete</button>
      </div>
    </article>`;
  }).join('');
}

async function loadMessages() {
  const list = document.getElementById('messagesList');
  try {
    const data = await apiFetch('/messages');
    inboxMessages = Array.isArray(data.messages) ? data.messages : [];
    renderMessages();
    updateUnreadBadges(typeof data.unreadCount === 'number' ? data.unreadCount : undefined);
  } catch (err) {
    // 401 already handled by apiFetch (clears auth + redirects to login).
    console.error('Messages load error:', err);
    if (list) list.innerHTML = `
      <div class="empty-state msg-empty">
        <h3>Could not load messages</h3>
        <p>Please check your connection and try again.</p>
        <button class="btn-primary" id="messagesRetryBtn">Retry</button>
      </div>`;
    document.getElementById('messagesRetryBtn')
      ?.addEventListener('click', loadMessages);
  }
}

async function markMessageRead(id) {
  const msg = inboxMessages.find(m => String(m._id) === String(id));
  if (!msg || msg.isRead) return;
  msg.isRead = true; // optimistic; reverted on failure
  renderMessages();
  updateUnreadBadges();
  try {
    await apiFetch('/messages/' + encodeURIComponent(id) + '/read', { method: 'PATCH' });
  } catch (err) {
    msg.isRead = false;
    renderMessages();
    updateUnreadBadges();
  }
}

async function deleteMessage(id) {
  const confirmed = await showConfirmModal(
    'Delete this message? This cannot be undone.', 'Delete');
  if (!confirmed) return;
  try {
    await apiFetch('/messages/' + encodeURIComponent(id), { method: 'DELETE' });
    inboxMessages = inboxMessages.filter(m => String(m._id) !== String(id));
    renderMessages();
    updateUnreadBadges();
  } catch (err) {
    alert('Failed to delete message. Please try again.');
  }
}

document.getElementById('messagesList')?.addEventListener('click', (e) => {
  const del = e.target.closest('[data-msg-delete]');
  if (del) { deleteMessage(del.dataset.msgDelete); return; }
  const read = e.target.closest('[data-msg-read]');
  if (read) { markMessageRead(read.dataset.msgRead); return; }
  if (e.target.closest('a')) return; // mailto link: don't mark read
  const card = e.target.closest('[data-msg-id]');
  if (card) markMessageRead(card.dataset.msgId);
});

// Sidebar Messages: leave Analytics view first if it is open, then scroll.
document.getElementById('messagesNavBtn')?.addEventListener('click', (e) => {
  e.preventDefault();
  const analyticsSection = document.getElementById('analyticsSection');
  if (analyticsSection && analyticsSection.style.display !== 'none') {
    document.getElementById('analyticsNavBtn')?.click();
  }
  document.getElementById('messagesSection')
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

loadMessages();


// ── Username / public link settings ──
const usernameInput   = document.getElementById('usernameInput');
const saveUsernameBtn = document.getElementById('saveUsernameBtn');
const usernameStatus  = document.getElementById('usernameStatus');
let usernameCheckTimer = null;
let usernameAvailable  = false;

function publicLinkFor(username) {
  return window.location.origin + '/p/' + username;
}

function renderUsername(u) {
  const current = (u && u.username) || '';
  const wrap = document.getElementById('usernameCurrentWrap');
  const link = document.getElementById('usernameCurrentLink');
  const placeholder = document.getElementById('usernamePlaceholder');
  const example = document.getElementById('usernameExample');
  const prefix = document.getElementById('usernamePrefix');
  if (prefix) prefix.textContent = window.location.host + '/p/';
  if (example) example.textContent = window.location.host + '/p/your-name';
  if (current) {
    if (wrap) wrap.style.display = '';
    if (placeholder) placeholder.style.display = 'none';
    if (link) { link.href = publicLinkFor(current); link.textContent = publicLinkFor(current); }
    if (usernameInput && document.activeElement !== usernameInput) {
      usernameInput.value = current;
    }
  } else {
    if (wrap) wrap.style.display = 'none';
    if (placeholder) placeholder.style.display = '';
  }
}

function setUsernameStatus(msg, type) {
  if (!usernameStatus) return;
  usernameStatus.textContent = msg || '';
  usernameStatus.className = 'username-status' + (type ? ' username-status--' + type : '');
}

async function checkUsernameAvailability(value) {
  const current = (user && user.username) || '';
  if (!value) {
    usernameAvailable = false;
    if (saveUsernameBtn) saveUsernameBtn.disabled = true;
    setUsernameStatus('');
    return;
  }
  if (value === current) {
    usernameAvailable = false;
    if (saveUsernameBtn) saveUsernameBtn.disabled = true;
    setUsernameStatus('This is your current username.', '');
    return;
  }
  setUsernameStatus('Checking availability…', '');
  try {
    const data = await window.FolioAPI.checkUsername(value);
    // Ignore stale responses if the input changed while checking.
    if (!usernameInput || usernameInput.value.trim() !== value) return;
    usernameAvailable = !!data.available;
    if (saveUsernameBtn) saveUsernameBtn.disabled = !usernameAvailable;
    setUsernameStatus(
      data.available
        ? '"' + value + '" is available.'
        : (data.reason || data.message || '"' + value + '" is not available.'),
      data.available ? 'ok' : 'error');
  } catch (err) {
    if (!usernameInput || usernameInput.value.trim() !== value) return;
    usernameAvailable = false;
    if (saveUsernameBtn) saveUsernameBtn.disabled = true;
    setUsernameStatus(err.message || 'Could not check availability.', 'error');
  }
}

usernameInput?.addEventListener('input', () => {
  const value = usernameInput.value.trim();
  usernameAvailable = false;
  if (saveUsernameBtn) saveUsernameBtn.disabled = true;
  clearTimeout(usernameCheckTimer);
  usernameCheckTimer = setTimeout(() => checkUsernameAvailability(value), 450);
});

saveUsernameBtn?.addEventListener('click', async function() {
  const value = usernameInput.value.trim();
  if (!value || !usernameAvailable) return;
  this.disabled = true;
  setUsernameStatus('Saving…', '');
  try {
    const data = await window.FolioAPI.setUsername(value);
    user = window.FolioAPI.getCurrentUser() || user;
    renderUsername(user);
    usernameAvailable = false;
    setUsernameStatus(
      data.message || 'Username saved. Your public link is ready to share.', 'ok');
  } catch (err) {
    setUsernameStatus(err.message || 'Could not save username.', 'error');
    this.disabled = false;
  }
});

document.getElementById('copyUsernameLinkBtn')?.addEventListener('click', async () => {
  const current = (user && user.username) || '';
  const status = document.getElementById('usernameCopyStatus');
  if (!current) return;
  try {
    await navigator.clipboard.writeText(publicLinkFor(current));
    if (status) status.textContent = 'Copied!';
  } catch {
    if (status) status.textContent = publicLinkFor(current);
  }
  setTimeout(() => { if (status) status.textContent = ''; }, 2500);
});
renderUsername(user);

// ── Version history ──
const versionsOverlay = document.getElementById('versionsOverlay');
const versionsList    = document.getElementById('versionsList');
const versionsStatus  = document.getElementById('versionsStatus');
let versionsPortfolioId = null;

function versionSummaryText(v) {
  const sum = v && v.summary;
  if (!sum) return '';
  if (typeof sum === 'string') return sum;
  const parts = [sum.portfolioName, sum.fullname, sum.title,
    sum.selectedTemplate || sum.template].filter(Boolean);
  return parts.join(' · ');
}

function closeVersions() {
  if (versionsOverlay) versionsOverlay.style.display = 'none';
  versionsPortfolioId = null;
}

async function openVersions(portfolioId, portfolioName) {
  versionsPortfolioId = portfolioId;
  if (!versionsOverlay || !versionsList) return;
  document.getElementById('versionsSub').textContent = portfolioName || '';
  versionsStatus.textContent = '';
  versionsList.innerHTML = '<p class="versions-empty">Loading versions…</p>';
  versionsOverlay.style.display = 'flex';
  try {
    const versions = await window.FolioAPI.getVersions(portfolioId);
    if (versionsPortfolioId !== portfolioId) return; // closed / switched
    if (!versions.length) {
      versionsList.innerHTML =
        '<p class="versions-empty">No saved versions yet. Versions are ' +
        'recorded when your portfolio changes.</p>';
      return;
    }
    versionsList.innerHTML = versions.map((v) => {
      const summary = versionSummaryText(v);
      return `
      <div class="version-row">
        <div class="version-info">
          <span class="version-date">${esc(v.createdAt ? formatDateTime(v.createdAt) : '')}</span>
          <span class="version-reason">${esc(v.reason || 'Saved version')}</span>
          ${summary ? `<span class="version-summary">${esc(summary)}</span>` : ''}
        </div>
        <button class="btn-action" data-restore-version="${esc(v._id)}">Restore</button>
      </div>`;
    }).join('');
  } catch (err) {
    versionsList.innerHTML = '';
    versionsStatus.textContent =
      err.message || 'Could not load version history.';
  }
}

versionsList?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-restore-version]');
  if (!btn || !versionsPortfolioId) return;
  const confirmed = await showConfirmModal(
    'Restore this version? Your current portfolio content will be replaced ' +
    'with the selected version.', 'Restore');
  if (!confirmed) return;
  btn.disabled = true;
  versionsStatus.textContent = 'Restoring…';
  try {
    const portfolio = await window.FolioAPI.restoreVersion(
      versionsPortfolioId, btn.dataset.restoreVersion);
    if (portfolio && localStorage.getItem('currentPortfolioId') === versionsPortfolioId) {
      localStorage.setItem('portfolioData', JSON.stringify(portfolio));
    }
    versionsStatus.textContent = 'Version restored.';
    await loadPortfolios();
    setTimeout(closeVersions, 700);
  } catch (err) {
    btn.disabled = false;
    versionsStatus.textContent =
      err.message || 'Could not restore this version.';
  }
});

document.getElementById('versionsCloseBtn')?.addEventListener('click', closeVersions);
versionsOverlay?.addEventListener('click', (e) => {
  if (e.target === versionsOverlay) closeVersions();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && versionsOverlay &&
      versionsOverlay.style.display !== 'none') closeVersions();
});

// ── Session sync ──
// Cached fc_user rendered instantly above; now confirm the cookie session
// and refresh user-dependent UI (verification banner, username).
if (window.FolioAPI && window.FolioAPI.isLoggedIn()) {
  window.FolioAPI.checkSession()
    .then((freshUser) => {
      renderUser(freshUser);
      renderVerifyBanner(freshUser);
      renderUsername(freshUser);
    })
    .catch((err) => {
      // 401: apiFetch already cleared auth + redirected to login.
      if (err.status !== 401) console.warn('Session check failed:', err.message);
    });
}
