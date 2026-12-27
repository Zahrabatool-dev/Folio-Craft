'use strict';

// ── Existing Portfolio Load (Edit mode) ──
(async function() {
  const currentId  = localStorage.getItem('currentPortfolioId');

  if (!currentId || !window.FolioAPI || !window.FolioAPI.isLoggedIn()) return;

  try {
    // Cookie auth via FolioAPI: refreshes once on 401, then login redirect.
    const data = await window.FolioAPI.apiFetch(
      '/portfolio/' + encodeURIComponent(currentId));

    if (data.portfolio) {
      localStorage.setItem('portfolioData', JSON.stringify(data.portfolio));

      // Form fields fill karo
      const form = document.getElementById('portfolioForm');
      if (form) {
        const p = data.portfolio;
        const fields = [
          'fullname','title','bio','location','email',
          'phone','description','skills_summary',
          'linkedin','github_social','instagram'
        ];
        fields.forEach(key => {
          const input = form.querySelector(`[name="${key}"]`);
          if (input && p[key]) input.value = p[key];
        });
      }

      // Model update karo
      Object.assign(model, data.portfolio);
      model = ensureModel(model);

      if (data.portfolio.selectedTemplate) {
        selectedTemplate = data.portfolio.selectedTemplate;
        localStorage.setItem('selectedTemplate', selectedTemplate);
        markTemplate();
      }
      renderSkills();
      renderProjects();
      renderExperience();
      renderEducation();
    }
  } catch(e) {
    console.warn('Portfolio load error:', e.message);
  }
})();

/*
   0.  PARTICLES  (background) */
(function () {
  const canvas = document.getElementById('particleCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let pts = [];
  let W, H;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function getColor() {
    const dark = document.body.classList.contains('dark');
    return Math.random() > .5
      ? (dark ? 'rgba(123,110,246,.28)' : 'rgba(91,77,232,.24)')
      : (dark ? 'rgba(52,209,191,.22)'  : 'rgba(11,168,154,.2)');
  }

  class Dot {
    constructor() { this.init(); }
    init() {
      this.x  = Math.random() * W;
      this.y  = Math.random() * H;
      this.r  = Math.random() * 1.5 + .3;
      this.vx = (Math.random() - .5) * .38;
      this.vy = (Math.random() - .5) * .38;
      this.c  = getColor();
    }
    step() {
      this.x += this.vx; this.y += this.vy;
      if (this.x < 0 || this.x > W) this.vx *= -1;
      if (this.y < 0 || this.y > H) this.vy *= -1;
    }
    draw() {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fillStyle = this.c;
      ctx.fill();
    }
  }

  function init() { pts = Array.from({ length: 80 }, () => new Dot()); }

  function frame() {
    ctx.clearRect(0, 0, W, H);
    pts.forEach(p => { p.step(); p.draw(); });
    requestAnimationFrame(frame);
  }

  resize(); init(); frame();
  window.addEventListener('resize', () => { resize(); init(); });
})();

/* 1.  THEME */
const THEME_KEY = 'fc_theme';

function applyTheme(t) {
  document.body.classList.remove('light', 'dark');
  document.body.classList.add(t);
  localStorage.setItem(THEME_KEY, t);
}

window.toggleTheme = () => applyTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
document.getElementById('themeBtn')?.addEventListener('click', window.toggleTheme);

const savedTheme = localStorage.getItem(THEME_KEY);
if (savedTheme === 'light' || savedTheme === 'dark') applyTheme(savedTheme);

/* 2.  DATA MODEL */
const STORE = 'portfolioData';

function getPortfolio()  { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } }
function setPortfolio(d) {
  try { localStorage.setItem(STORE, JSON.stringify(d)); return true; }
  catch {
    toast('Browser storage is full. Please use smaller images.');
    return false;
  }
}

function ensureModel(d) {
  d.skills     = Array.isArray(d.skills)     ? d.skills     : [];
  d.projects   = Array.isArray(d.projects)   ? d.projects   : [];
  d.experience = Array.isArray(d.experience) ? d.experience : [];
  d.education  = Array.isArray(d.education)  ? d.education  : [];
  d.selectedTemplate = d.selectedTemplate || localStorage.getItem('selectedTemplate') || 'modern-dark';
  return d;
}

