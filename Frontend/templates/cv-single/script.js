/* FolioCraft audit fix: sanitize stored portfolio data before render.
   Blocks javascript: URLs, attribute breakout via image fields, and
   crashes from malformed data. */
(function () {
  function safeUrl(v) {
    if (typeof v !== 'string' || !v.trim()) return '';
    var t = v.trim();
    try {
      var u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t);
      return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '';
    } catch (e) { return ''; }
  }
  function safeImg(v) {
    if (typeof v !== 'string') return '';
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(v)) return v;
    // Phase 2: Cloudinary-hosted images (exact host only, https only).
    try {
      var u = new URL(v);
      return (u.protocol === 'https:' && u.hostname === 'res.cloudinary.com') ? u.href : '';
    } catch (e) { return ''; }
  }
  function str(v) { return typeof v === 'string' ? v : (v == null ? '' : String(v)); }
  function arr(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : []; }
  window.__fcSanitize = function (d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) d = {};
    ['fullname','fullName','name','title','profession','role','bio','description',
     'skills_summary','location','email','phone'].forEach(function (k) {
      if (d[k] != null) d[k] = str(d[k]);
    });
    d.linkedin = safeUrl(d.linkedin);
    d.github_social = safeUrl(d.github_social);
    d.instagram = safeUrl(d.instagram);
    d.profile_base64 = safeImg(d.profile_base64);
    d.skills = arr(d.skills).map(function (s) {
      return { name: str(s.name), category: str(s.category || 'Other'),
               level: Math.min(100, Math.max(0, Number(s.level) || 0)) };
    }).filter(function (s) { return s.name; });
    d.projects = arr(d.projects).map(function (p) {
      return { title: str(p.title), description: str(p.description),
        tech: Array.isArray(p.tech) ? p.tech.map(str) : [],
        github: safeUrl(p.github), live: safeUrl(p.live),
        image_base64: safeImg(p.image_base64) };
    }).filter(function (p) { return p.title; });
    d.experience = arr(d.experience).map(function (e) {
      return { jobTitle: str(e.jobTitle), company: str(e.company),
               description: str(e.description) };
    });
    d.education = arr(d.education).map(function (e) {
      return { degree: str(e.degree), institute: str(e.institute), field: str(e.field) };
    });
    return d;
  };
  try {
    var raw = localStorage.getItem('portfolioData');
    if (raw) {
      var parsed = JSON.parse(raw);
      localStorage.setItem('portfolioData', JSON.stringify(window.__fcSanitize(parsed)));
    }
  } catch (e) { /* leave data as-is; template guards handle it */ }
})();

