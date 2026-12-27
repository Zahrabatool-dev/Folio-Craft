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

  /* HELPERS */
  function txt(id, val) {
    const el = document.getElementById(id);
    if (el && val != null) el.textContent = val;
  }
  function attr(id, attrName, val) {
    const el = document.getElementById(id);
    if (el && val) el.setAttribute(attrName, val);
  }
  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, s =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[s])
    );
  }
  function setSocial(id, url) {
    const el = document.getElementById(id);
    if (!el) return;
    if (url) { el.href = url; el.style.display = "flex"; }
    else el.style.display = "none";
  }

  /* RENDER - called on load AND on postMessage */
  function render(d) {
    const name  = d.fullname || d.fullName || d.name || "Your Name";
    const title = d.title || d.profession || "Professional Title";

    txt("name",           name);
    txt("title",          title);
    txt("bio",            d.bio            || "");
    txt("description",    d.description    || "");
    txt("skills_summary", d.skills_summary || "");
    txt("navName",        name);
    txt("footerName",     name);
    document.title = name + " | Portfolio";

    const locEl = document.getElementById("location");
    if (locEl) locEl.textContent = d.location ? "📍 " + d.location : "";

    const emailHeroEl = document.getElementById("email");
    if (emailHeroEl) emailHeroEl.textContent = d.email ? "✉ " + d.email : "";

    if (d.profile_base64) {
      const img = document.getElementById("profileImage");
      const ph  = document.getElementById("avatarPlaceholder");
      if (img) { img.src = d.profile_base64; img.style.display = "block"; }
      if (ph)  ph.style.display = "none";
    }

    setSocial("linkedinLink",  d.linkedin);
    setSocial("githubLink",    d.github_social);
    setSocial("instagramLink", d.instagram);

    txt("contactEmail", d.email || "");
    attr("emailCard",    "href", d.email        ? "mailto:" + d.email : "#");
    attr("linkedinCard", "href", d.linkedin      || "#");
    attr("githubCard",   "href", d.github_social || "#");

    const projects   = Array.isArray(d.projects)   ? d.projects   : [];
    const skills     = Array.isArray(d.skills)      ? d.skills     : [];
    const experience = Array.isArray(d.experience)  ? d.experience : [];
    const education  = Array.isArray(d.education)   ? d.education  : [];

    txt("projectCount", projects.length   + "+");
    txt("skillCount",   skills.length     + "+");
    txt("expCount",     experience.length + "+");
    txt("eduCount",     education.length);

    /* Skills */
    const skillsGrid = document.getElementById("skillsGrid");
    if (skillsGrid) {
      skillsGrid.innerHTML = skills.length
        ? skills.map(s => `
            <div class="skill-item reveal">
              <div class="skill-header">
                <span class="skill-name-txt">${esc(s.name)}</span>
                <span class="skill-pct">${s.level || 0}%</span>
              </div>
              <div class="skill-bar-bg">
                <div class="skill-bar-fill" data-width="${s.level || 0}"></div>
              </div>
              <div class="skill-category-tag">${esc(s.category || "")}</div>
            </div>
          `).join("")
        : `<p style="color:rgba(255,255,255,0.4);font-size:14px">No skills added yet.</p>`;
    }

    /* Projects */
    const projectsGrid = document.getElementById("projectsGrid");
    if (projectsGrid) {
      projectsGrid.innerHTML = projects.length
        ? projects.map(p => `
            <div class="project-card reveal">
              <div class="project-img-wrap">
                ${p.image_base64
                  ? `<img src="${p.image_base64}" alt="${esc(p.title)}"/>`
                  : `<div class="project-no-img">💻</div>`}
              </div>
              <div class="project-body">
                <div class="project-title-txt">${esc(p.title)}</div>
                <p class="project-desc">${esc(p.description || "")}</p>
                <div class="project-tech-tags">
                  ${(p.tech || []).map(t => `<span class="tech-tag">${esc(t)}</span>`).join("")}
                </div>
                <div class="project-actions">
                  ${p.github ? `<a class="proj-link proj-link-primary" href="${esc(p.github)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>` : ""}
                  ${p.live   ? `<a class="proj-link proj-link-ghost"   href="${esc(p.live)}"   target="_blank" rel="noopener noreferrer">Live Demo ↗</a>` : ""}
                </div>
              </div>
            </div>
          `).join("")
        : `<p style="color:rgba(255,255,255,0.4);font-size:14px">No projects added yet.</p>`;
    }

    /* Experience  */
    const expTl = document.getElementById("experienceTimeline");
    if (expTl) {
      expTl.innerHTML = experience.length
        ? experience.map(e => `
            <div class="timeline-item reveal">
              <div class="tl-title">${esc(e.jobTitle)}</div>
              <div class="tl-sub">${esc(e.company)}</div>
              <div class="tl-desc">${esc(e.description || "")}</div>
            </div>
          `).join("")
        : `<p style="color:rgba(255,255,255,0.4);font-size:14px">No experience added.</p>`;
    }

    /* -- Education -- */
    const eduTl = document.getElementById("educationTimeline");
    if (eduTl) {
      eduTl.innerHTML = education.length
        ? education.map(e => `
            <div class="timeline-item reveal">
              <div class="tl-title">${esc(e.degree)}</div>
              <div class="tl-sub">${esc(e.institute)}</div>
              <div class="tl-desc">${esc(e.field || "")}</div>
            </div>
          `).join("")
        : `<p style="color:rgba(255,255,255,0.4);font-size:14px">No education added.</p>`;
    }

    attachReveal();
  }

  /* SCROLL REVEAL + SKILL BAR ANIMATION */
  function attachReveal() {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        e.target.classList.add("visible");
        e.target.querySelectorAll(".skill-bar-fill").forEach(bar => {
          bar.style.transform = `scaleX(${(bar.dataset.width || 0) / 100})`;
        });
      });
    }, { threshold: 0.1 });

    document.querySelectorAll(".reveal").forEach(el => io.observe(el));
    document.querySelectorAll(".section-title, .stat-card, .timeline-item").forEach(el => {
      el.classList.add("reveal");
      io.observe(el);
    });

    setTimeout(() => {
      document.querySelectorAll(".skill-bar-fill").forEach(bar => {
        if (bar.getBoundingClientRect().top < window.innerHeight)
          bar.style.transform = `scaleX(${(bar.dataset.width || 0) / 100})`;
      });
    }, 400);
  }

  /*  CANVAS - animated star field */
  function initCanvas() {
    const canvas = document.getElementById("bgCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let stars = [];

    function resize() {
      canvas.width  = window.innerWidth;
      canvas.height = window.innerHeight;
      stars = Array.from({ length: 120 }, () => ({
        x:      Math.random() * canvas.width,
        y:      Math.random() * canvas.height,
        r:      Math.random() * 1.4,
        speed:  0.002 + Math.random() * 0.005,
        offset: Math.random() * Math.PI * 2
      }));
    }

    function draw(t) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      stars.forEach(s => {
        const alpha = 0.2 + 0.5 * Math.sin(t * s.speed + s.offset);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.fill();
      });
      requestAnimationFrame(draw);
    }

    resize();
    window.addEventListener("resize", resize);
    requestAnimationFrame(draw);
  }

  /* NAV SCROLL EFFECT */
  function initNav() {
    const nav = document.getElementById("nav");
    if (!nav) return;
    window.addEventListener("scroll", () => {
      nav.classList.toggle("scrolled", window.scrollY > 60);
    });
  }
/* BOOT */
  let data = {};
  try {
    data = JSON.parse(localStorage.getItem("portfolioData") || "{}");
  } catch (e) {
    console.warn("Portfolio data parse error:", e);
  }

  render(data);
  initCanvas();
  initNav();
 
  window.addEventListener("message", function (event) {
    if (event.origin !== window.location.origin) return;
    if (!event.data || event.data.type !== "FOLIOCRAFT_DATA") return;
    try {
      const incoming = window.__fcSanitize
        ? window.__fcSanitize(event.data.payload) : event.data.payload;
      localStorage.setItem("portfolioData", JSON.stringify(incoming));
      render(incoming);
    } catch (e) {
      console.warn("[FolioCraft] postMessage render error:", e.message);
    }
  }, false);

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
  var FC_CFG = {"accentVars": ["--accent"], "derived": [["--gradient", "css", "linear-gradient(135deg,{a},var(--accent2))"], ["--gradient-text", "css", "linear-gradient(90deg,{a},var(--accent2))"], ["--glow", "alpha", 0.35], ["--border-hover", "alpha", 0.5]], "fontVars": [], "sections": {"about": ["#about"], "skills": ["#skills"], "projects": ["#projects"], "experience": ["#experienceTimeline@.timeline-col"], "education": ["#educationTimeline@.timeline-col"], "contact": ["#contact"]}, "merged": {"selector": "#experience", "keys": ["experience", "education"], "anchor": "experience"}, "anchors": {}};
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