let model = ensureModel(getPortfolio());

/* 3.  UTILITIES */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'
  }[c]));
}

function safeUrl(v) {
  if (!v || typeof v !== 'string') return '';
  const t = v.trim();
  if (!t) return '';
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t);
    return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '';
  } catch { return ''; }
}
const clampLevel = (v) => Math.min(100, Math.max(0, Number(v) || 0));
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB per image
function checkImageFile(file) {
  if (!file) return true;
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) {
    toast('Please choose a PNG, JPG, WebP or GIF image.');
    return false;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    toast('Image is too large (max 2 MB). Please compress it first.');
    return false;
  }
  return true;
}

function fileToBase64(file) {
  return new Promise(res => {
    if (!file) return res('');
    const r = new FileReader();
    r.onload  = () => res(String(r.result || ''));
    r.onerror = () => res('');
    r.readAsDataURL(file);
  });
}

/* Image storage: logged-in users upload to Cloudinary via the backend and
   store the returned URL in the same profile_base64 / image_base64 fields
   (templates use them directly as <img src>). Any failure — including 501
   CLOUDINARY_NOT_CONFIGURED — and guests fall back to the base64 data URL.
   Size/type validation (checkImageFile) happens before this is called. */
async function uploadImageOrBase64(dataUrl, kind) {
  if (!dataUrl || !window.FolioAPI || !window.FolioAPI.isLoggedIn()) {
    return dataUrl || '';
  }
  try {
    const data = await window.FolioAPI.uploadImage(dataUrl, kind);
    return (data && data.url) || dataUrl;
  } catch (e) {
    // err.code === 'CLOUDINARY_NOT_CONFIGURED' (501) or any other failure:
    // keep the image as base64 exactly like before Phase 2.
    return dataUrl;
  }
}

async function fileToStoredImage(file, kind) {
  return uploadImageOrBase64(await fileToBase64(file), kind);
}

/* toast */
function toast(msg, type = 'error') {
  const area = document.getElementById('toastArea');
  if (!area) return;
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.textContent = msg;
  area.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

/* 4.  WIZARD  —  STEP NAVIGATION */
const steps   = Array.from(document.querySelectorAll('.wizard-step'));
const dots    = Array.from(document.querySelectorAll('.step-dot'));
const fillEl  = document.getElementById('progressFill');
const trackEl = document.getElementById('progressBar');

let currentStep = 0;

function showStep(idx) {
  steps.forEach((s, i) => {
    s.classList.toggle('active', i === idx);
  });

  dots.forEach((d, i) => {
    d.classList.remove('active', 'completed');
    if (i < idx) d.classList.add('completed');
    if (i === idx) d.classList.add('active');
  });

  const pct = (idx / (steps.length - 1)) * 100;
  if (fillEl) { fillEl.style.width = pct + '%'; }
  if (trackEl) { trackEl.setAttribute('aria-valuenow', Math.round(pct)); }

  // scroll wizard wrap into view smoothly
  document.querySelector('.wizard-wrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  currentStep = idx;
}

showStep(0);

/* next / prev buttons */
document.querySelectorAll('.next-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    // basic validation on step 0
    if (currentStep === 0) {
      const name  = document.querySelector('input[name="fullname"]')?.value?.trim();
      const title = document.querySelector('input[name="title"]')?.value?.trim();
      const email = document.querySelector('input[name="email"]')?.value?.trim();
      if (!name)  { toast('Full Name is required');          return; }
      if (!title) { toast('Professional Title is required'); return; }
      if (email && !/^\S+@\S+\.\S+$/.test(email)) {
        toast('Please enter a valid email address'); return;
      }
    }
    if (currentStep < steps.length - 1) showStep(currentStep + 1);
  });
});

document.querySelectorAll('.prev-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (currentStep > 0) showStep(currentStep - 1);
  });
});

/* 5.  PROFILE PHOTO PREVIEW */
const profileFile    = document.getElementById('profileFile');
const profilePreview = document.getElementById('profilePreview');
const profileName    = document.getElementById('profileName');

