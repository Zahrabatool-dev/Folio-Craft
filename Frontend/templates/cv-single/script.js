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
    // Phase 3: validate customization (accent/font/sections) if present.
    if (d.customization != null) {
      var c = (typeof d.customization === 'object' && !Array.isArray(d.customization)) ? d.customization : {};
      var fonts = ['default', 'inter', 'poppins', 'roboto', 'montserrat', 'playfair', 'jetbrains-mono'];
      var secs = (c.sections && typeof c.sections === 'object' && !Array.isArray(c.sections)) ? c.sections : {};
      var normSecs = {};
      ['about', 'skills', 'projects', 'experience', 'education', 'contact'].forEach(function (k) {
        normSecs[k] = secs[k] !== false;
      });
      d.customization = {
        accentColor: (typeof c.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.accentColor)) ? c.accentColor : '',
        fontFamily: fonts.indexOf(c.fontFamily) >= 0 ? c.fontFamily : 'default',
        sections: normSecs
      };
    }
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

/* FolioCraft Phase 3: customization (accent / font / section visibility).
   Contract: portfolioData.customization = { accentColor: '#rrggbb' | '',
   fontFamily: 'default'|'inter'|'poppins'|'roboto'|'montserrat'|'playfair'|
   'jetbrains-mono', sections: { about, skills, projects, experience,
   education, contact } } (booleans, all default true).
   Duplicated in every template (config differs) so the ZIP export, which
   inlines this script, stays standalone. Empty/default customization leaves
   the template's original appearance untouched. */
