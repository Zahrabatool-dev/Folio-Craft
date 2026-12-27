
'use strict';

/* ---- THEME ---- */
const THEME_KEY = 'fc_theme';

function applyTheme(t) {
  document.body.classList.remove('light', 'dark');
  document.body.classList.add(t);
  localStorage.setItem(THEME_KEY, t);
}

function toggleTheme() {
  applyTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
}

// restore saved preference
const saved = localStorage.getItem(THEME_KEY);
if (saved === 'light' || saved === 'dark') applyTheme(saved);

document.getElementById('themeBtn').addEventListener('click', toggleTheme);

/* ---- CTA ---- */
document.getElementById('getStartedBtn').addEventListener('click', () => {
  if (window.FolioAPI && window.FolioAPI.isLoggedIn()) {
    // Already logged in — dashboard pe bhejo
    window.location.href = 'dashboard.html';
    return;
  }

  // Guest logic
  const guestUsed = localStorage.getItem('fc_guest_used');
  if (guestUsed) {
    window.showAuthModal && window.showAuthModal();
    setTimeout(function() {
      const msgBox = document.getElementById('authMessage');
      if (msgBox) {
        msgBox.textContent   = 'Sign up to save and manage unlimited portfolios!';
        msgBox.className     = 'auth-message success show';
        msgBox.style.display = 'block';
      }
    }, 100);
  } else {
    // Guest allowance is only used up after finishing a portfolio
    // (set in wizard.js), not just by opening the wizard.
    window.location.href = 'wizard.html';
  }
});
/* ---- PARTICLES ---- */
(function () {
  const canvas = document.getElementById('particleCanvas');
  if (!canvas) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const ctx = canvas.getContext('2d');
  let pts = [];
  let W, H;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function color() {
    const isDark = document.body.classList.contains('dark');
    const pick = Math.random() > .5;
    if (isDark) return pick ? 'rgba(123,110,246,.32)' : 'rgba(52,209,191,.24)';
    return pick ? 'rgba(91,77,232,.28)' : 'rgba(11,168,154,.22)';
  }

  class Dot {
    constructor() { this.init(); }
    init() {
      this.x  = Math.random() * W;
      this.y  = Math.random() * H;
      this.r  = Math.random() * 1.6 + .3;
      this.vx = (Math.random() - .5) * .42;
      this.vy = (Math.random() - .5) * .42;
      this.c  = color();
    }
    step() {
      this.x += this.vx;
      this.y += this.vy;
      if (this.x < 0 || this.x > W) this.vx *= -1;
      if (this.y < 0 || this.y > H) this.vy *= -1;
    }
    draw() {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fillStyle = this.c;
      ctx.fill();
    }
  }

  function init() {
    pts = Array.from({ length: 88 }, () => new Dot());
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);
    pts.forEach(p => { p.step(); p.draw(); });
    requestAnimationFrame(frame);
  }

  resize();
  init();
  frame();

  window.addEventListener('resize', () => { resize(); init(); });

  // subtle parallax on shapes
  document.addEventListener('mousemove', e => {
    const rx = (e.clientX / W - .5) * 16;
    const ry = (e.clientY / H - .5) * 16;
    document.querySelectorAll('.fs, .bg-orb').forEach((el, i) => {
      const f = (i % 3 + 1) * .38;
      el.style.transform = `translate(${rx * f}px, ${ry * f}px)`;
    });
  });
})();