profileFile?.addEventListener('change', () => {
  const file = profileFile.files?.[0];
  if (!file || !profilePreview) return;
  if (!checkImageFile(file)) { profileFile.value = ''; return; }
  profilePreview.src = URL.createObjectURL(file);
  profilePreview.hidden = false;
  document.querySelector('.file-ui')?.setAttribute('hidden', '');
  if (profileName) profileName.textContent = file.name;
});

/* 6.  RENDER HELPERS */
function rmBtn(attr, idx) {
  return `<button class="rm-btn" data-rm="${attr}" data-idx="${idx}" aria-label="Remove">✕</button>`;
}

function editBtn(attr, idx) {
  return `<button type="button" class="edit-btn" data-edit="${attr}" data-idx="${idx}" aria-label="Edit">✎</button>`;
}

function renderSkills() {
  const el = document.getElementById('skillsList');
  if (!el) return;
  if (!model.skills.length) { el.innerHTML = ''; return; }

  el.innerHTML = model.skills.map((s, i) => `
    <div class="skill-card">
      <div class="skill-head">
        <span class="skill-name">${esc(s.name)}</span>
        <span class="skill-level">${clampLevel(s.level)}%</span>
        ${rmBtn('skill', i)}
      </div>
      <div class="skill-bar">
        <div class="skill-progress" style="width:${clampLevel(s.level)}%"></div>
      </div>
      <div class="skill-footer">
        <span class="skill-category">${esc(s.category)}</span>
      </div>
    </div>
  `).join('');
}

function renderProjects() {
  const el = document.getElementById('projectsList');
  if (!el) return;
  if (!model.projects.length) { el.innerHTML = ''; return; }

  el.innerHTML = model.projects.map((p, i) => `
    <div class="project-card">
      ${p.image_base64 ? `
        <div class="project-img">
          <img src="${esc(p.image_base64)}" alt="${esc(p.title)}" loading="lazy"/>
          <button type="button" class="img-rm-btn" data-rm-img="project" data-idx="${i}" aria-label="Delete image">✕</button>
        </div>` : ''}
      <div class="project-body">
        <div class="project-head">
          <h4>${esc(p.title)}</h4>
          <div class="project-actions">
            ${editBtn('project', i)}
            ${rmBtn('project', i)}
          </div>
        </div>
        <p>${esc(p.description || '')}</p>
        <div class="project-tech">${(p.tech || []).map(t => `<span>${esc(t)}</span>`).join('')}</div>
        <div class="project-links">
          ${safeUrl(p.github) ? `<a href="${esc(safeUrl(p.github))}" target="_blank" rel="noopener">GitHub ↗</a>` : ''}
          ${safeUrl(p.live)   ? `<a href="${esc(safeUrl(p.live))}"   target="_blank" rel="noopener">Live ↗</a>`   : ''}
        </div>
      </div>
    </div>
  `).join('');
}

function renderExperience() {
  const el = document.getElementById('experienceList');
  if (!el) return;
  if (!model.experience.length) { el.innerHTML = ''; return; }

  el.innerHTML = model.experience.map((e, i) => `
    <div class="experience-card">
      <div class="experience-head">
        <div>
          <h4>${esc(e.jobTitle)}</h4>
          <div class="experience-company">${esc(e.company)}</div>
        </div>
        ${rmBtn('exp', i)}
      </div>
      <p class="experience-desc">${esc(e.description || '')}</p>
    </div>
  `).join('');
}

function renderEducation() {
  const el = document.getElementById('educationList');
  if (!el) return;
  if (!model.education.length) { el.innerHTML = ''; return; }

  el.innerHTML = model.education.map((e, i) => `
    <div class="education-card">
      <div class="education-head">
        <div>
          <h4>${esc(e.degree)}</h4>
          <div class="experience-company">${esc(e.institute)}</div>
        </div>
        ${rmBtn('edu', i)}
      </div>
      <p class="experience-desc">${esc(e.field || '')}</p>
    </div>
  `).join('');
}