(function () {
  'use strict';

  /* 1. Load data */
  let D = {};
  try { D = JSON.parse(localStorage.getItem('portfolioData') || '{}'); } catch (_) {}

  /*  2. Helpers */
  const el  = id => document.getElementById(id);
  const set = (id, val) => { const e = el(id); if (e && val) e.textContent = val; };
  const setHref = (id, href) => {
    const e = el(id);
    if (!e) return;
    if (href) { e.href = href; e.style.display = ''; }
    else e.style.display = 'none';
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])
  );

  /* 3. Page title  */
  document.title = (D.fullname || 'Portfolio') + ' | CV';

  /* 4. Nav + Sidebar identity */
  set('tnName',  D.fullname);
  set('sbName',  D.fullname);
  set('sbTitle', D.title);

  /* 5. Sidebar contact */
  set('sbEmail',    D.email);
  set('sbPhone',    D.phone);
  set('sbLocation', D.location);

  /* 6. Avatar */
  const sbImg = el('sbAvatar');
  const sbPh  = el('sbAvatarPh');
  if (D.profile_base64 && sbImg) {
    sbImg.src = D.profile_base64;
    sbImg.style.display = 'block';
    if (sbPh) sbPh.style.display = 'none';
  }

  /*  7. Social links */
  setHref('sbLinkedin',  D.linkedin);
  setHref('sbGithub',    D.github_social);
  setHref('sbInstagram', D.instagram);
  setHref('ccvLi', D.linkedin);
  setHref('ccvGh', D.github_social);
  setHref('ccvIg', D.instagram);

  /*  8. About section  */
  set('cvAboutDesc',    D.description);
  set('cvAboutSummary', D.skills_summary);

  /* 9. Quick stats */
  const pC = (D.projects  || []).length;
  const sC = (D.skills    || []).length;
  const eC = (D.experience|| []).length;
  const dC = (D.education || []).length;

  set('qsProj',  pC + '+');
  set('qsSkill', sC + '+');
  set('qsExp',   eC + '+');
  set('qsEdu',   dC + '+');

  /* 10. Contact section */
  set('ccvEmail',    D.email);
  set('ccvPhone',    D.phone);
  set('ccvLocation', D.location);

  /* 11. Footer */
  set('footerName', D.fullname);

  /*  12. Sidebar skill pills (top 8) */
  const pillsWrap = el('sbSkillPills');
  if (pillsWrap && !D.skills?.length) pillsWrap.innerHTML = '<p class="fc-empty-state">No skills yet.</p>';
  if (pillsWrap && D.skills?.length) {
    pillsWrap.innerHTML = D.skills
      .slice(0, 8)
      .map(s => `<span class="sb-pill">${esc(s.name)}</span>`)
      .join('');
  }

  /*  13. Sidebar Education */
  const sbEdu = el('sbEduList');
  if (sbEdu && !D.education?.length) sbEdu.innerHTML = '<p class="fc-empty-state">No education yet.</p>';
  if (sbEdu && D.education?.length) {
    sbEdu.innerHTML = D.education.map(e => `
      <div class="sb-edu-item">
        <div class="sbei-degree">${esc(e.degree)}</div>
        <div class="sbei-inst">${esc(e.institute)}</div>
        ${e.field ? `<div class="sbei-field">${esc(e.field)}</div>` : ''}
      </div>
    `).join('');
  }

  /* 14. Skills grid */
  const sg = el('skillsCvGrid');
  if (sg && !D.skills?.length) sg.innerHTML = '<p class="fc-empty-state">No skills yet.</p>';
  if (sg && D.skills?.length) {
    sg.innerHTML = D.skills.map(s => `
      <div class="scv-item reveal">
        <div class="scv-top">
          <span class="scv-name">${esc(s.name)}</span>
          <span class="scv-pct">${s.level || 0}%</span>
        </div>
        <div class="scv-bar">
          <div class="scv-fill" style="width:${s.level || 0}%"></div>
        </div>
        <div class="scv-cat">${esc(s.category || '')}</div>
      </div>
    `).join('');
  }

  /* 15. Projects */
  const pl = el('projectsCvList');
  if (pl && !D.projects?.length) pl.innerHTML = '<p class="fc-empty-state">No projects yet.</p>';
  if (pl && D.projects?.length) {
    pl.innerHTML = D.projects.map(p => `
      <div class="pcv-card reveal">
        <div class="pcv-img">
          ${p.image_base64
            ? `<img src="${p.image_base64}" alt="${esc(p.title)}"/>`
            : ''}
        </div>
        <div class="pcv-body">
          <div>
            <div class="pcv-tags">
              ${(p.tech || []).map(t => `<span class="pcv-tag">${esc(t)}</span>`).join('')}
            </div>
            <div class="pcv-title">${esc(p.title)}</div>
            <div class="pcv-desc">${esc(p.description || '')}</div>
          </div>
          <div class="pcv-links">
            ${p.github
              ? `<a class="pcv-link github" href="${esc(p.github)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>`
              : ''}
            ${p.live
              ? `<a class="pcv-link live" href="${esc(p.live)}" target="_blank" rel="noopener noreferrer">Live Demo ↗</a>`
              : ''}
          </div>
        </div>
      </div>
    `).join('');
  }

  /* 16. Experience timeline */
  const tl = el('timelineCv');
  if (tl && !D.experience?.length) tl.innerHTML = '<p class="fc-empty-state">No experience yet.</p>';
  if (tl && D.experience?.length) {
    tl.innerHTML = D.experience.map((e, i) => `
      <div class="tcv-item reveal">
        <div class="tcv-dot">
          <div class="tcv-dot-circle"></div>
          <div class="tcv-dot-line"></div>
        </div>
        <div>
          <div class="tcv-content">
            <div class="tcv-title">${esc(e.jobTitle)}</div>
            <div class="tcv-company">${esc(e.company)}</div>
            ${e.description ? `<div class="tcv-desc">${esc(e.description)}</div>` : ''}
          </div>
        </div>
      </div>
    `).join('');
  }

  /* 17. Scroll reveal */
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) entry.target.classList.add('visible');
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });

  document.querySelectorAll('.reveal').forEach(el => observer.observe(el));

  /*  18. Animate quick-stats numbers  */
  function animateCount(id, target) {
    const el = document.getElementById(id);
    if (!el || !target) return;
    const num = parseInt(target) || 0;
    if (num === 0) return;
    let cur = 0;
    const step = Math.max(1, Math.floor(num / 30));
    const interval = setInterval(() => {
      cur = Math.min(cur + step, num);
      el.textContent = cur + '+';
      if (cur >= num) clearInterval(interval);
    }, 40);
  }

  /* Trigger count animation when stats section is visible */
  const statsSection = document.querySelector('.quick-stats');
  if (statsSection) {
    const statsObs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) {
        animateCount('qsProj',  pC);
        animateCount('qsSkill', sC);
        animateCount('qsExp',   eC);
        animateCount('qsEdu',   dC);
        statsObs.disconnect();
      }
    }, { threshold: 0.5 });
    statsObs.observe(statsSection);
  }

  /* 19. Active nav link on scroll */
  const sections  = document.querySelectorAll('.cv-section');
  const navLinks  = document.querySelectorAll('.tn-links a');
  const navObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        navLinks.forEach(a => {
          a.style.color = a.getAttribute('href') === '#' + e.target.id
            ? 'var(--ink)' : '';
        });
      }
    });
  }, { threshold: 0.4 });
  sections.forEach(s => navObs.observe(s));

})();
/* FolioCraft Phase 1: contact form -> owner inbox when published,
   mailto fallback when standalone (downloaded ZIP / preview).
   Published share page passes shareId via postMessage and/or
   localStorage 'foliocraftShareId'. No shareId = no network request. */
(function () {
  var shareIdFromMessage = '';
  window.addEventListener('message', function (event) {
    var d = event && event.data;
    if (d && d.type === 'FOLIOCRAFT_DATA' && d.shareId != null && String(d.shareId).trim()) {
      shareIdFromMessage = String(d.shareId).trim();
    }
  });

  function getShareId() {
    if (shareIdFromMessage) return shareIdFromMessage;
    try {
      var stored = localStorage.getItem('foliocraftShareId');
      if (stored && stored.trim()) return stored.trim();
    } catch (err) {}
    var m = window.location.pathname.match(/\/p\/([^/?#]+)/);
    if (m) {
      try { return decodeURIComponent(m[1]); } catch (err) { return m[1]; }
    }
    return '';
  }

  function ownerEmail() {
    try {
      return (JSON.parse(localStorage.getItem('portfolioData') || '{}').email) || '';
    } catch (err) { return ''; }
  }

  function statusEl(form) {
    var el = form.querySelector('#formResp, #formSuccess, .fc-form-status');
    if (!el) {
      el = document.createElement('div');
      el.className = 'fc-form-status';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.style.marginTop = '12px';
      el.style.fontSize = '13px';
      el.style.textAlign = 'center';
      form.appendChild(el);
    } else {
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
    }
    return el;
  }

  function setStatus(form, message, kind) {
    var el = statusEl(form);
    el.textContent = message;
    el.style.display = 'block';
    el.style.color = kind === 'error' ? '#d64545' : '';
    if (el.id === 'formSuccess') {
      el.style.background = kind === 'error' ? 'rgba(214,69,69,0.08)' : '';
      el.style.borderColor = kind === 'error' ? 'rgba(214,69,69,0.25)' : '';
    }
    return el;
  }

  function mailtoUrl(email, name, from, message) {
    var subject = 'Message from your portfolio' + (name ? ' - ' + name : '');
    var body = message + (from ? '\n\nReply to: ' + from : '');
    return 'mailto:' + encodeURIComponent(email) +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body);
  }

  function offerMailtoFallback(form, email, name, from, message) {
    if (!email) return;
    var el = statusEl(form);
    el.appendChild(document.createTextNode(' '));
    var a = document.createElement('a');
    a.href = mailtoUrl(email, name, from, message);
    a.textContent = 'Send via email instead';
    a.style.color = 'inherit';
    a.style.textDecoration = 'underline';
    el.appendChild(a);
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    e.preventDefault();
    e.stopPropagation();
    if (form.dataset.fcSending === '1') return;

    var nameEl = form.querySelector('#cName, #cfName, [name="name"], input[type="text"]');
    var fromEl = form.querySelector('#cEmail, #cfEmail, [name="email"], input[type="email"]');
    var subjEl = form.querySelector('#cSubject, #cfSubject, [name="subject"]');
    var msgEl  = form.querySelector('#cMessage, #cfMessage, [name="message"], textarea');
    var honeyEl = form.querySelector('[name="website"]');
    var name = nameEl ? nameEl.value.trim() : '';
    var from = fromEl ? fromEl.value.trim() : '';
    var subjectLine = subjEl ? subjEl.value.trim() : '';
    var message = msgEl ? msgEl.value.trim() : '';
    var email = ownerEmail();

    if (!name || !from || !message) {
      setStatus(form, 'Please complete all required fields.', 'error');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from)) {
      setStatus(form, 'Please enter a valid email address.', 'error');
      return;
    }

    var shareId = getShareId();
    if (!shareId) {
      /* Standalone / preview: original mailto behaviour, no fetch. */
      if (email) {
        window.location.href = mailtoUrl(email, name, from, message);
      } else {
        alert('This portfolio has no contact email set. Please use the social links instead.');
      }
      return;
    }

    var fullMessage = subjectLine ? 'Subject: ' + subjectLine + '\n\n' + message : message;
    var btn = form.querySelector('button[type="submit"], input[type="submit"], button');
    var btnHtml = btn ? btn.innerHTML : '';
    form.dataset.fcSending = '1';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending\u2026'; }
    setStatus(form, 'Sending\u2026', 'info');

    function finish() {
      form.dataset.fcSending = '';
      if (btn) { btn.disabled = false; btn.innerHTML = btnHtml; }
    }

    fetch('https://folio-craft-two.vercel.app/api/public/contact/' + encodeURIComponent(shareId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        email: from,
        message: fullMessage,
        website: honeyEl ? honeyEl.value : ''
      })
    }).then(function (res) {
      if (res.ok) {
        finish();
        form.reset();
        setStatus(form, 'Message sent! I will get back to you soon.', 'success');
        return null;
      }
      return res.json().catch(function () { return null; }).then(function (data) {
        finish();
        var msg = (data && typeof data.error === 'string' && data.error)
          ? data.error
          : 'Your message could not be sent. Please try again.';
        setStatus(form, msg, 'error');
        offerMailtoFallback(form, email, name, from, message);
      });
    }).catch(function () {
      finish();
      setStatus(form, 'Your message could not be sent. Please check your connection and try again.', 'error');
      offerMailtoFallback(form, email, name, from, message);
    });
  }, true);
  document.querySelectorAll('a[target="_blank"]').forEach(function (a) {
    a.rel = 'noopener noreferrer';
  });
})();

/* FolioCraft Phase 1: mobile menu (topnav links are hidden <=900px) */
(function () {
  var btn = document.getElementById('tnMenuBtn');
  var links = document.getElementById('tnLinks');
  if (!btn || !links) return;
  function close() {
    links.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Open navigation menu');
  }
  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    var open = links.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  });
  links.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', close); });
  document.addEventListener('click', function (e) {
    if (links.classList.contains('open') && !links.contains(e.target) && e.target !== btn) close();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && links.classList.contains('open')) { close(); btn.focus(); }
  });
})();