/* ---- AUTH MODAL ---- */
(function() {

  const overlay      = document.getElementById('authOverlay');
  const closeBtn     = document.getElementById('authClose');
  const loginTab     = document.getElementById('loginTab');
  const registerTab  = document.getElementById('registerTab');
  const loginForm    = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const msgBox       = document.getElementById('authMessage');
  const tabIndicator = document.getElementById('authTabIndicator');
  const navLoginBtn  = document.getElementById('navLoginBtn');
  const navUserInfo  = document.getElementById('navUserInfo');
  const navUserName  = document.getElementById('navUserName');
  const navLogoutBtn = document.getElementById('navLogoutBtn');

  if (!overlay) return;

  // ── Sliding tab indicator ──
  // Modal starts display:none (offsetWidth would be 0), so position the
  // indicator after the modal is shown and on every tab switch.
  function moveAuthIndicator(activeTabEl) {
    if (!tabIndicator || !activeTabEl || !activeTabEl.offsetWidth) return;
    tabIndicator.style.width     = activeTabEl.offsetWidth + 'px';
    tabIndicator.style.transform = 'translateX(' + (activeTabEl.offsetLeft - 4) + 'px)';
  }

  // ── Modal Open/Close ──
  function showModal() {
    overlay.style.display = 'flex';
    requestAnimationFrame(function() {
      moveAuthIndicator(document.querySelector('.auth-tab.active'));
    });
    setTimeout(() => document.getElementById('loginEmail')?.focus(), 50);
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.style.display !== 'none') hideModal();
  });
  function hideModal() {
    overlay.style.display = 'none';
  }

  // ── Tab Switch ──
  function switchTab(tab) {
    loginTab.classList.toggle('active', tab === 'login');
    registerTab.classList.toggle('active', tab === 'register');
    loginForm.style.display    = tab === 'login'    ? 'block' : 'none';
    registerForm.style.display = tab === 'register' ? 'block' : 'none';
    moveAuthIndicator(tab === 'login' ? loginTab : registerTab);
    clearMessage();
  }

  // ── Messages ──
  function showMessage(msg, type = 'error') {
    msgBox.textContent   = msg;
    msgBox.className     = 'auth-message ' + type + ' show';
    msgBox.style.display = 'block';
    if (type === 'error') {
      // restart the shake animation even on repeated errors
      void msgBox.offsetWidth;
      msgBox.classList.add('shake');
      setTimeout(() => msgBox.classList.remove('shake'), 400);
    }
  }

  // ── Submit button loading spinner ──
  function setBtnLoading(btn, loading) {
    if (!btn) return;
    btn.disabled = loading;
    const loader = btn.querySelector('.auth-btn-loader');
    if (loader) loader.style.display = loading ? 'inline-block' : 'none';
  }
  function clearMessage() {
    msgBox.style.display = 'none';
  }

  // ── Nav Update ──
  function updateNav() {
    const user = window.FolioAPI && window.FolioAPI.getCurrentUser();
    if (user && window.FolioAPI.isLoggedIn()) {
      navLoginBtn.style.display = 'none';
      navUserInfo.style.display = 'flex';
      navUserName.textContent   = String(user.name || 'User').split(' ')[0];
    } else {
      navLoginBtn.style.display = '';
      navUserInfo.style.display = 'none';
    }
  }

  // Google Login Button