/* initial render */
renderSkills(); renderProjects(); renderExperience(); renderEducation();

/* 7.  ADD HANDLERS */
document.getElementById('addSkillBtn')?.addEventListener('click', () => {
  const name     = document.getElementById('skillName')?.value?.trim();
  const level    = Math.min(100, Math.max(0, Number(document.getElementById('skillLevel')?.value || 0)));
  const category = document.getElementById('skillCategory')?.value || 'Frontend';
  if (!name) { toast('Enter a skill name'); return; }

  model.skills.push({ name, level, category });
  setPortfolio(model);
  document.getElementById('skillName').value  = '';
  document.getElementById('skillLevel').value = '';
  renderSkills();
});

/* project image preview + remove (for the file picker, before saving) */
let pendingProjectImage = ''; // base64 currently staged (kept image on edit, or newly picked file)
const projectImageInput      = document.getElementById('projectImage');
const projectImagePreviewWrap= document.getElementById('projectImagePreviewWrap');
const projectImagePreview    = document.getElementById('projectImagePreview');

function showProjectImagePreview(src) {
  pendingProjectImage = src || '';
  if (!projectImagePreviewWrap || !projectImagePreview) return;
  if (pendingProjectImage) {
    projectImagePreview.src = pendingProjectImage;
    projectImagePreviewWrap.hidden = false;
  } else {
    projectImagePreview.src = '';
    projectImagePreviewWrap.hidden = true;
  }
}

projectImageInput?.addEventListener('change', async () => {
  const file = projectImageInput.files?.[0] || null;
  if (!file) return;
  if (!checkImageFile(file)) { projectImageInput.value = ''; return; }
  const b64 = await fileToBase64(file);
  showProjectImagePreview(b64);
});

document.getElementById('removeProjectImageBtn')?.addEventListener('click', () => {
  if (projectImageInput) projectImageInput.value = '';
  showProjectImagePreview('');
});

/* add / update project */
let editingProjectIndex = null; // null = adding new, otherwise index being edited

function resetProjectForm() {
  ['projectTitle','projectDescription','projectTech','projectGithub','projectLive'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  if (projectImageInput) projectImageInput.value = '';
  showProjectImagePreview('');
  editingProjectIndex = null;
  const addBtn = document.getElementById('addProjectBtn');
  if (addBtn) addBtn.textContent = '+ Add project';
  const cancelBtn = document.getElementById('cancelProjectEditBtn');
  if (cancelBtn) cancelBtn.hidden = true;
}

document.getElementById('addProjectBtn')?.addEventListener('click', async () => {
  const title = document.getElementById('projectTitle')?.value?.trim();
  if (!title) { toast('Enter a project title'); return; }

  const description  = document.getElementById('projectDescription')?.value?.trim();
  const techRaw      = document.getElementById('projectTech')?.value?.trim();
  const github       = document.getElementById('projectGithub')?.value?.trim();
  const live         = document.getElementById('projectLive')?.value?.trim();
  const imgFile      = projectImageInput?.files?.[0] || null;
  if (imgFile && !checkImageFile(imgFile)) return;
  // if a new file was picked upload/store it, else keep whatever is staged (existing image on edit, or '' if removed)
  const image_base64 = imgFile
    ? await fileToStoredImage(imgFile, 'project')
    : pendingProjectImage;
  const tech          = techRaw ? techRaw.split(',').map(t => t.trim()).filter(Boolean) : [];

  if ((github && !safeUrl(github)) || (live && !safeUrl(live))) {
    toast('Project links must be valid http(s) URLs'); return;
  }
  const projectData = { title, description, tech,
    github: safeUrl(github), live: safeUrl(live), image_base64 };

  if (editingProjectIndex !== null) {
    model.projects[editingProjectIndex] = projectData;
    toast('Project updated', 'success');
  } else {
    model.projects.push(projectData);
  }
  setPortfolio(model);
  resetProjectForm();
  renderProjects();
});

document.getElementById('cancelProjectEditBtn')?.addEventListener('click', () => {
  resetProjectForm();
});

document.getElementById('addExperienceBtn')?.addEventListener('click', () => {
  const jobTitle    = document.getElementById('jobTitle')?.value?.trim();
  const company     = document.getElementById('companyName')?.value?.trim();
  const description = document.getElementById('jobDesc')?.value?.trim();
  if (!jobTitle || !company) { toast('Job title and company are required'); return; }

  model.experience.push({ jobTitle, company, description });
  setPortfolio(model);
  ['jobTitle','companyName','jobDesc'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  renderExperience();
});

document.getElementById('addEducationBtn')?.addEventListener('click', () => {
  const degree    = document.getElementById('degree')?.value?.trim();
  const institute = document.getElementById('institute')?.value?.trim();
  const field     = document.getElementById('field')?.value?.trim();
  if (!degree || !institute) { toast('Degree and institute are required'); return; }

  model.education.push({ degree, institute, field });
  setPortfolio(model);
  ['degree','institute','field'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  renderEducation();
});

/* 8.  REMOVE  (event delegation) */
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-rm]');
  if (!btn) return;
  const { rm, idx } = btn.dataset;
  const i = Number(idx);

  if (rm === 'skill')   { model.skills.splice(i,1);     setPortfolio(model); renderSkills(); }
  if (rm === 'project') {
    model.projects.splice(i,1);   setPortfolio(model); renderProjects();
    if (editingProjectIndex === i) resetProjectForm();
  }
  if (rm === 'exp')     { model.experience.splice(i,1); setPortfolio(model); renderExperience(); }
  if (rm === 'edu')     { model.education.splice(i,1);  setPortfolio(model); renderEducation(); }
});