(function () {
  var FC_CFG = {"accentVars": ["--gold"], "derived": [["--gold2", "shade", 1.25], ["--gold-l", "alpha", 0.12]], "fontVars": [], "sections": {"about": ["#about"], "skills": ["#skills", "#sbSkillPills@.sb-section"], "projects": ["#projects"], "experience": ["#experience"], "education": ["#sbEduSection"], "contact": ["#contact"]}, "merged": null, "anchors": {}};
  var FC_FONTS = {
    'inter':          { g: 'Inter:wght@400;500;600;700',          stack: "'Inter', 'Helvetica Neue', Arial, sans-serif" },
    'poppins':        { g: 'Poppins:wght@400;500;600;700',        stack: "'Poppins', 'Helvetica Neue', Arial, sans-serif" },
    'roboto':         { g: 'Roboto:wght@400;500;700',             stack: "'Roboto', 'Helvetica Neue', Arial, sans-serif" },
    'montserrat':     { g: 'Montserrat:wght@400;500;600;700',     stack: "'Montserrat', 'Helvetica Neue', Arial, sans-serif" },
    'playfair':       { g: 'Playfair+Display:wght@400;500;600;700', stack: "'Playfair Display', Georgia, serif" },
    'jetbrains-mono': { g: 'JetBrains+Mono:wght@400;500;700',     stack: "'JetBrains Mono', 'Courier New', monospace" }
  };
  var FC_SECTION_KEYS = ['about', 'skills', 'projects', 'experience', 'education', 'contact'];

  function fcNorm(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) c = {};
    var secs = (c.sections && typeof c.sections === 'object' && !Array.isArray(c.sections)) ? c.sections : {};
    var out = {
      accentColor: (typeof c.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.accentColor)) ? c.accentColor : '',
      fontFamily: FC_FONTS[c.fontFamily] ? c.fontFamily : 'default',
      sections: {}
    };
    FC_SECTION_KEYS.forEach(function (k) { out.sections[k] = secs[k] !== false; });
    return out;
  }
  window.__fcNormalizeCustomization = fcNorm;

  function fcRgb(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }
  function fcRgba(hex, a) { var v = fcRgb(hex); return 'rgba(' + v[0] + ',' + v[1] + ',' + v[2] + ',' + a + ')'; }
  function fcShade(hex, f) {
    var v = fcRgb(hex).map(function (n) {
      var x = f < 1 ? n * f : n + (255 - n) * (f - 1);
      return Math.max(0, Math.min(255, Math.round(x)));
    });
    return '#' + v.map(function (n) { return ('0' + n.toString(16)).slice(-2); }).join('');
  }
  function fcDerived(spec, accent) {
    if (spec[1] === 'alpha') return fcRgba(accent, spec[2]);
    if (spec[1] === 'shade') return fcShade(accent, spec[2]);
    return String(spec[2])
      .replace(/\{rgba:([\d.]+)\}/g, function (_, a) { return fcRgba(accent, a); })
      .replace(/\{a\}/g, accent);
  }

  var fcHidden = [];
  function fcHide(el) {
    if (el && fcHidden.indexOf(el) < 0) { fcHidden.push(el); el.style.display = 'none'; }
  }
  /* Selector form '#id@.closest-class' hides the merged column wrapping #id. */
  function fcResolve(sel) {
    var parts = sel.split('@');
    var els = Array.prototype.slice.call(document.querySelectorAll(parts[0]));
    if (parts[1]) {
      els = els.map(function (el) { return el.closest ? el.closest(parts[1]) : null; })
               .filter(function (el) { return !!el; });
    }
    return els;
  }

  function fcApply(rawCustomization) {
    var c = fcNorm(rawCustomization);
    var root = document.documentElement;

    fcHidden.forEach(function (el) { el.style.display = ''; });
    fcHidden = [];

    /* Accent: override this template's primary accent variable(s). */
    var accentVarNames = FC_CFG.accentVars.concat(FC_CFG.derived.map(function (d) { return d[0]; }));
    if (c.accentColor) {
      FC_CFG.accentVars.forEach(function (v) { root.style.setProperty(v, c.accentColor); });
      FC_CFG.derived.forEach(function (d) { root.style.setProperty(d[0], fcDerived(d, c.accentColor)); });
      root.style.setProperty('--fc-accent', c.accentColor);
    } else {
      accentVarNames.concat(['--fc-accent']).forEach(function (v) { root.style.removeProperty(v); });
    }

    /* Font: load the Google Font only for a non-default choice, then apply
       via --fc-font (body/headings/controls) and the template's own font
       variables where it has them. Default leaves every font untouched. */
    var font = FC_FONTS[c.fontFamily];
    var link = document.getElementById('fc-custom-font-link');
    var styleEl = document.getElementById('fc-custom-font-style');
    if (font) {
      if (!link) {
        link = document.createElement('link');
        link.id = 'fc-custom-font-link';
        link.rel = 'stylesheet';
        document.head.appendChild(link);
      }
      link.href = 'https://fonts.googleapis.com/css2?family=' + font.g + '&display=swap';
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'fc-custom-font-style';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = 'body,h1,h2,h3,h4,h5,h6,button,input,textarea,select' +
        '{font-family:var(--fc-font)!important}';
      root.style.setProperty('--fc-font', font.stack);
      FC_CFG.fontVars.forEach(function (v) { root.style.setProperty(v, font.stack); });
    } else {
      if (link) link.remove();
      if (styleEl) styleEl.remove();
      root.style.removeProperty('--fc-font');
      FC_CFG.fontVars.forEach(function (v) { root.style.removeProperty(v); });
    }

    /* Sections: hide the section block(s) and every in-page link to them
       (nav, mobile menu, hero CTAs) so no dead anchors remain. */
    var anchors = {};
    FC_SECTION_KEYS.forEach(function (key) {
      if (c.sections[key] !== false) return;
      (FC_CFG.sections[key] || []).forEach(function (sel) {
        fcResolve(sel).forEach(fcHide);
        if (sel.charAt(0) === '#' && sel.indexOf('@') < 0) anchors[sel.slice(1)] = true;
      });
      (FC_CFG.anchors[key] || []).forEach(function (id) { anchors[id] = true; });
    });
    /* Merged experience+education block: only hide the whole section (and
       its nav link) when both halves are off; one half off hides its
       column and the section/link stay valid for the other half. */
    if (FC_CFG.merged && FC_CFG.merged.keys.every(function (k) { return c.sections[k] === false; })) {
      fcResolve(FC_CFG.merged.selector).forEach(fcHide);
      if (FC_CFG.merged.anchor) anchors[FC_CFG.merged.anchor] = true;
    }
    Object.keys(anchors).forEach(function (id) {
      document.querySelectorAll('a[href="#' + id + '"]').forEach(fcHide);
    });
  }
  window.__fcApplyCustomization = fcApply;

  function fcFromStorage() {
    try {
      var d = JSON.parse(localStorage.getItem('portfolioData') || '{}');
      return (d && typeof d === 'object') ? d.customization : null;
    } catch (e) { return null; }
  }
  fcApply(fcFromStorage());

  /* Live updates (preview postMessage) re-apply reversibly. */
  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin) return;
    var d = event && event.data;
    if (d && d.type === 'FOLIOCRAFT_DATA' && d.payload && typeof d.payload === 'object' &&
        'customization' in d.payload) {
      fcApply(d.payload.customization);
    }
  });
})();