document.querySelectorAll('.google-login-btn').forEach((btn) => {
  btn.addEventListener('click', function() {
    if (window.FolioAPI) window.FolioAPI.loginWithGoogle();
  });
});

  // ── Button Events ──
  navLoginBtn.addEventListener('click', showModal);
  closeBtn.addEventListener('click', hideModal);
  overlay.addEventListener('click', function(e) {
    if (e.target === overlay) hideModal();
  });
  loginTab.addEventListener('click',    function() { switchTab('login'); });
  registerTab.addEventListener('click', function() { switchTab('register'); });
  navLogoutBtn.addEventListener('click', async function() {
    await window.FolioAPI.logout(); // revokes cookies, then redirects home
    updateNav();
  });

  // ── Login Submit ──
  loginForm.addEventListener('submit', async function(e) {
    e.preventDefault();
    const btn   = document.getElementById('loginSubmit');
    const email = document.getElementById('loginEmail').value.trim();
    const pass  = document.getElementById('loginPassword').value;
    setBtnLoading(btn, true);
    clearMessage();
    try {
      const loginData = await window.FolioAPI.login(email, pass);
      const lu = loginData.user || {};
      showMessage(lu.verificationRequired && !lu.isVerified
        ? 'Logged in! Please verify your email to publish — check your inbox for the verification link.'
        : 'Logged in!', 'success');
      updateNav();
      setTimeout(function() {
        hideModal();
        window.location.href = 'dashboard.html';
      }, 1000);
    } catch(err) {
      showMessage(err.message);
      setBtnLoading(btn, false);
    }
  });

  // ── Register Submit ──
  registerForm.addEventListener('submit', async function(e) {
    e.preventDefault();
    const btn   = document.getElementById('registerSubmit');
    const name  = document.getElementById('regName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const pass  = document.getElementById('regPassword').value;
    setBtnLoading(btn, true);
    clearMessage();
    try {
      const regData = await window.FolioAPI.register(name, email, pass);
      showMessage(regData.message ||
        'Account created! We sent a verification email — please click the link in it to verify your account before publishing.',
        'success');
      updateNav();
      setTimeout(function() {
        hideModal();
        window.location.href = 'dashboard.html';
      }, 2200);
    } catch(err) {
      showMessage(err.message);
      setBtnLoading(btn, false);
    }
  });

  // ── Init ──
  updateNav();
  window.showAuthModal = showModal;
  document.addEventListener('fc:session-updated', updateNav);
  window.addEventListener('fc:session-updated', updateNav);

  const params = new URLSearchParams(window.location.search);
  const loginParam = params.get('login');
  const errorParam = params.get('error');
  const googleParam = params.get('google');

  // Cookie session is the source of truth: if we have a cached user (or just
  // came back from Google), reconcile with the server and refresh the nav.
  // The pending-Google redirect to the dashboard is handled in api.js.
  if (window.FolioAPI &&
      (window.FolioAPI.isLoggedIn() || googleParam === 'success')) {
    window.FolioAPI.checkSession()
      .then(function() {
        updateNav();
        if (googleParam === 'success') {
          window.history.replaceState({}, document.title,
            window.location.pathname);
        }
      })
      .catch(function() {
        updateNav(); // apiFetch already cleared a dead cached session
        if (googleParam === 'success') {
          showModal();
          showMessage('Google login could not be completed. Please try again or use email login.', 'error');
          window.history.replaceState({}, document.title,
            window.location.pathname);
        }
      });
  }
  if (loginParam === 'required' || loginParam === 'expired' || errorParam) {
    showModal();
    showMessage(
      loginParam === 'expired'
        ? 'Your session has expired. Please login again.'
        : errorParam
          ? 'Google login could not be completed. Please try again or use email login.'
          : 'Please login to continue.',
      'error');
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // ── Show/Hide Password ──
const eyeOpen = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
  <circle cx="12" cy="12" r="3"/>
</svg>`;

const eyeClosed = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
  <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94"/>
  <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/>
  <line x1="1" y1="1" x2="23" y2="23"/>
</svg>`;

function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isHidden = input.type === 'password';
  input.type    = isHidden ? 'text' : 'password';
  btn.innerHTML = isHidden ? eyeClosed : eyeOpen;
}

document.getElementById('loginEyeBtn')?.addEventListener('click', function() {
  togglePassword('loginPassword', this);
});

document.getElementById('regEyeBtn')?.addEventListener('click', function() {
  togglePassword('regPassword', this);
});

// ── Password Strength (Register) ──
document.getElementById('regPassword')?.addEventListener('input', function() {
  const val  = this.value;
  const wrap = document.getElementById('regStrengthWrap');
  const fill = document.getElementById('regStrengthFill');
  const text = document.getElementById('regStrengthText');

  if (!val) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'flex';

  let score = 0;
  if (val.length >= 8)           score++;
  if (val.length >= 10)          score++;
  if (/[A-Z]/.test(val))         score++;
  if (/[0-9]/.test(val))         score++;
  if (/[^A-Za-z0-9]/.test(val))  score++;

  const levels = [
    { label: 'Very Weak',  color: '#ef4444', width: '20%'  },
    { label: 'Weak',       color: '#f97316', width: '40%'  },
    { label: 'Fair',       color: '#eab308', width: '60%'  },
    { label: 'Good',       color: '#22c55e', width: '80%'  },
    { label: 'Strong',     color: '#16a34a', width: '100%' },
  ];

  const level           = levels[Math.min(score, 4)];
  fill.style.width      = level.width;
  fill.style.background = level.color;
  text.textContent      = level.label;
  text.style.color      = level.color;
});

// ── Forgot Password ──
document.getElementById('forgotBtn')?.addEventListener('click', function() {
  const email = document.getElementById('loginEmail').value.trim();

  if (!email) {
    showMessage('Please enter your email first.', 'error');
    return;
  }

  const btn = this;
  btn.textContent = 'Sending...';
  btn.disabled    = true;

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    showMessage('Please enter a valid email address.', 'error');
    btn.textContent = 'Forgot password?';
    btn.disabled    = false;
    return;
  }
  const apiBase = (window.FolioAPI && window.FolioAPI.API_URL) ||
    'https://folio-craft-two.vercel.app/api';
  fetch(apiBase + '/auth/forgot-password', {
    method:  'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json',
               'X-FolioCraft-Client': 'web' },
    body:    JSON.stringify({ email })
  })
  .then(async (r) => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Failed to send email.');
    return data;
  })
  .then(data => {
    showMessage(data.message || 'If this email is registered, a reset link has been sent.', 'success');
    btn.textContent = 'Forgot password?';
    btn.disabled    = false;
  })
  .catch(() => {
    showMessage('Failed to send email. Please try again.', 'error');
    btn.textContent = 'Forgot password?';
    btn.disabled    = false;
  });
});

})();