/* 8b.  DELETE JUST THE IMAGE from an already-added project card */
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-rm-img]');
  if (!btn) return;
  const { rmImg, idx } = btn.dataset;
  const i = Number(idx);

  if (rmImg === 'project' && model.projects[i]) {
    model.projects[i].image_base64 = '';
    setPortfolio(model);
    renderProjects();
    if (editingProjectIndex === i) showProjectImagePreview('');
    toast('Image removed', 'success');
  }
});

/* 8c.  EDIT a project — load its data back into the form */
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-edit]');
  if (!btn) return;
  const { edit, idx } = btn.dataset;
  const i = Number(idx);

  if (edit === 'project' && model.projects[i]) {
    const p = model.projects[i];
    editingProjectIndex = i;

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
    set('projectTitle', p.title);
    set('projectDescription', p.description);
    set('projectTech', (p.tech || []).join(', '));
    set('projectGithub', p.github);
    set('projectLive', p.live);
    if (projectImageInput) projectImageInput.value = '';
    showProjectImagePreview(p.image_base64 || '');

    const addBtn = document.getElementById('addProjectBtn');
    if (addBtn) addBtn.textContent = 'Update project';
    const cancelBtn = document.getElementById('cancelProjectEditBtn');
    if (cancelBtn) cancelBtn.hidden = false;

    document.getElementById('projectTitle')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
});

/* 9.  TEMPLATE SELECTION */
let selectedTemplate = model.selectedTemplate || 'modern-dark';

function markTemplate() {
  document.querySelectorAll('.tpl-card').forEach(card => {
    const sel = card.dataset.template === selectedTemplate;
    card.setAttribute('aria-checked', sel ? 'true' : 'false');
  });
}

document.querySelectorAll('.tpl-card').forEach(card => {
  function select() {
    selectedTemplate = card.dataset.template;
    model.selectedTemplate = selectedTemplate;
    localStorage.setItem('selectedTemplate', selectedTemplate);
    setPortfolio(model);
    markTemplate();
  }
  card.addEventListener('click', select);
  card.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
  });
});

markTemplate();

/* Prefill step-1/social inputs from saved data so returning users
   don't see blank fields (which Generate would save over their data). */
(function prefillForm() {
  const form = document.getElementById('portfolioForm');
  if (!form) return;
  ['fullname','title','bio','location','email','phone','description',
   'skills_summary','linkedin','github_social','instagram'].forEach((key) => {
    const input = form.querySelector(`[name="${key}"]`);
    if (input && model[key] && !input.value) input.value = model[key];
  });
  if (model.profile_base64 && profilePreview) {
    profilePreview.src = model.profile_base64;
    profilePreview.hidden = false;
  }
})();

