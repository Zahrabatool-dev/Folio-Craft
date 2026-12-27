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

  /* ---- LOAD DATA ---- */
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

  const fullName = data.fullname || data.fullName || data.name || "OPERATOR";
  const role = data.title || data.profession || "UNDEFINED_ROLE";
  const nameUpper = fullName.toUpperCase();

  /* BOOT SEQUENCE */
  const bootLog = document.getElementById("bootLog");
  const bootBar = document.getElementById("bootBar");
  const bootOverlay = document.getElementById("bootOverlay");

  const bootMessages = [
    `> INITIALIZING PORTFOLIO SYSTEM...`,
    `> LOADING USER IDENTITY: ${nameUpper}`,
    `> DECRYPTING CREDENTIALS...`,
    `> CHECKING SKILL MODULES... [OK]`,
    `> LOADING PROJECT ARCHIVE... [OK]`,
    `> ESTABLISHING NETWORK LINKS...`,
    `> MOUNTING EXPERIENCE DATABASE...`,
    `> RENDERING INTERFACE...`,
    `> SYSTEM READY.`,
  ];

  let msgIdx = 0;
  let progress = 0;

  function addBootLine() {
    if (!bootLog || !bootBar || !bootOverlay) return;
    if (msgIdx < bootMessages.length) {
      const line = document.createElement("div");
      line.textContent = bootMessages[msgIdx++];
      bootLog.appendChild(line);
      bootLog.scrollTop = bootLog.scrollHeight;
      progress = Math.min(100, Math.floor((msgIdx / bootMessages.length) * 100));
      bootBar.style.width = progress + "%";
      setTimeout(addBootLine, 160 + Math.random() * 180);
    } else {
      setTimeout(() => {
        bootOverlay.classList.add("fade-out");
        setTimeout(() => {
          bootOverlay.style.display = "none";
          injectData();
          startEffects();
        }, 500);
      }, 400);
    }
  }

  addBootLine();

  /* INJECT DATA  */
  function injectData() {
    // name + glitch
    const nameEl = document.getElementById("name");
    if (nameEl) { nameEl.textContent = nameUpper; nameEl.setAttribute("data-text", nameUpper); }

    txt("title", role.toUpperCase());
    txt("bio", data.bio || "No bio data found.");
    txt("locationOut", data.location || "UNDISCLOSED");
    txt("emailOut", data.email || "ENCRYPTED");
    txt("navId", nameUpper + ".EXE");
    txt("footerName", nameUpper);
    txt("aId", nameUpper.split(" ")[0] + "_" + Math.floor(Math.random() * 9000 + 1000));
    document.title = nameUpper + " | SYS_PORTFOLIO";

    // Profile image
    if (data.profile_base64) {
      const img = document.getElementById("profileImage");
      const ph = document.getElementById("avatarPh");
      if (img) { img.src = data.profile_base64; img.style.display = "block"; }
      if (ph) ph.style.display = "none";
    }

    // About code block
    const desc = document.getElementById("description");
    if (desc) desc.textContent = `"${data.description || "No data."}"`;
    const ss = document.getElementById("skills_summary");
    if (ss) ss.textContent = `"${data.skills_summary || "No data."}"`;

    // Social links
    function setLink(id, url) {
      const el = document.getElementById(id);
      if (el) { el.href = url || "#"; if (!url) el.style.opacity = "0.3"; }
    }
    setLink("linkedinLink", data.linkedin);
    setLink("githubLink", data.github_social);
    setLink("instagramLink", data.instagram);

    // Contact
    txt("cEmail", data.email || "NO_EMAIL");
    const cEl = document.getElementById("cEmailLink");
    if (cEl) cEl.href = data.email ? "mailto:" + data.email : "#";
    const cLi = document.getElementById("cLinkedin");
    if (cLi) cLi.href = data.linkedin || "#";
    const cGh = document.getElementById("cGithub");
    if (cGh) cGh.href = data.github_social || "#";

    // Arrays
    const projects = Array.isArray(data.projects) ? data.projects : [];
    const skills = Array.isArray(data.skills) ? data.skills : [];
    const experience = Array.isArray(data.experience) ? data.experience : [];
    const education = Array.isArray(data.education) ? data.education : [];

    // Stats
    txt("aProjects", projects.length);
    txt("aSkills", skills.length);

    // Skills
    const sg = document.getElementById("skillsGrid");
    if (sg && skills.length) {
      sg.innerHTML = skills.map(s => `
        <div class="skill-card reveal">
          <div class="sc-header">
            <span class="sc-name">${esc(s.name)}</span>
            <span class="sc-pct">${s.level || 0}%</span>
          </div>
          <div class="sc-bar-bg">
            <div class="sc-bar-fill" data-width="${s.level || 0}"></div>
          </div>
          <div class="sc-cat">[ ${esc(s.category || "MISC")} ]</div>
        </div>
      `).join("");
    } else if (sg) {
      sg.innerHTML = `<div style="color:rgba(0,255,136,0.3);font-size:13px;">NO_SKILLS_FOUND</div>`;
    }

    // Projects
    const pg = document.getElementById("projectsGrid");
    if (pg && projects.length) {
      pg.innerHTML = projects.map((p, i) => `
        <div class="proj-card reveal">
          <div class="proj-img">
            ${p.image_base64
              ? `<img src="${p.image_base64}" alt="${esc(p.title)}"/>`
              : `<div class="proj-img-empty">// ${esc(p.title)}</div>`}
            <div class="proj-overlay"></div>
          </div>
          <div class="proj-body">
            <div class="proj-id">PROJECT_${String(i+1).padStart(3,'0')}</div>
            <div class="proj-title">${esc(p.title)}</div>
            <div class="proj-desc">${esc(p.description || "")}</div>
            <div class="proj-tags">
              ${(p.tech || []).map(t => `<span class="proj-tag">${esc(t)}</span>`).join("")}
            </div>
            <div class="proj-links">
              ${p.github ? `<a class="proj-link" href="${esc(p.github)}" target="_blank" rel="noopener noreferrer">[ GITHUB ] ↗</a>` : ""}
              ${p.live ? `<a class="proj-link" href="${esc(p.live)}" target="_blank" rel="noopener noreferrer">[ LIVE ] ↗</a>` : ""}
            </div>
          </div>
        </div>
      `).join("");
    } else if (pg) {
      pg.innerHTML = `<div style="color:rgba(0,255,136,0.3);font-size:13px;">NO_PROJECTS_FOUND</div>`;
    }

    // Experience
    const expList = document.getElementById("expList");
    if (expList && experience.length) {
      expList.innerHTML = experience.map(e => `
        <div class="tl-item reveal">
          <div class="tl-title">${esc(e.jobTitle)}</div>
          <div class="tl-sub">${esc(e.company)}</div>
          <div class="tl-desc">${esc(e.description || "")}</div>
        </div>
      `).join("");
    } else if (expList) {
      expList.innerHTML = `<div style="color:rgba(0,255,136,0.3);font-size:12px;padding:16px 0;">NO_RECORDS_FOUND</div>`;
    }

    // Education
    const eduList = document.getElementById("eduList");
    if (eduList && education.length) {
      eduList.innerHTML = education.map(e => `
        <div class="tl-item reveal">
          <div class="tl-title">${esc(e.degree)}</div>
          <div class="tl-sub">${esc(e.institute)}</div>
          <div class="tl-desc">${esc(e.field || "")}</div>
        </div>
      `).join("");
    } else if (eduList) {
      eduList.innerHTML = `<div style="color:rgba(0,255,136,0.3);font-size:12px;padding:16px 0;">NO_RECORDS_FOUND</div>`;
    }

    // Scroll reveal
    const observer = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add("visible");
          e.target.querySelectorAll(".sc-bar-fill, .skill-row-bar-fill").forEach(bar => {
            bar.style.transform = `scaleX(${(bar.dataset.width || 0) / 100})`;
          });
        }
      });
    }, { threshold: 0.1 });

    setTimeout(() => {
      document.querySelectorAll(".reveal").forEach((el, i) => {
        el.style.transitionDelay = (i * 0.04) + "s";
        observer.observe(el);
      });
      document.querySelectorAll(".section-title, .skill-card, .proj-card, .tl-item").forEach(el => {
        if (!el.classList.contains("reveal")) { el.classList.add("reveal"); observer.observe(el); }
      });
    }, 100);
  }

  /* EFFECTS  */
  function startEffects() {
    // Background canvas (particle field)
    const canvas = document.getElementById("bgCanvas");
    if (canvas) {
      const ctx = canvas.getContext("2d");
      let particles = [];

      function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }

      class Particle {
        constructor() { this.reset(); }
        reset() {
          this.x = Math.random() * canvas.width;
          this.y = Math.random() * canvas.height;
          this.vx = (Math.random() - 0.5) * 0.3;
          this.vy = (Math.random() - 0.5) * 0.3;
          this.life = 1;
          this.decay = 0.003 + Math.random() * 0.005;
          this.size = Math.random() * 1.5;
          this.color = Math.random() > 0.7 ? "#00ff88" : Math.random() > 0.5 ? "#00c8ff" : "#ff0090";
        }
        update() {
          this.x += this.vx;
          this.y += this.vy;
          this.life -= this.decay;
          if (this.life <= 0) this.reset();
        }
        draw() {
          ctx.beginPath();
          ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
          ctx.fillStyle = this.color;
          ctx.globalAlpha = this.life * 0.4;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      resize();
      window.addEventListener("resize", resize);
      particles = Array.from({ length: 150 }, () => new Particle());

      // Draw connections
      function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        particles.forEach(p => { p.update(); p.draw(); });
        for (let i = 0; i < particles.length; i++) {
          for (let j = i + 1; j < particles.length; j++) {
            const dx = particles[i].x - particles[j].x;
            const dy = particles[i].y - particles[j].y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 100) {
              ctx.beginPath();
              ctx.moveTo(particles[i].x, particles[i].y);
              ctx.lineTo(particles[j].x, particles[j].y);
              ctx.strokeStyle = "#00ff88";
              ctx.globalAlpha = (1 - dist / 100) * 0.08;
              ctx.lineWidth = 0.5;
              ctx.stroke();
              ctx.globalAlpha = 1;
            }
          }
        }
        requestAnimationFrame(draw);
      }
      draw();
    }

    // Custom cursor
    const dot = document.getElementById("cursorDot");
    const cross = document.getElementById("cursorCross");
    let mx = 0, my = 0;

    document.addEventListener("mousemove", e => {
      mx = e.clientX; my = e.clientY;
      if (dot) { dot.style.left = mx + "px"; dot.style.top = my + "px"; }
      setTimeout(() => {
        if (cross) { cross.style.left = mx + "px"; cross.style.top = my + "px"; }
      }, 60);
    });

    document.querySelectorAll("a, button").forEach(el => {
      el.addEventListener("mouseenter", () => {
        if (dot) dot.style.transform = "translate(-50%,-50%) scale(2.5)";
        if (cross) { cross.style.width = "40px"; cross.style.height = "40px"; }
      });
      el.addEventListener("mouseleave", () => {
        if (dot) dot.style.transform = "translate(-50%,-50%) scale(1)";
        if (cross) { cross.style.width = "24px"; cross.style.height = "24px"; }
      });
    });

    // Random glitch effect on hero name
    const heroName = document.getElementById("name");
    if (heroName) {
      setInterval(() => {
        if (Math.random() > 0.85) {
          heroName.style.transform = `translateX(${(Math.random() - 0.5) * 4}px)`;
          setTimeout(() => { heroName.style.transform = "none"; }, 80);
        }
      }, 2000);
    }
  }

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
  var FC_CFG = {"accentVars": ["--neon-green"], "derived": [["--border", "alpha", 0.2], ["--border-bright", "alpha", 0.6], ["--surface", "alpha", 0.04], ["--glow-green", "css", "0 0 20px {rgba:0.4}, 0 0 40px {rgba:0.15}"]], "fontVars": ["--font-mono", "--font-head"], "sections": {"about": ["#about"], "skills": ["#skills"], "projects": ["#projects"], "experience": ["#expList@.tl-col"], "education": ["#eduList@.tl-col"], "contact": ["#contact"]}, "merged": {"selector": "#experience", "keys": ["experience", "education"], "anchor": "experience"}, "anchors": {}};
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
