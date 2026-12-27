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

/* 
   CARD-GRID  ·  script.js */
(function () {
  'use strict';

  /* 1. Data */
  let D = {};
  try { D = JSON.parse(localStorage.getItem('portfolioData') || '{}'); } catch (_) {}

  /*  2. Utils  */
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

  /*  3. Simple fields  */
  document.title = (D.fullname || 'Portfolio') + ' | Portfolio';
  set('navName',      D.fullname);
  set('heroName',     D.fullname);
  set('heroTitle',    D.title);
  set('heroBio',      D.bio);
  set('hcName',       D.fullname);
  set('hcRole',       D.title);
  set('footerName',   D.fullname);

  if (el('heroLocation'))  el('heroLocation').textContent = D.location || 'Open to Work';
  if (el('heroEmailTag'))  el('heroEmailTag').textContent = D.email  ? '📧 ' + D.email  : '';
  if (el('heroPhoneTag'))  el('heroPhoneTag').textContent = D.phone  ? '📞 ' + D.phone  : '';
  if (el('fcLocation'))    el('fcLocation').querySelector('.fc-txt').textContent = D.location || '—';

  set('aboutDescription',  D.description);
  set('aboutSkillsSummary',D.skills_summary);
  set('ciEmail',    D.email);
  set('ciPhone',    D.phone);
  set('ciLocation', D.location);

  set('ctEmail',    D.email);
  set('ctPhone',    D.phone);
  set('ctLocation', D.location);

  /* Stats */
  const proj = (D.projects  || []).length;
  const skil = (D.skills    || []).length;
  const expN = (D.experience|| []).length;
  const eduN = (D.education || []).length;

  set('hcsProj',   proj + '+');
  set('hcsSkills', skil + '+');
  set('hcsExp',    expN + '+');
  set('sgProjects',proj + '+');
  set('sgSkills',  skil + '+');
  set('sgExp',     expN + '+');
  set('sgEdu',     eduN + '+');

  /*  4. Avatar  */
  if (D.profile_base64) {
    const img = el('heroAvatar'), ph = el('avatarPh');
    if (img) { img.src = D.profile_base64; img.style.display = 'block'; }
    if (ph)  ph.style.display = 'none';
  }

  /*  5. Socials  */
  setHref('hLinkedin',  D.linkedin);
  setHref('hGithub',    D.github_social);
  setHref('hInstagram', D.instagram);
  setHref('aLi', D.linkedin);
  setHref('aGh', D.github_social);
  setHref('aIg', D.instagram);
  setHref('ctLi', D.linkedin);
  setHref('ctGh', D.github_social);
  setHref('ctIg', D.instagram);

  /* 6. Hero card skill tags (top 5) */
  const hcTags = el('hcTags');
  if (hcTags && D.skills?.length) {
    hcTags.innerHTML = D.skills.slice(0, 5).map(s =>
      `<span class="hc-tag">${esc(s.name)}</span>`
    ).join('');
  }

  /* 7. Skills */
  const sg = el('skillsCardGrid');
  if (sg && !D.skills?.length) sg.innerHTML = '<p class="fc-empty-state">No skills yet.</p>';
  if (sg && D.skills?.length) {
    sg.innerHTML = D.skills.map(s => `
      <div class="skill-card reveal">
        <div class="sk-top">
          <span class="sk-name">${esc(s.name)}</span>
          <span class="sk-pct">${s.level || 0}%</span>
        </div>
        <div class="sk-bar">
          <div class="sk-fill" style="width:${s.level || 0}%"></div>
        </div>
        <div class="sk-cat">${esc(s.category || '')}</div>
      </div>
    `).join('');
  }

  /*  8. Projects */
  const pm = el('projectsMasonry');
  if (pm && !D.projects?.length) pm.innerHTML = '<p class="fc-empty-state">No projects yet.</p>';
  if (pm && D.projects?.length) {
    pm.innerHTML = D.projects.map(p => `
      <div class="project-card-item reveal">
        <div class="pci-img">
          ${p.image_base64 ? `<img src="${p.image_base64}" alt="${esc(p.title)}"/>` : ''}
        </div>
        <div class="pci-body">
          <div class="pci-tags">
            ${(p.tech || []).map(t => `<span class="pci-tag">${esc(t)}</span>`).join('')}
          </div>
          <div class="pci-title">${esc(p.title)}</div>
          <div class="pci-desc">${esc(p.description || '')}</div>
          <div class="pci-links">
            ${p.github ? `<a class="pci-link github" href="${esc(p.github)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>` : ''}
            ${p.live   ? `<a class="pci-link live"   href="${esc(p.live)}"   target="_blank" rel="noopener noreferrer">Live Demo ↗</a>` : ''}
          </div>
        </div>
      </div>
    `).join('');
  }

  /*  9. Experience  */
  const expEl = el('expCards');
  if (expEl && !D.experience?.length) expEl.innerHTML = '<p class="fc-empty-state">No experience yet.</p>';
  if (expEl && D.experience?.length) {
    expEl.innerHTML = D.experience.map(e => `
      <div class="exp-card reveal">
        <div class="ec-title">${esc(e.jobTitle)}</div>
        <div class="ec-sub">${esc(e.company)}</div>
        <div class="ec-desc">${esc(e.description || '')}</div>
      </div>
    `).join('');
  }

  /*  10. Education  */
  const eduEl = el('eduCards');
  if (eduEl && !D.education?.length) eduEl.innerHTML = '<p class="fc-empty-state">No education yet.</p>';
  if (eduEl && D.education?.length) {
    eduEl.innerHTML = D.education.map(e => `
      <div class="exp-card reveal">
        <div class="ec-title">${esc(e.degree)}</div>
        <div class="ec-sub">${esc(e.institute)}</div>
        <div class="ec-desc">${esc(e.field || '')}</div>
      </div>
    `).join('');
  }

  /*  11. Scroll reveal */
  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
  }, { threshold: 0.1 });
  document.querySelectorAll('.reveal').forEach(e => obs.observe(e));

  /*  12. Canvas Background  */
  const canvas = el('bgCanvas');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    let W, H, particles = [];

    function resize() {
      W = canvas.width  = window.innerWidth;
      H = canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', () => { resize(); init(); });

    const COLORS = ['rgba(91,110,245,', 'rgba(240,89,138,', 'rgba(56,232,200,'];

    class P {
      reset() {
        this.x  = Math.random() * W;
        this.y  = Math.random() * H;
        this.r  = Math.random() * 1.8 + 0.3;
        this.sx = (Math.random() - .5) * .35;
        this.sy = (Math.random() - .5) * .35;
        this.a  = Math.random() * .35 + .05;
        this.c  = COLORS[Math.floor(Math.random() * COLORS.length)];
      }
      constructor() { this.reset(); }
      tick() {
        this.x += this.sx; this.y += this.sy;
        if (this.x < 0 || this.x > W || this.y < 0 || this.y > H) this.reset();
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
        ctx.fillStyle = this.c + this.a + ')';
        ctx.fill();
      }
    }

    function init() { particles = []; for (let i = 0; i < 90; i++) particles.push(new P()); }
    function loop() {
      ctx.clearRect(0, 0, W, H);
      particles.forEach(p => p.tick());
      requestAnimationFrame(loop);
    }
    init(); loop();
  }

  /* 13. Tilt on hero card  */
  const card = el('heroCard');
  if (card) {
    const wrap = card.closest('.hero-card-wrap');
    wrap?.addEventListener('mousemove', e => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width  - .5;
      const y = (e.clientY - r.top)  / r.height - .5;
      card.style.transform = `perspective(800px) rotateY(${x * 12}deg) rotateX(${-y * 10}deg) translateY(-8px)`;
    });
    wrap?.addEventListener('mouseleave', () => { card.style.transform = ''; });
  }

  /* 14. Nav scroll glass */
  const nav = document.querySelector('.nav');
  window.addEventListener('scroll', () => {
    if (!nav) return;
    nav.style.background = scrollY > 80
      ? 'rgba(8,9,13,0.92)'
      : 'rgba(8,9,13,0.7)';
  });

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

/* FolioCraft Phase 3: customization (accent / font / section visibility).
   Contract: portfolioData.customization = { accentColor: '#rrggbb' | '',
   fontFamily: 'default'|'inter'|'poppins'|'roboto'|'montserrat'|'playfair'|
   'jetbrains-mono', sections: { about, skills, projects, experience,
   education, contact } } (booleans, all default true).
   Duplicated in every template (config differs) so the ZIP export, which
   inlines this script, stays standalone. Empty/default customization leaves
   the template's original appearance untouched. */
(function () {
  var FC_CFG = {"accentVars": ["--a1"], "derived": [["--glow1", "alpha", 0.35]], "fontVars": [], "sections": {"about": ["#about"], "skills": ["#skills"], "projects": ["#projects"], "experience": ["#expCards@.ee-col"], "education": ["#eduCards@.ee-col"], "contact": ["#contact"]}, "merged": {"selector": "#experience", "keys": ["experience", "education"], "anchor": "experience"}, "anchors": {}};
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
