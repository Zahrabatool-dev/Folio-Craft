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

  /* 1. LOAD DATA  */
  let data = {};
  try {
    const raw = localStorage.getItem("portfolioData");
    if (raw) data = JSON.parse(raw);
  } catch (e) {
    console.warn("[Portfolio] Could not parse portfolioData:", e);
  }

  /* helpers  */
  const $ = (id) => document.getElementById(id);
  const esc = (str) =>
    String(str ?? "").replace(/[&<>"']/g, (s) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#039;",
    }[s]));

  /* 2. NAVBAR SCROLL */
  const navbar = document.getElementById("navbar");
  window.addEventListener("scroll", () => {
    navbar?.classList.toggle("scrolled", window.scrollY > 50);
  });

  /*3. MOBILE MENU */
  const menuToggle = $("menuToggle");
  const mobileMenu = $("mobileMenu");
  menuToggle?.addEventListener("click", () => {
    mobileMenu?.classList.toggle("open");
  });
  document.querySelectorAll(".m-link").forEach((link) => {
    link.addEventListener("click", () => mobileMenu?.classList.remove("open"));
  });

  /*  4. CUSTOM CURSOR  */
  const dot  = $("cursorDot");
  const ring = $("cursorRing");
  let mx = 0, my = 0, rx = 0, ry = 0;

  document.addEventListener("mousemove", (e) => {
    mx = e.clientX; my = e.clientY;
    if (dot) { dot.style.left = mx + "px"; dot.style.top = my + "px"; }
  });

  function animateCursor() {
    rx += (mx - rx) * 0.12;
    ry += (my - ry) * 0.12;
    if (ring) { ring.style.left = rx + "px"; ring.style.top = ry + "px"; }
    requestAnimationFrame(animateCursor);
  }
  animateCursor();

  document.querySelectorAll("a, button, .skill-card, .project-card, .edu-card, .timeline-card").forEach((el) => {
    el.addEventListener("mouseenter", () => ring?.classList.add("hover"));
    el.addEventListener("mouseleave", () => ring?.classList.remove("hover"));
  });

  /* 5. NOISE CANVAS */
  (function initNoise() {
    const canvas = $("noiseCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = 300; canvas.height = 300;
    const img = ctx.createImageData(300, 300);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i+1] = img.data[i+2] = v;
      img.data[i+3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    canvas.style.backgroundImage = `url(${canvas.toDataURL()})`;
    canvas.style.backgroundSize = "200px 200px";
  })();

  /* 6. REVEAL ON SCROLL */
  function setupReveal() {
    const items = document.querySelectorAll(".reveal");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("visible");
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.1 });
    items.forEach((el) => io.observe(el));
  }

  /* 7. PAGE TITLE & LOGO  */
  const name  = data.fullname || data.fullName || data.name || "Portfolio";
  const title = data.title || data.profession || data.role || "";

  document.title = name + (title ? " - " + title : "");
  const logoName = $("navLogoName");
  if (logoName) logoName.textContent = (name.split(" ")[0] || "Portfolio");
  const footerName = $("footerName");
  if (footerName) footerName.textContent = name;

  /*  8. HERO SECTION */
  function buildHero() {
    // Name
    const heroName = $("heroName");
    if (heroName) heroName.textContent = name;

    // Title
    const heroTitle = $("heroTitle");
    if (heroTitle) heroTitle.textContent = title || "Creative Professional";

    // Bio
    const heroBio = $("heroBio");
    if (heroBio) heroBio.textContent = data.bio || "Welcome to my portfolio.";

    // Location badge
    const heroLoc = $("heroLocation");
    if (heroLoc && data.location) heroLoc.textContent = "📍 " + data.location;

    // Avatar
    const avatarImg   = $("heroAvatar");
    const avatarPlac  = $("avatarPlaceholder");
    if (data.profile_base64) {
      if (avatarImg)  { avatarImg.src = data.profile_base64; avatarImg.style.display = "block"; }
      if (avatarPlac) avatarPlac.style.display = "none";
    } else {
      if (avatarImg)  avatarImg.style.display = "none";
      if (avatarPlac) avatarPlac.style.display = "flex";
    }

    // Floating badges
    const skills   = Array.isArray(data.skills)   ? data.skills   : [];
    const projects = Array.isArray(data.projects) ? data.projects : [];
    const b1 = $("badgeSkillCount"),   b2 = $("badgeProjectCount");
    if (b1) b1.textContent = skills.length + " Skills";
    if (b2) b2.textContent = projects.length + " Projects";

    // Social chips in hero
    buildHeroSocials();
  }

  function buildHeroSocials() {
    const el = $("heroSocials");
    if (!el) return;
    const socials = [
      { key: "linkedin",      label: "LinkedIn",   icon: "in" },
      { key: "github_social", label: "GitHub",     icon: "gh" },
      { key: "instagram",     label: "Instagram",  icon: "ig" },
    ];
    let html = "";
    socials.forEach(({ key, label, icon }) => {
      if (data[key]) {
        html += `<a class="social-chip" href="${esc(data[key])}" target="_blank" rel="noopener">
          <span>${icon}</span><span>${label}</span>
        </a>`;
      }
    });
    el.innerHTML = html;
  }

  /* 9. ABOUT SECTION */
  function buildAbout() {
    const desc = $("aboutDesc");
    if (desc) desc.textContent = data.description || data.bio || "";

    const summary = $("aboutSkillsSummary");
    if (summary && data.skills_summary) {
      summary.textContent = data.skills_summary;
    } else if (summary) {
      summary.style.display = "none";
    }

    // Meta chips
    const meta = $("aboutMeta");
    if (meta) {
      let chips = "";
      if (data.location)   chips += metaChip("📍", data.location);
      if (data.email)      chips += metaChip("✉️", data.email);
      if (data.phone)      chips += metaChip("📞", data.phone);
      meta.innerHTML = chips;
    }

    // Stats
    const statsEl = $("aboutStats");
    if (statsEl) {
      const skills   = Array.isArray(data.skills)     ? data.skills.length     : 0;
      const projects = Array.isArray(data.projects)   ? data.projects.length   : 0;
      const exp      = Array.isArray(data.experience) ? data.experience.length : 0;
      const edu      = Array.isArray(data.education)  ? data.education.length  : 0;
      statsEl.innerHTML = [
        skills   > 0 ? statCard(skills,   "Skills")      : "",
        projects > 0 ? statCard(projects, "Projects")    : "",
        exp      > 0 ? statCard(exp,      "Experiences") : "",
        edu      > 0 ? statCard(edu,      "Degrees")     : "",
      ].join("");
    }
  }

  function metaChip(icon, text) {
    return `<span class="meta-chip"><span class="meta-icon">${icon}</span>${esc(text)}</span>`;
  }
  function statCard(n, lbl) {
    return `<div class="stat-card reveal">
      <div class="stat-number">${n}+</div>
      <div class="stat-label">${lbl}</div>
    </div>`;
  }

  /*  10. SKILLS SECTION */
  function buildSkills() {
    const grid = $("skillsGrid");
    if (!grid) return;

    const skills = Array.isArray(data.skills) ? data.skills : [];
    if (skills.length === 0) {
      grid.innerHTML = '<p style="color:var(--text-subtle);font-size:14px;">No skills added.</p>';
      return;
    }

    grid.innerHTML = skills.map((s) => {
      const pct = Math.max(0, Math.min(100, Number(s.level) || 0));
      return `<div class="skill-card reveal" style="--pct:${pct}%">
        <div class="skill-top">
          <span class="skill-name">${esc(s.name)}</span>
          <span class="skill-pct">${pct}%</span>
        </div>
        <div class="skill-bar-track">
          <div class="skill-bar-fill" data-pct="${pct}"></div>
        </div>
        <span class="skill-category">${esc(s.category || "General")}</span>
      </div>`;
    }).join("");

    // Animate bars when visible
    animateSkillBars();
  }

  function animateSkillBars() {
    const bars = document.querySelectorAll(".skill-bar-fill");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          const pct = e.target.getAttribute("data-pct") || "0";
          e.target.style.width = pct + "%";
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.2 });
    bars.forEach((b) => io.observe(b));
  }

  /* 11. PROJECTS SECTION  */
  function buildProjects() {
    const grid  = $("projectsGrid");
    const empty = $("projectsEmpty");
    if (!grid) return;

    const projects = Array.isArray(data.projects) ? data.projects : [];
    if (projects.length === 0) {
      if (empty) empty.style.display = "block";
      return;
    }

    grid.innerHTML = projects.map((p) => {
      const tech = Array.isArray(p.tech) ? p.tech : [];
      const tags = tech.map((t) => `<span class="project-tag">${esc(t)}</span>`).join("");
      const img  = p.image_base64
        ? `<img src="${p.image_base64}" alt="${esc(p.title)}" />`
        : `<div class="project-thumb-placeholder">◈</div>`;
      const links = [
        p.github ? `<a class="project-link" href="${esc(p.github)}" target="_blank" rel="noopener">↗ GitHub</a>` : "",
        p.live   ? `<a class="project-link" href="${esc(p.live)}"   target="_blank" rel="noopener">↗ Live</a>`   : "",
      ].join("");

      return `<div class="project-card reveal">
        <div class="project-thumb">${img}</div>
        <div class="project-body">
          <div class="project-title">${esc(p.title)}</div>
          <p class="project-desc">${esc(p.description || "")}</p>
          ${tags ? `<div class="project-tags">${tags}</div>` : ""}
          ${links ? `<div class="project-links">${links}</div>` : ""}
        </div>
      </div>`;
    }).join("");
  }

  /* 12. EXPERIENCE SECTION */
  function buildExperience() {
    const tl    = $("experienceTimeline");
    const empty = $("expEmpty");
    if (!tl) return;

    const exp = Array.isArray(data.experience) ? data.experience : [];
    if (exp.length === 0) {
      if (empty) empty.style.display = "block";
      return;
    }

    tl.innerHTML = exp.map((e) => `
      <div class="timeline-item reveal">
        <div class="timeline-card">
          <div class="tl-job">${esc(e.jobTitle)}</div>
          <div class="tl-company">@ ${esc(e.company)}</div>
          ${e.description ? `<p class="tl-desc">${esc(e.description)}</p>` : ""}
        </div>
      </div>`
    ).join("");
  }

  /*  13. EDUCATION SECTION */
  function buildEducation() {
    const grid  = $("educationGrid");
    const empty = $("eduEmpty");
    if (!grid) return;

    const edu = Array.isArray(data.education) ? data.education : [];
    if (edu.length === 0) {
      if (empty) empty.style.display = "block";
      return;
    }

    grid.innerHTML = edu.map((e) => `
      <div class="edu-card reveal">
        <div class="edu-icon">🎓</div>
        <div class="edu-degree">${esc(e.degree)}</div>
        <div class="edu-institute">${esc(e.institute)}</div>
        ${e.field ? `<div class="edu-field">${esc(e.field)}</div>` : ""}
      </div>`
    ).join("");
  }

  /*  14. CONTACT SECTION */
  function buildContact() {
    // Info rows
    const info = $("contactInfo");
    if (info) {
      let rows = "";
      if (data.email)    rows += contactRow("✉️", data.email, "mailto:" + data.email);
      if (data.phone)    rows += contactRow("📞", data.phone, "tel:" + data.phone);
      if (data.location) rows += contactRow("📍", data.location, null);
      info.innerHTML = rows;
    }

    // Social buttons
    const soc = $("contactSocials");
    if (soc) {
      let btns = "";
      if (data.linkedin)      btns += socBtn(data.linkedin,      "LinkedIn",  "in");
      if (data.github_social) btns += socBtn(data.github_social, "GitHub",    "gh");
      if (data.instagram)     btns += socBtn(data.instagram,     "Instagram", "ig");
      soc.innerHTML = btns;
    }
  }

  function contactRow(icon, text, href) {
    const inner = `<div class="contact-icon">${icon}</div><span>${esc(text)}</span>`;
    return href
      ? `<a class="contact-row" href="${esc(href)}">${inner}</a>`
      : `<div class="contact-row">${inner}</div>`;
  }
  function socBtn(href, label, icon) {
    return `<a class="soc-btn" href="${esc(href)}" target="_blank" rel="noopener">
      <span>${icon}</span><span>${label}</span>
    </a>`;
  }

  /*  15. CONTACT FORM  */
  function setupContactForm() {
    const form    = $("contactForm");
    const success = $("formSuccess");
    if (!form) return;

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const nameVal    = $("cfName")?.value?.trim();
      const emailVal   = $("cfEmail")?.value?.trim();
      const msgVal     = $("cfMessage")?.value?.trim();
      if (!nameVal || !emailVal || !msgVal) return;

      // Simulate send (replace with actual backend if needed)
      if (success) { success.style.display = "block"; }
      form.reset();
      setTimeout(() => { if (success) success.style.display = "none"; }, 5000);
    });
  }

  /* 16. ACTIVE NAV LINK */
  function setupActiveNav() {
    const sections = document.querySelectorAll("section[id]");
    const navLinks = document.querySelectorAll(".nav-link");

    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          navLinks.forEach((l) => l.classList.remove("active"));
          const active = document.querySelector(`.nav-link[href="#${e.target.id}"]`);
          active?.classList.add("active");
        }
      });
    }, { threshold: 0.4 });

    sections.forEach((s) => io.observe(s));
  }

  /* 17. PARALLAX ORBS ON MOUSE */
  document.addEventListener("mousemove", (e) => {
    const cx = e.clientX / window.innerWidth  - 0.5;
    const cy = e.clientY / window.innerHeight - 0.5;
    document.querySelectorAll(".floating-orb").forEach((orb, i) => {
      const factor = (i + 1) * 18;
      orb.style.transform = `translate(${cx * factor}px, ${cy * factor}px)`;
    });
  });

  /* 18. STAGGER REVEAL DELAYS */
  function staggerDelays() {
    // Hero children
    document.querySelectorAll(".hero .reveal").forEach((el, i) => {
      el.style.transitionDelay = (i * 0.12) + "s";
    });
  }

  /* 19. INIT  */
  function init() {
    buildHero();
    buildAbout();
    buildSkills();
    buildProjects();
    buildExperience();
    buildEducation();
    buildContact();
    setupContactForm();
    staggerDelays();
    setupReveal();
    setupActiveNav();

    // Trigger initial reveal check
    setTimeout(() => {
      document.querySelectorAll(".reveal").forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.9) {
          el.classList.add("visible");
        }
      });
    }, 80);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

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
  var FC_CFG = {"accentVars": ["--g1"], "derived": [["--g5", "shade", 0.8], ["--grad-text", "css", "linear-gradient(90deg,{a},var(--g2),var(--g3))"]], "fontVars": ["--ff-display", "--ff-body"], "sections": {"about": ["#about"], "skills": ["#skills"], "projects": ["#projects"], "experience": ["#experience"], "education": ["#education"], "contact": ["#contact"]}, "merged": null, "anchors": {}};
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
