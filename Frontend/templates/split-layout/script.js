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
  "use strict";

  /* helpers */
  const $ = id => document.getElementById(id);
  const setText  = (id, val) => { const e = $(id); if (e && val != null && val !== '') e.textContent = val; };
  const setHref  = (id, url) => { const e = $(id); if (e) { e.href = url || '#'; if (!url) e.style.display = 'none'; } };
  const hide     = id        => { const e = $(id); if (e) e.style.display = 'none'; };

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, c =>
      ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' }[c])
    );
  }

  /*  load data */
  let d = {};
  try { d = JSON.parse(localStorage.getItem('portfolioData') || '{}'); } catch(e) {}

  /* STEP 1 — PERSONAL INFORMATION */
  const name  = d.fullname || d.fullName || d.name || 'Your Name';
  const title = d.title || d.profession || 'Professional Title';
  const bio   = d.bio   || '';
  const loc   = d.location || '';
  const email = d.email    || '';
  const phone = d.phone    || '';

  // page / browser title
  document.title = name + ' | Portfolio';

  // sidebar identity
  setText('sidebarName',  name);
  setText('sidebarTitle', title);
  setText('sbBottomName', name);

  // sidebar meta
  if (loc)   { setText('sbLocation', loc);   } else hide('sbLocationItem');
  if (email) { setText('sbEmail', email);     } else hide('sbEmailItem');
  if (phone) { setText('sbPhone', phone);     } else hide('sbPhoneItem');

  // footer
  setText('footerName', name);
  $('footerYear') && ($('footerYear').textContent = new Date().getFullYear());

  // mark year
  setText('markYear', new Date().getFullYear());

  // about hero bg watermark — first name
  const firstWord = name.split(' ')[0].toUpperCase();
  setText('bgName', firstWord);

  // about text
  setText('aboutDescription',   d.description    || '');
  setText('aboutSkillsSummary', d.skills_summary || '');

  /* profile image */
  if (d.profile_base64) {
    const img = $('sidebarProfileImage');
    const ph  = $('sbAvatarPh');
    if (img) { img.src = d.profile_base64; img.style.display = 'block'; }
    if (ph)  ph.style.display = 'none';
  }

  /*  ARRAYS */
  const skills     = Array.isArray(d.skills)     ? d.skills     : [];
  const projects   = Array.isArray(d.projects)   ? d.projects   : [];
  const experience = Array.isArray(d.experience) ? d.experience : [];
  const education  = Array.isArray(d.education)  ? d.education  : [];

  /* stats  */
  setText('statProjects', projects.length);
  setText('statSkills',   skills.length);
  setText('statExp',      experience.length);
  setText('statEdu',      education.length);

  /* STEP 4 — SOCIAL MEDIA */
  setHref('sbLinkedin',  d.linkedin);
  setHref('sbGithub',    d.github_social);
  setHref('sbInstagram', d.instagram);

  // contact cards
  if (email) {
    const ce = $('ctEmail');
    if (ce) ce.href = 'mailto:' + email;
    setText('ctEmailVal', email);
  } else {
    hide('ctEmail');
  }
  setHref('ctLinkedin',  d.linkedin);
  setHref('ctGithub',    d.github_social);
  setHref('ctInstagram', d.instagram);

  // footer socials
  setHref('footerLinkedin',  d.linkedin);
  setHref('footerGithub',    d.github_social);
  setHref('footerInstagram', d.instagram);

  /* STEP 2 — SKILLS (grouped by category) */
  const skillsByCatEl = $('skillsByCategory');

  if (skillsByCatEl) {
    if (skills.length) {
      // group
      const groups = {};
      skills.forEach(s => {
        const cat = s.category || 'Other';
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(s);
      });

      skillsByCatEl.innerHTML = Object.entries(groups).map(([cat, list]) => `
        <div class="skill-category-group reveal">
          <div class="skill-cat-title">${esc(cat)}</div>
          <div class="skills-rows">
            ${list.map(s => `
              <div class="skill-row">
                <span class="skill-row-name">${esc(s.name)}</span>
                <div class="skill-bar-wrap">
                  <div class="skill-bar-fill" data-width="${Number(s.level) || 0}"></div>
                </div>
                <span class="skill-pct">${Number(s.level) || 0}%</span>
              </div>
            `).join('')}
          </div>
        </div>
      `).join('');
    } else {
      skillsByCatEl.innerHTML = `<p style="color:var(--text-light);font-size:14px;">No skills added yet.</p>`;
    }
  }

  /* STEP 2 — PROJECTS */
  const projListEl = $('projectsList');

  if (projListEl) {
    if (projects.length) {
      projListEl.innerHTML = projects.map((p, i) => `
        <div class="project-item reveal">
          <div class="project-img-col">
            ${p.image_base64
              ? `<img src="${p.image_base64}" alt="${esc(p.title)}" loading="lazy"/>`
              : `<div class="project-img-empty">✦</div>`}
            <div class="project-num-badge">Project ${String(i+1).padStart(2,'0')}</div>
          </div>
          <div class="project-body-col">
            <div>
              <div class="project-title">${esc(p.title)}</div>
              <p class="project-desc">${esc(p.description || '')}</p>
              <div class="project-tech-row">
                ${(p.tech || []).map(t => `<span class="tech-chip">${esc(t)}</span>`).join('')}
              </div>
            </div>
            <div class="project-links-row">
              ${p.github ? `<a class="proj-btn proj-btn-primary" href="${esc(p.github)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>` : ''}
              ${p.live   ? `<a class="proj-btn proj-btn-ghost"   href="${esc(p.live)}"   target="_blank" rel="noopener noreferrer">Live Demo ↗</a>` : ''}
            </div>
          </div>
        </div>
      `).join('');
    } else {
      projListEl.innerHTML = `<p style="color:var(--text-light);font-size:14px;">No projects added yet.</p>`;
    }
  }
/* STEP 3 — EXPERIENCE */
  const expEl = $('experienceTimeline');

  if (expEl) {
    if (experience.length) {
      expEl.innerHTML = experience.map(e => `
        <div class="timeline-entry reveal">
          <div class="te-card">
            <div class="te-top">
              <div class="te-role">${esc(e.jobTitle)}</div>
            </div>
            <div class="te-company">${esc(e.company)}</div>
            <p class="te-desc">${esc(e.description || '')}</p>
          </div>
        </div>
      `).join('');
    } else {
      expEl.innerHTML = `<p style="color:var(--text-light);font-size:14px;padding:16px 0 0 28px;">No experience added yet.</p>`;
    }
  }

  /* STEP 3 — EDUCATION */
  const eduEl = $('educationGrid');

  if (eduEl) {
    if (education.length) {
      eduEl.innerHTML = education.map(e => `
        <div class="edu-card reveal">
          <div class="edu-icon">
            <svg viewBox="0 0 20 20" fill="none"><path d="M10 2L2 7l8 5 8-5-8-5zM2 13l8 5 8-5M2 10l8 5 8-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
          <div class="edu-degree">${esc(e.degree)}</div>
          <div class="edu-institute">${esc(e.institute)}</div>
          <div class="edu-field">${esc(e.field || '')}</div>
        </div>
      `).join('');
    } else {
      eduEl.innerHTML = `<p style="color:var(--text-light);font-size:14px;">No education added yet.</p>`;
    }
  }

  /* SCROLL SPY — highlight active nav link */
  const mainContent  = $('mainContent');
  const navLinks     = document.querySelectorAll('.sb-nav-link');
  const sections     = document.querySelectorAll('.content-section[data-section]');

  function updateNav() {
    if (!mainContent) return;
    const scrollTop = mainContent.scrollTop;
    const half      = mainContent.clientHeight / 2.5;

    let current = sections[0]?.dataset.section || '';

    sections.forEach(sec => {
      if (sec.offsetTop - half <= scrollTop) {
        current = sec.dataset.section;
      }
    });

    navLinks.forEach(link => {
      const active = link.dataset.section === current;
      link.classList.toggle('active', active);
    });
  }

  mainContent?.addEventListener('scroll', updateNav, { passive: true });
  updateNav();

  /*  smooth scroll on nav click  */
  navLinks.forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      const target = link.dataset.section;
      const sec = document.querySelector(`[data-section="${target}"]`);
      if (sec && mainContent) {
        mainContent.scrollTo({ top: sec.offsetTop, behavior: 'smooth' });
      }
      // close mobile menu
      $('sidebar')?.classList.remove('open');
      $('mobToggle')?.classList.remove('open');
    });
  });

  /* also handle href="#contact" from hire btn */
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    if (a.classList.contains('sb-nav-link')) return;
    a.addEventListener('click', e => {
      const id = a.getAttribute('href').slice(1);
      const sec = document.getElementById(id);
      if (sec && mainContent) {
        e.preventDefault();
        mainContent.scrollTo({ top: sec.offsetTop, behavior: 'smooth' });
      }
    });
  });

  /* MOBILE SIDEBAR TOGGLE */
  const mobBtn  = $('mobToggle');
  const sidebar = $('sidebar');

  mobBtn?.addEventListener('click', () => {
    sidebar?.classList.toggle('open');
    mobBtn.classList.toggle('open');
  });

  /* SCROLL REVEAL */
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('visible');

      // animate skill bars
      entry.target.querySelectorAll('.skill-bar-fill').forEach(bar => {
        bar.style.transform = `scaleX(${(Number(bar.dataset.width) || 0) / 100})`;
      });

      observer.unobserve(entry.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px', root: mainContent });

  setTimeout(() => {
    // make everything revealable
    document.querySelectorAll(
      '.about-hero, .stat-strip, .skill-category-group, .project-item, ' +
      '.timeline-entry, .edu-card, .contact-card, .cs-header'
    ).forEach((el, i) => {
      if (!el.classList.contains('reveal')) el.classList.add('reveal');
      el.style.transitionDelay = Math.min(i * 0.05, 0.3) + 's';
      observer.observe(el);
    });
    document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
  }, 100);

})();
/* FolioCraft audit fix: contact form must not fake "message sent".
   Compose a real email to the portfolio owner via the visitor's mail app. */
(function () {
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    e.preventDefault();
    e.stopPropagation();
    var email = '';
    try {
      email = (JSON.parse(localStorage.getItem('portfolioData') || '{}').email) || '';
    } catch (err) {}
    var nameEl = form.querySelector('[name="name"], input[type="text"]');
    var fromEl = form.querySelector('[name="email"], input[type="email"]');
    var msgEl  = form.querySelector('textarea');
    var subject = 'Message from your portfolio' +
      (nameEl && nameEl.value ? ' - ' + nameEl.value : '');
    var body = (msgEl ? msgEl.value : '') +
      (fromEl && fromEl.value ? '\n\nReply to: ' + fromEl.value : '');
    if (email) {
      window.location.href = 'mailto:' + encodeURIComponent(email) +
        '?subject=' + encodeURIComponent(subject) +
        '&body=' + encodeURIComponent(body);
    } else {
      alert('This portfolio has no contact email set. Please use the social links instead.');
    }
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
  var FC_CFG = {"accentVars": ["--brass"], "derived": [["--brass-dim", "alpha", 0.35], ["--brass-soft", "alpha", 0.1], ["--brass-glow", "alpha", 0.18]], "fontVars": [], "sections": {"about": ["#about"], "skills": ["#skills"], "projects": ["#projects"], "experience": ["#experience"], "education": ["#education"], "contact": ["#contact"]}, "merged": null, "anchors": {}};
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