/* Template preselection from footer/gallery links: wizard.html?template=terminal */
(function preselectTemplate() {
  const t = new URLSearchParams(window.location.search).get('template');
  const card = t && document.querySelector(`.tpl-card[data-template="${CSS.escape(t)}"]`);
  if (card) {
    selectedTemplate = t;
    model.selectedTemplate = t;
    localStorage.setItem('selectedTemplate', t);
    setPortfolio(model);
    markTemplate();
  }
})();

/* Enter key must not submit/reload the form with data in the URL */
document.getElementById('portfolioForm')?.addEventListener('submit', (e) => e.preventDefault());

/* 10.  FINISH  →  save & redirect */
document.getElementById('finishBtn')?.addEventListener('click', async () => {
  const form = document.getElementById('portfolioForm');
  if (!form) return;

  const fd = new FormData(form);
  fd.forEach((val, key) => {
    if (val instanceof File) return;
    model[key] = typeof val === 'string' ? val.trim() : val;
  });

  model.fullname      = String(model.fullname      || model.fullName || model.name    || '').trim();
  model.title         = String(model.title         || model.profession || model.role  || '').trim();
  model.bio           = String(model.bio           || '').trim();
  model.description   = String(model.description   || model.about  || '').trim();
  model.email         = String(model.email         || '').trim();
  model.linkedin      = String(model.linkedin      || '').trim();
  model.github_social = String(model.github_social || '').trim();
  model.instagram     = String(model.instagram     || '').trim();

  const profileRaw     = document.getElementById('profileFile') || form.querySelector('input[name="profile"]');
  const profileFileObj = profileRaw?.files?.[0] || null;
  if (profileFileObj) {
    if (!checkImageFile(profileFileObj)) { showStep(0); return; }
    model.profile_base64 = await fileToStoredImage(profileFileObj, 'profile');
  } else {
    model.profile_base64 = model.profile_base64 || '';
  }

  // Migrate any remaining base64 images (e.g. added as a guest, or before
  // Cloudinary was configured) to hosted URLs when logged in. Failures
  // keep the base64, so this never blocks Generate.
  if (window.FolioAPI && window.FolioAPI.isLoggedIn()) {
    if (typeof model.profile_base64 === 'string' &&
        model.profile_base64.startsWith('data:')) {
      model.profile_base64 =
        await uploadImageOrBase64(model.profile_base64, 'profile');
    }
    for (const proj of (Array.isArray(model.projects) ? model.projects : [])) {
      if (proj && typeof proj.image_base64 === 'string' &&
          proj.image_base64.startsWith('data:')) {
        proj.image_base64 =
          await uploadImageOrBase64(proj.image_base64, 'project');
      }
    }
  }

  model.skills     = Array.isArray(model.skills)     ? model.skills     : [];
  model.projects   = Array.isArray(model.projects)   ? model.projects   : [];
  model.experience = Array.isArray(model.experience) ? model.experience : [];
  model.education  = Array.isArray(model.education)  ? model.education  : [];

  model.selectedTemplate = selectedTemplate || localStorage.getItem('selectedTemplate') || 'modern-dark';

  if (!model.fullname) { toast('Full Name is required (Step 1)'); showStep(0); return; }
  if (!model.title)    { toast('Professional Title is required (Step 1)'); showStep(0); return; }
  if (model.email && !/^\S+@\S+\.\S+$/.test(model.email)) {
    toast('Please enter a valid email address (Step 1)'); showStep(0); return;
  }
  ['linkedin', 'github_social', 'instagram'].forEach((k) => {
    if (model[k]) model[k] = safeUrl(model[k]);
  });

  const isEmpty = !model.skills.length && !model.projects.length &&
    !model.experience.length && !model.education.length && !model.bio;
  if (isEmpty) {
    const proceed = await showConfirmModal(
      'Your portfolio has no skills, projects, experience or bio yet. Generate it anyway?',
      'Generate');
    if (!proceed) return;
  }

  if (!setPortfolio(model)) return;

  // ── Backend Save ── (cookie auth via FolioAPI.apiFetch: refresh-on-401,
  // server error message + err.code preserved for the toast below)
  let currentId = localStorage.getItem('currentPortfolioId');

  function apiCall(path, method, body) {
    return window.FolioAPI.apiFetch(path, {
      method,
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  if (window.FolioAPI && window.FolioAPI.isLoggedIn()) {
    try {
      if (!currentId) {
        const createData = await apiCall('/portfolio/create', 'POST', {
          portfolioName: (model.fullname || 'My') + "'s Portfolio",
        });
        currentId = createData.portfolio && createData.portfolio._id;
        if (!currentId) throw new Error('Could not create portfolio on server.');
        localStorage.setItem('currentPortfolioId', currentId);
      }
      await apiCall(`/portfolio/${currentId}`, 'PUT', model);
    } catch (e) {
      // Do NOT pretend it saved: stay here so the user can retry.
      toast('Cloud save failed: ' + e.message + ' Your work is saved in this browser; please try Generate again.', 'error');
      return;
    }
  } else {
    // Guest finished one portfolio (FAQ promise) - only now count it as used.
    localStorage.setItem('fc_guest_used', 'true');
  }

  toast('Saving your portfolio...', 'success');
  setTimeout(() => { window.location.href = './preview.html'; }, 800);
});
/* ---- MULTIPLE PORTFOLIOS ---- */
(async function() {
  if (!window.FolioAPI || !window.FolioAPI.isLoggedIn()) return;

  const selector    = document.getElementById('portfolioSelector');
  const list        = document.getElementById('portfolioList');
  const addBtn      = document.getElementById('addPortfolioBtn');

  if (!selector) return;

  // Selector dikhao
  selector.style.display = 'block';

  // Portfolios load karo
  async function loadPortfolios() {
    try {
      const portfolios = await window.FolioAPI.getAllPortfolios();
      const currentId  = localStorage.getItem('currentPortfolioId');

      list.innerHTML = portfolios.map(p => `
        <div class="ps-item ${p._id === currentId ? 'active' : ''}"
             data-id="${esc(p._id)}">
          <span>${esc(p.portfolioName || 'My Portfolio')}</span>
          <button class="ps-item-delete" data-id="${esc(p._id)}" title="Delete">✕</button>
        </div>
      `).join('');

      // Portfolio select karo
      list.querySelectorAll('.ps-item').forEach(item => {
        item.addEventListener('click', async function(e) {
          if (e.target.classList.contains('ps-item-delete')) return;

          const id = this.dataset.id;
          await window.FolioAPI.loadPortfolioById(id);

          // Active class update karo
          list.querySelectorAll('.ps-item').forEach(i => i.classList.remove('active'));
          this.classList.add('active');

          // Page reload karo naya data load karne ke liye
          window.location.reload();
        });
      });

      // Delete buttons
      list.querySelectorAll('.ps-item-delete').forEach(btn => {
        btn.addEventListener('click', async function(e) {
          e.stopPropagation();
         const confirmed = await showConfirmModal('Delete this portfolio? This cannot be undone.', 'Delete');
if (!confirmed) return;

          const id = this.dataset.id;
          await window.FolioAPI.deletePortfolio(id);
          if (localStorage.getItem('currentPortfolioId') === id) {
            localStorage.removeItem('currentPortfolioId');
          }
          await loadPortfolios();
        });
      });

    } catch(err) {
      console.warn('Portfolios load error:', err.message);
    }
  }

  // Naya portfolio banao
  addBtn?.addEventListener('click', async function() {
  const name = await showInputModal('Enter portfolio name', 'My Portfolio');
  if (name === null) return;
    try {
      const portfolio = await window.FolioAPI.createPortfolio(name);
      localStorage.setItem('currentPortfolioId', portfolio._id);
      localStorage.setItem('portfolioData', JSON.stringify(portfolio));
      window.location.reload();
    } catch(err) {
      alert(err.message);
    }
  });

  await loadPortfolios();
})();