/* ---- FAQ ACCORDION ---- */
document.querySelectorAll('.faq-question').forEach(function(btn) {
  btn.addEventListener('click', function() {
    const item   = this.closest('.faq-item');
    const isOpen = item.classList.contains('open');
    document.querySelectorAll('.faq-item').forEach(function(i) {
      i.classList.remove('open');
      i.querySelector('.faq-question')?.setAttribute('aria-expanded', 'false');
    });
    if (!isOpen) {
      item.classList.add('open');
      this.setAttribute('aria-expanded', 'true');
    }
  });
});

/* ---- FOOTER ---- */
document.getElementById('footerYear').textContent = new Date().getFullYear();
document.getElementById('footerLoginBtn')?.addEventListener('click', function(e) {
  e.preventDefault();
  window.showAuthModal && window.showAuthModal();
});
document.getElementById('footerResetBtn')?.addEventListener('click', function(e) {
  e.preventDefault();
  window.showAuthModal && window.showAuthModal();
  const msgBox = document.getElementById('authMessage');
  if (msgBox) {
    msgBox.textContent = 'Enter your email above, then click "Forgot password?" to get a reset link.';
    msgBox.className = 'auth-message success show';
    msgBox.style.display = 'block';
  }
});

document.getElementById('footerDashboardBtn')?.addEventListener('click', function(e) {
  e.preventDefault();
  if (window.FolioAPI && window.FolioAPI.isLoggedIn()) {
    window.location.href = 'dashboard.html';
  } else {
    window.showAuthModal && window.showAuthModal();
  }
});

/* ---- SCROLL ANIMATIONS ---- */
(function() {
  // Hero is above the fold: reveal on the next frame instead of waiting
  // for the observer, so heading/body are never sitting faint on load.
  requestAnimationFrame(() => {
    document.querySelectorAll(
      '.hero-kicker, .hero-heading, .hero-body, .hero-actions, .stat-row'
    ).forEach(el => el.classList.add('visible'));
  });

  const revealEls = document.querySelectorAll(
    '.feat-card, .hiw-card, .faq-item, .why-label, .why-title, .why-sub, .footer-brand, .footer-links-group'
  );
  if (!('IntersectionObserver' in window)) {
    revealEls.forEach(el => el.classList.add('visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0 });

  revealEls.forEach(el => observer.observe(el));
})();