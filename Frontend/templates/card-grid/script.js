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
