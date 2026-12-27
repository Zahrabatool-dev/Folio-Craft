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

  /* ── DATA ── */
  let data = {};
  try {
    const raw = localStorage.getItem("portfolioData");
    if (raw) data = JSON.parse(raw);
  } catch (e) { console.warn("Data error:", e); }

  const skills    = Array.isArray(data.skills)    ? data.skills    : [];
  const projects  = Array.isArray(data.projects)  ? data.projects  : [];
  const exp       = Array.isArray(data.experience)? data.experience: [];
  const edu       = Array.isArray(data.education) ? data.education : [];

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
  }
  function set(id, val, fb = "—") {
    const el = document.getElementById(id);
    if (el) el.textContent = val || fb;
  }

  /* INITIALS */
  function initials(name) {
    const p = (name || "").trim().split(/\s+/);
    if (p.length >= 2) return (p[0][0] + p[p.length-1][0]).toUpperCase();
    return (p[0] || "?")[0].toUpperCase();
  }
  set("sidebarInitials", initials(data.fullname));

  /* HERO */
  set("heroName",     data.fullname);
  set("heroTitle",    data.title);
  set("heroBio",      data.bio);
  set("footerName",   data.fullname);

  /* Email */
  const emailEl = document.getElementById("heroEmail");
  if (emailEl) emailEl.querySelector("span").textContent = data.email || "—";

  const phoneEl = document.getElementById("heroPhone");
  if (phoneEl) phoneEl.querySelector("span").textContent = data.phone || "—";

  const locEl = document.getElementById("heroLocation");
  if (locEl) locEl.querySelector("span").textContent = data.location || "—";

  /* Stats */
  document.getElementById("statProj" )?.querySelector(".stat-n") && (document.getElementById("statProj").querySelector(".stat-n").textContent  = projects.length);
  document.getElementById("statSkill")?.querySelector(".stat-n") && (document.getElementById("statSkill").querySelector(".stat-n").textContent = skills.length);
  document.getElementById("statExp"  )?.querySelector(".stat-n") && (document.getElementById("statExp").querySelector(".stat-n").textContent   = exp.length);

  /* Profile image */
  const heroImg = document.getElementById("heroImg");
  const avatarPh = document.getElementById("avatarPh");
  if (data.profile_base64 && heroImg) {
    heroImg.src = data.profile_base64;
    heroImg.style.display = "block";
    if (avatarPh) avatarPh.style.display = "none";
  }

  /* ABOUT  */
  set("aboutDesc",          data.description);
  set("aboutSkillsSummary", data.skills_summary);

  /*  CONTACT INFO  */
  set("cInfoEmail",    data.email);
  set("cInfoPhone",    data.phone);
  set("cInfoLocation", data.location);

  /* SKILLS */
  const skillsGrid = document.getElementById("skillsGrid");
  if (skillsGrid) {
    if (!skills.length) {
      skillsGrid.innerHTML = '<p style="color:var(--text-muted)">No skills added yet.</p>';
    } else {
      skillsGrid.innerHTML = skills.map(s => `
        <div class="skill-nm-card">
          <div class="skill-nm-top">
            <span class="skill-nm-name">${esc(s.name)}</span>
            <span class="skill-nm-pct">${Number(s.level)||0}%</span>
          </div>
          <div class="skill-nm-track">
            <div class="skill-nm-fill" data-w="${Number(s.level)||0}"></div>
          </div>
          <div class="skill-nm-cat">${esc(s.category)}</div>
        </div>
      `).join("");
    }
  }

  /*  PROJECTS */
  const projectsGrid = document.getElementById("projectsGrid");
  if (projectsGrid) {
    if (!projects.length) {
      projectsGrid.innerHTML = '<p style="color:var(--text-muted)">No projects added yet.</p>';
    } else {
      projectsGrid.innerHTML = projects.map((p, i) => `
        <div class="project-nm-card">
          ${p.image_base64
            ? `<img class="proj-img-nm" src="${p.image_base64}" alt="${esc(p.title)}"/>`
            : `<div class="proj-img-ph-nm">0${i+1}</div>`}
          <div class="proj-body-nm">
            <div class="proj-title-nm">${esc(p.title)}</div>
            <div class="proj-desc-nm">${esc(p.description)}</div>
            <div class="proj-tech-nm">
              ${(p.tech||[]).map(t=>`<span class="p-tag-nm">${esc(t)}</span>`).join("")}
            </div>
            <div class="proj-links-nm">
              ${p.github ? `<a class="pl-btn-nm primary" href="${esc(p.github)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>` : ""}
              ${p.live   ? `<a class="pl-btn-nm"         href="${esc(p.live)}"   target="_blank" rel="noopener noreferrer">Live Demo</a>` : ""}
            </div>
          </div>
        </div>
      `).join("");
    }
  }

  /*  EXPERIENCE  */
  const expList = document.getElementById("expList");
  const icons = ["💼","🚀","⚡","🎯","🔧","🌟","💡","🎨"];
  if (expList) {
    if (!exp.length) {
      expList.innerHTML = '<p style="color:var(--text-muted)">No experience added yet.</p>';
    } else {
      expList.innerHTML = exp.map((e, i) => `
        <div class="exp-nm-card">
          <div class="exp-nm-icon">${icons[i % icons.length]}</div>
          <div>
            <div class="exp-nm-title">${esc(e.jobTitle)}</div>
            <div class="exp-nm-company">${esc(e.company)}</div>
            <div class="exp-nm-desc">${esc(e.description)}</div>
          </div>
        </div>
      `).join("");
    }
  }

  /*  EDUCATION  */
  const eduGrid = document.getElementById("eduGrid");
  if (eduGrid) {
    if (!edu.length) {
      eduGrid.innerHTML = '<p style="color:var(--text-muted)">No education added yet.</p>';
    } else {
      eduGrid.innerHTML = edu.map(e => `
        <div class="edu-nm-card">
          <div class="edu-degree-nm">${esc(e.degree)}</div>
          <div class="edu-inst-nm">${esc(e.institute)}</div>
          <div class="edu-field-nm">${esc(e.field)}</div>
        </div>
      `).join("");
    }
  }

  /*  SOCIAL */
  const socialRow = document.getElementById("socialRow");
  if (socialRow) {
    const links = [];
    if (data.linkedin)      links.push({href: data.linkedin,     icon:"🔗", label:"LinkedIn"});
    if (data.github_social) links.push({href: data.github_social,icon:"🐙", label:"GitHub"});
    if (data.instagram)     links.push({href: data.instagram,    icon:"📸", label:"Instagram"});

    if (!links.length) {
      socialRow.innerHTML = '<p style="color:var(--text-muted)">No social links added.</p>';
    } else {
      socialRow.innerHTML = links.map(l => `
        <a class="social-nm-btn" href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">
          <span class="social-nm-icon">${l.icon}</span>
          <span>${l.label}</span>
        </a>
      `).join("");
    }
  }

  /* CONTACT FORM  */
  window.submitNm = function (e) {
    e.preventDefault();
    const name  = document.getElementById("cName")?.value?.trim();
    const email = document.getElementById("cEmail")?.value?.trim();
    const msg   = document.getElementById("cMessage")?.value?.trim();
    const resp  = document.getElementById("formResp");
    if (!name || !email || !msg) {
      if (resp) { resp.style.color = "#ff6b9d"; resp.textContent = "Please fill in all required fields."; }
      return;
    }
    if (resp) {
      resp.style.color = "var(--accent)";
      resp.textContent = "✓ Message sent! I'll be in touch soon.";
      e.target.reset();
    }
  };

  /* SIDEBAR ACTIVE STATE */
  const sections = document.querySelectorAll(".page-section");
  const navLinks = document.querySelectorAll(".snav-link");

  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const id = entry.target.id;
        navLinks.forEach(l => {
          l.classList.toggle("active", l.getAttribute("href") === "#" + id);
        });
      }
    });
  }, { threshold: 0.4 });

  sections.forEach(s => io.observe(s));

  /* SKILL BAR ANIMATION */
  const skillObs = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.querySelectorAll(".skill-nm-fill").forEach(bar => {
          bar.style.width = bar.dataset.w + "%";
        });
        skillObs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.2 });

  const skillSection = document.getElementById("skills");
  if (skillSection) skillObs.observe(skillSection);

  /*ENTR ANCE ANIMATION */
  const entryObs = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const cards = entry.target.querySelectorAll(
          ".skill-nm-card, .project-nm-card, .exp-nm-card, .edu-nm-card, .social-nm-btn, .nm-card"
        );
        cards.forEach((el, i) => {
          el.style.opacity = "0";
          el.style.transform = "translateY(20px)";
          el.style.transition = `opacity 0.5s ease ${i * 0.08}s, transform 0.5s ease ${i * 0.08}s`;
          setTimeout(() => {
            el.style.opacity = "1";
            el.style.transform = "translateY(0)";
          }, 40);
        });
        entryObs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll(".page-section").forEach(s => entryObs.observe(s));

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

/* FolioCraft Phase 1: mobile menu (sidebar is hidden <=850px) */
(function () {
  var btn = document.getElementById('nmMenuBtn');
  var sidebar = document.getElementById('sidebar');
  if (!btn || !sidebar) return;
  function close() {
    sidebar.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Open navigation menu');
  }
  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    var open = sidebar.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  });
  sidebar.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', close); });
  document.addEventListener('click', function (e) {
    if (sidebar.classList.contains('open') && !sidebar.contains(e.target) && e.target !== btn) close();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sidebar.classList.contains('open')) { close(); btn.focus(); }
  });
})();
