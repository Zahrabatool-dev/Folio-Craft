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

/* CORPORATE PORTFOLIO — script.js*/

(function () {

  /*  LOAD DATA  */
  let data = {};
  try {
    const raw = localStorage.getItem("portfolioData");
    if (raw) data = JSON.parse(raw);
  } catch (e) { console.warn("Portfolio data error:", e); }

  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, s => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
    }[s]));
  }
  function setText(id, val, fb = "—") {
    const el = document.getElementById(id);
    if (el) el.textContent = val || fb;
  }

  const skills   = Array.isArray(data.skills)     ? data.skills     : [];
  const projects = Array.isArray(data.projects)   ? data.projects   : [];
  const experience= Array.isArray(data.experience)? data.experience : [];
  const education= Array.isArray(data.education)  ? data.education  : [];

  /*  MONOGRAM */
  function initials(name) {
    const parts = (name || "").trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length-1][0]).toUpperCase();
    return (parts[0] || "?")[0].toUpperCase();
  }
  const mono = initials(data.fullname);
  setText("brandMonogram", mono);
  setText("footerMonogram", mono);

  /* TOP RIBBON */
  setText("ribbonEmail",    data.email);
  setText("ribbonPhone",    data.phone);
  setText("ribbonLocation", data.location);

  /* HEADER / HERO  */
  setText("brandName",    data.fullname);
  setText("brandTitle",   data.title);
  setText("heroNameMain", data.fullname);
  setText("heroBioMain",  data.bio);

  /* Stats */
  setText("statSkills",   skills.length   || "0", "0");
  setText("statProjects", projects.length || "0", "0");
  setText("statExp",      experience.length|| "0","0");

  /* Profile image */
  const heroImg = document.getElementById("heroImg");
  const photoPh = document.getElementById("photoPlaceholder");
  if (data.profile_base64 && heroImg) {
    heroImg.src = data.profile_base64;
    heroImg.style.display = "block";
    if (photoPh) photoPh.style.display = "none";
  }

  /* Footer */
  setText("footerName", data.fullname);
  setText("footerYear", new Date().getFullYear());

  /*  ABOUT */
  setText("aboutDesc",          data.description);
  setText("aboutSkillsSummary", data.skills_summary);
  setText("aboutEmail",         data.email);
  setText("aboutPhone",         data.phone);
  setText("aboutLocation",      data.location);

  /*  EXPERTISE / SKILLS  */
  const expertiseTable = document.getElementById("expertiseTable");
  if (expertiseTable) {
    if (skills.length === 0) {
      expertiseTable.innerHTML = '<p style="color:var(--muted);font-style:italic;">No skills added yet.</p>';
    } else {
      expertiseTable.innerHTML = skills.map(s => `
        <div class="expertise-row">
          <div>
            <div class="exp-name-c">${esc(s.name)}</div>
            <div class="exp-cat-c">${esc(s.category)}</div>
          </div>
          <div class="exp-bar-wrap">
            <div class="exp-bar-fill" data-width="${Number(s.level) || 0}"></div>
          </div>
          <div class="exp-pct-c">${Number(s.level) || 0}%</div>
        </div>
      `).join("");
    }
  }

  /* WORK / PROJECTS */
  const workGrid = document.getElementById("workGrid");
  if (workGrid) {
    if (projects.length === 0) {
      workGrid.innerHTML = '<p style="color:var(--muted);font-style:italic;">No projects added yet.</p>';
    } else {
      workGrid.innerHTML = projects.map((p, i) => `
        <div class="work-card">
          ${p.image_base64
            ? `<img class="work-card-img" src="${p.image_base64}" alt="${esc(p.title)}"/>`
            : `<div class="work-card-img-ph">0${i+1}</div>`}
          <div class="work-card-body">
            <div class="work-card-label">Project · ${esc((p.tech || [])[0] || "Work")}</div>
            <div class="work-card-title">${esc(p.title)}</div>
            <div class="work-card-desc">${esc(p.description)}</div>
            <div class="work-tech-row">
              ${(p.tech || []).map(t => `<span class="wt-tag">${esc(t)}</span>`).join("")}
            </div>
            <div class="work-links">
              ${p.github ? `<a class="wl-btn navy" href="${esc(p.github)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ""}
              ${p.live   ? `<a class="wl-btn" href="${esc(p.live)}" target="_blank" rel="noopener noreferrer">Live Demo</a>` : ""}
            </div>
          </div>
        </div>
      `).join("");
    }
  }

  /* EXPERIENCE */
  const expTable = document.getElementById("expTable");
  if (expTable) {
    if (experience.length === 0) {
      expTable.innerHTML = '<p style="color:var(--muted);font-style:italic;">No experience added yet.</p>';
    } else {
      expTable.innerHTML = experience.map(e => `
        <div class="career-row">
          <div class="cr-title">${esc(e.jobTitle)}</div>
          <div class="cr-org">${esc(e.company)}</div>
          <div class="cr-desc">${esc(e.description)}</div>
        </div>
      `).join("");
    }
  }

  /*  EDUCATION */
  const eduTable = document.getElementById("eduTable");
  if (eduTable) {
    if (education.length === 0) {
      eduTable.innerHTML = '<p style="color:var(--muted);font-style:italic;">No education added yet.</p>';
    } else {
      eduTable.innerHTML = education.map(e => `
        <div class="career-row">
          <div class="cr-title">${esc(e.degree)}</div>
          <div class="cr-org">${esc(e.institute)}</div>
          <div class="cr-desc">${esc(e.field)}</div>
        </div>
      `).join("");
    }
  }

  /* SOCIAL */
  const socialRow = document.getElementById("socialRow");
  if (socialRow) {
    const links = [];
    if (data.linkedin)     links.push({ href: data.linkedin,     icon: "🔗", label: "LinkedIn",  sub: "Professional Network" });
    if (data.github_social)links.push({ href: data.github_social,icon: "🐙", label: "GitHub",    sub: "Code Repository" });
    if (data.instagram)    links.push({ href: data.instagram,    icon: "📸", label: "Instagram", sub: "Creative Feed" });

    if (links.length === 0) {
      socialRow.innerHTML = '<p style="color:var(--muted);font-style:italic;">No social links added.</p>';
    } else {
      socialRow.innerHTML = links.map(l => `
        <a class="social-card" href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">
          <span class="sc-icon">${l.icon}</span>
          <div>
            <div class="sc-label">${l.label}</div>
            <div class="sc-sub">${l.sub}</div>
          </div>
        </a>
      `).join("");
    }
  }

  /*  CONTACT FORM */
  window.sendMessage = function (e) {
    e.preventDefault();
    const name    = document.getElementById("cName")?.value?.trim();
    const email   = document.getElementById("cEmail")?.value?.trim();
    const message = document.getElementById("cMessage")?.value?.trim();
    const resp    = document.getElementById("formResp");
    if (!name || !email || !message) {
      if (resp) { resp.style.color = "#8b1a1a"; resp.textContent = "Please complete all required fields."; }
      return;
    }
    if (resp) {
      resp.style.color = "var(--navy)";
      resp.textContent = "Thank you for your message. I will respond promptly.";
      e.target.reset();
    }
  };

  /* SCROLL — animate skill bars */
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.querySelectorAll(".exp-bar-fill").forEach(bar => {
          bar.style.width = bar.dataset.width + "%";
        });
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.2 });

  const expertiseSection = document.getElementById("expertise");
  if (expertiseSection) observer.observe(expertiseSection);

  /* REVEAL ANIMATION */
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const rows = entry.target.querySelectorAll(
          ".expertise-row, .work-card, .career-row, .social-card"
        );
        rows.forEach((el, i) => {
          el.style.opacity = "0";
          el.style.transform = "translateY(16px)";
          el.style.transition = `opacity 0.45s ease ${i * 0.06}s, transform 0.45s ease ${i * 0.06}s`;
          setTimeout(() => {
            el.style.opacity = "1";
            el.style.transform = "translateY(0)";
          }, 40);
        });
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });

  document.querySelectorAll(".section").forEach(s => revealObserver.observe(s));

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
