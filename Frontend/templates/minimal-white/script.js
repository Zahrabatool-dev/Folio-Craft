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

  /*  LOAD DATA  */
  let data = {};
  try {
    data = JSON.parse(localStorage.getItem("portfolioData") || "{}");
  } catch (e) {}

  function txt(id, val) {
    const el = document.getElementById(id);
    if (el && val) el.textContent = val;
  }
  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, s =>
      ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[s])
    );
  }

  /*  BASIC INFO  */
  const fullName = data.fullname || data.fullName || data.name || "Your Name";
  const role = data.title || data.profession || "Professional Title";
  const initials = fullName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();

  txt("name", fullName);
  txt("title", role);
  txt("bio", data.bio || "");
  txt("location", data.location || "-");
  txt("email", data.email || "-");
  txt("description", data.description || "");
  txt("skills_summary", data.skills_summary || "");
  txt("navInitials", initials);
  txt("navName", fullName);
  txt("footerName", fullName);
  txt("frameLabel", fullName);
  document.title = fullName + " | Portfolio";
  document.getElementById("pageTitle") && (document.getElementById("pageTitle").textContent = fullName + " | Portfolio");

  /*  PROFILE IMAGE  */
  if (data.profile_base64) {
    const img = document.getElementById("profileImage");
    const ph = document.getElementById("imgPlaceholder");
    if (img) { img.src = data.profile_base64; img.style.display = "block"; }
    if (ph) ph.style.display = "none";
  }

  /*  SOCIAL LINKS  */
  function setLink(id, url) {
    const el = document.getElementById(id);
    if (el) { el.href = url || "#"; if (!url) el.style.display = "none"; }
  }
  setLink("linkedinLink", data.linkedin);
  setLink("githubLink", data.github_social);
  setLink("instagramLink", data.instagram);
  setLink("fLinkedin", data.linkedin);
  setLink("fGithub", data.github_social);
  setLink("fInstagram", data.instagram);

  /*  CONTACT  */
  txt("cEmail", data.email || "");
  setLink("emailCard", data.email ? "mailto:" + data.email : "");
  setLink("linkedinCard", data.linkedin);
  setLink("githubCard", data.github_social);

  /*  ARRAYS  */
  const projects = Array.isArray(data.projects) ? data.projects : [];
  const skills = Array.isArray(data.skills) ? data.skills : [];
  const experience = Array.isArray(data.experience) ? data.experience : [];
  const education = Array.isArray(data.education) ? data.education : [];

  /*  STATS */
  txt("hProjectCount", projects.length);
  txt("hSkillCount", skills.length);
  txt("hExpCount", experience.length);

  /*  MARQUEE  */
  const marqueeTrack = document.getElementById("marqueeTrack");
  if (marqueeTrack) {
    const items = skills.length
      ? skills.map(s => s.name)
      : [];

    const doubled = [...items, ...items, ...items, ...items];
    marqueeTrack.innerHTML = doubled.map(item =>
      `<span class="marquee-item"><span class="marquee-dot"></span>${esc(item)}</span>`
    ).join("");
  }

  /*  SKILLS  */
  const skillsTable = document.getElementById("skillsTable");
  if (skillsTable && skills.length) {
    skillsTable.innerHTML = skills.map(s => `
      <div class="skill-row reveal">
        <span class="skill-row-name">${esc(s.name)}</span>
        <div class="skill-row-bar-wrap">
          <div class="skill-row-bar-fill" data-width="${s.level || 0}"></div>
        </div>
        <span class="skill-row-pct">${s.level || 0}%</span>
      </div>
    `).join("");
  } else if (skillsTable) {
    skillsTable.innerHTML = `<p style="font-size:14px;color:#9a9890;">No skills listed yet.</p>`;
  }

  /*  PROJECTS */
  const projectsList = document.getElementById("projectsList");
  if (projectsList && projects.length) {
    projectsList.innerHTML = projects.map((p, i) => `
      <div class="work-item reveal">
        <span class="work-num">0${i + 1}</span>
        <div class="work-content">
          <div class="work-title">${esc(p.title)}</div>
          <p class="work-desc">${esc(p.description || "")}</p>
          <div class="work-tags">
            ${(p.tech || []).map(t => `<span class="work-tag">${esc(t)}</span>`).join("")}
          </div>
          <div class="work-links">
            ${p.github ? `<a class="work-link" href="${esc(p.github)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>` : ""}
            ${p.live ? `<a class="work-link" href="${esc(p.live)}" target="_blank" rel="noopener noreferrer">Live ↗</a>` : ""}
          </div>
        </div>
        <div class="work-right">
          <div class="work-img-thumb">
            ${p.image_base64
              ? `<img src="${p.image_base64}" alt="${esc(p.title)}"/>`
              : `<div class="work-img-thumb-empty">💻</div>`}
          </div>
        </div>
      </div>
    `).join("");
  } else if (projectsList) {
    projectsList.innerHTML = `<p style="font-size:14px;color:#9a9890;padding:24px 0;">No projects added yet.</p>`;
  }

  /* EXPERIENCE */
  const expList = document.getElementById("expList");
  if (expList && experience.length) {
    expList.innerHTML = experience.map(e => `
      <div class="journey-item reveal">
        <div class="j-title">${esc(e.jobTitle)}</div>
        <div class="j-sub">${esc(e.company)}</div>
        <div class="j-desc">${esc(e.description || "")}</div>
      </div>
    `).join("");
  } else if (expList) {
    expList.innerHTML = `<p style="font-size:13px;color:#9a9890;padding:16px 0;">No experience added.</p>`;
  }

  /* EDUCATION */
  const eduList = document.getElementById("eduList");
  if (eduList && education.length) {
    eduList.innerHTML = education.map(e => `
      <div class="journey-item reveal">
        <div class="j-title">${esc(e.degree)}</div>
        <div class="j-sub">${esc(e.institute)}</div>
        <div class="j-desc">${esc(e.field || "")}</div>
      </div>
    `).join("");
  } else if (eduList) {
    eduList.innerHTML = `<p style="font-size:13px;color:#9a9890;padding:16px 0;">No education added.</p>`;
  }

  /* NAV SCROLL */
  window.addEventListener("scroll", () => {
    document.getElementById("nav")?.classList.toggle("scrolled", window.scrollY > 60);
  });

  /* SCROLL REVEAL + SKILL BARS */
  const observer = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add("visible");
        e.target.querySelectorAll(".skill-row-bar-fill").forEach(bar => {
          bar.style.transform = `scaleX(${(bar.dataset.width || 0) / 100})`;
        });
      }
    });
  }, { threshold: 0.1, rootMargin: "0px 0px -60px 0px" });

  setTimeout(() => {
    document.querySelectorAll(".reveal").forEach((el, i) => {
      el.style.transitionDelay = (i * 0.05) + "s";
      observer.observe(el);
    });
    document.querySelectorAll(".section-heading, .work-item, .skill-row, .journey-item").forEach(el => {
      if (!el.classList.contains("reveal")) {
        el.classList.add("reveal");
        observer.observe(el);
      }
    });
  }, 100);

  /* STAT COUNTER ANIMATION */
  function animateCount(el, target) {
    let current = 0;
    const step = Math.max(1, Math.floor(target / 30));
    const timer = setInterval(() => {
      current = Math.min(current + step, target);
      el.textContent = current;
      if (current >= target) clearInterval(timer);
    }, 40);
  }

  const statsObserver = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        const els = [
          { id: "hProjectCount", val: projects.length },
          { id: "hSkillCount", val: skills.length },
          { id: "hExpCount", val: experience.length },
        ];
        els.forEach(item => {
          const el = document.getElementById(item.id);
          if (el) animateCount(el, item.val);
        });
        statsObserver.disconnect();
      }
    });
  });

  const statRow = document.querySelector(".hero-stat-row");
  if (statRow) statsObserver.observe(statRow);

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
  var FC_CFG = {"accentVars": ["--accent"], "derived": [["--accent-dark", "shade", 0.75]], "fontVars": [], "sections": {"about": ["#about"], "skills": ["#skills"], "projects": ["#projects"], "experience": ["#expList@.journey-col"], "education": ["#eduList@.journey-col"], "contact": ["#contact"]}, "merged": {"selector": "#experience", "keys": ["experience", "education"], "anchor": "experience"}, "anchors": {}};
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
