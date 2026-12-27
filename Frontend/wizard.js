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
      if (currentStep === steps.length - 1 &&
          typeof refreshTemplatePreviews === 'function') {
        refreshTemplatePreviews();
      }
      if (typeof syncCustomizationUI === 'function') syncCustomizationUI();
      if (typeof refreshAutosaveStatus === 'function') refreshAutosaveStatus();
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
  try {
    localStorage.setItem(STORE, JSON.stringify(d));
    // Phase 3 autosave: every local draft save updates the status line
    // and (for an existing cloud portfolio) schedules a debounced PUT.
    if (typeof onLocalDraftSaved === 'function') onLocalDraftSaved();
    return true;
  }
  catch {
    toast('Browser storage is full. Please use smaller images.');
    return false;
  }
}

const CUSTOM_FONTS = ['default','inter','poppins','roboto','montserrat',
  'playfair','jetbrains-mono'];
const CUSTOM_SECTIONS = ['about','skills','projects','experience',
  'education','contact'];

// Normalise model.customization to the Phase 3 contract. Existing
// portfolios without it get defaults that leave the template unchanged
// (no accent override, template font, every section shown).
function normalizeCustomization(c) {
  const src = (c && typeof c === 'object') ? c : {};
  const sections = {};
  CUSTOM_SECTIONS.forEach((k) => {
    sections[k] = !(src.sections && src.sections[k] === false);
  });
  return {
    accentColor: /^#[0-9a-fA-F]{6}$/.test(src.accentColor || '')
      ? src.accentColor.toLowerCase() : '',
    fontFamily: CUSTOM_FONTS.includes(src.fontFamily)
      ? src.fontFamily : 'default',
    sections
  };
}

function ensureModel(d) {
  d.skills     = Array.isArray(d.skills)     ? d.skills     : [];
  d.projects   = Array.isArray(d.projects)   ? d.projects   : [];
  d.experience = Array.isArray(d.experience) ? d.experience : [];
  d.education  = Array.isArray(d.education)  ? d.education  : [];
  d.customization = normalizeCustomization(d.customization);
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
  // Phase 3: moving between steps flushes a pending cloud autosave and
  // refreshes the customization mini-preview (name may have just changed).
  if (typeof flushAutosave === 'function') flushAutosave();
  if (typeof phase3Ready !== 'undefined' && phase3Ready &&
      typeof syncCustomizationUI === 'function') syncCustomizationUI();
  if (idx === steps.length - 1 &&
      typeof refreshTemplatePreviews === 'function') {
    refreshTemplatePreviews();
  }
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

// Phase 3 reorder: drag handle (HTML5 drag) + keyboard up/down buttons.
function reorderControls(list, idx, total, label) {
  const name = esc(label || (list === 'skills' ? 'skill' : 'project'));
  return `<span class="reorder-controls">
    <span class="drag-handle" data-drag-handle title="Drag to reorder" aria-hidden="true">⠿</span>
    <button type="button" class="move-btn" data-move="${list}:up" data-idx="${idx}"
      aria-label="Move ${name} up" ${idx === 0 ? 'disabled' : ''}>↑</button>
    <button type="button" class="move-btn" data-move="${list}:down" data-idx="${idx}"
      aria-label="Move ${name} down" ${idx === total - 1 ? 'disabled' : ''}>↓</button>
  </span>`;
}

function editBtn(attr, idx) {
  return `<button type="button" class="edit-btn" data-edit="${attr}" data-idx="${idx}" aria-label="Edit">✎</button>`;
}

const SKILL_CATEGORIES = ['Frontend','Backend','Design','DevOps','Mobile','Other'];
function renderSkills() {
  const el = document.getElementById('skillsList');
  if (!el) return;
  if (!model.skills.length) { el.innerHTML = ''; return; }

  el.innerHTML = model.skills.map((s, i) => {
    const lvl = clampLevel(s.level);
    const cats = SKILL_CATEGORIES.includes(s.category) ? SKILL_CATEGORIES : [s.category, ...SKILL_CATEGORIES];
    return `
    <div class="skill-card" data-reorder="skills" data-idx="${i}">
      <div class="skill-head">
        ${reorderControls('skills', i, model.skills.length, s.name)}
        <input type="text" class="skill-name-input" data-skill-field="name" data-idx="${i}"
          value="${esc(s.name)}" aria-label="Skill name" placeholder="Skill name"/>
        <span class="skill-level" data-skill-level-label="${i}">${lvl}%</span>
        ${rmBtn('skill', i)}
      </div>
      <div class="skill-bar">
        <div class="skill-progress" data-skill-bar="${i}" style="width:${lvl}%"></div>
      </div>
      <div class="skill-edit-row">
        <input type="range" min="0" max="100" step="1" value="${lvl}"
          data-skill-field="levelRange" data-idx="${i}" aria-label="Skill level slider"/>
        <label class="skill-level-num"><input type="number" min="0" max="100" value="${lvl}"
          data-skill-field="levelNum" data-idx="${i}" aria-label="Skill level percent"/>%</label>
        <select data-skill-field="category" data-idx="${i}" aria-label="Skill category">
          ${cats.map(c => `<option value="${esc(c)}" ${c === s.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
      </div>
    </div>`;
  }).join('');
}

/* Inline skill editing: name / level (slider+number synced) / category.
   Updates model + autosave without re-rendering (keeps focus while typing). */
document.addEventListener('input', e => {
  const input = e.target.closest('[data-skill-field]');
  if (!input) return;
  const i = Number(input.dataset.idx);
  const skill = model.skills[i];
  if (!skill) return;
  const field = input.dataset.skillField;
  if (field === 'name') skill.name = input.value;
  if (field === 'category') skill.category = input.value;
  if (field === 'levelRange' || field === 'levelNum') {
    skill.level = clampLevel(input.value);
    const card = input.closest('.skill-card');
    if (card) {
      card.querySelector('[data-skill-field="levelRange"]').value = skill.level;
      card.querySelector('[data-skill-field="levelNum"]').value = skill.level;
      const bar = card.querySelector(`[data-skill-bar="${i}"]`);
      if (bar) bar.style.width = skill.level + '%';
      const label = card.querySelector(`[data-skill-level-label="${i}"]`);
      if (label) label.textContent = skill.level + '%';
    }
  }
  setPortfolio(model);
});
document.addEventListener('change', e => {
  const input = e.target.closest('[data-skill-field="category"]');
  if (!input) return;
  const skill = model.skills[Number(input.dataset.idx)];
  if (skill) { skill.category = input.value; setPortfolio(model); }
});

function renderProjects() {
  const el = document.getElementById('projectsList');
  if (!el) return;
  if (!model.projects.length) { el.innerHTML = ''; return; }

  el.innerHTML = model.projects.map((p, i) => `
    <div class="project-card" data-reorder="projects" data-idx="${i}">
      ${p.image_base64 ? `
        <div class="project-img">
          <img src="${esc(p.image_base64)}" alt="${esc(p.title)}" loading="lazy"/>
          <button type="button" class="img-rm-btn" data-rm-img="project" data-idx="${i}" aria-label="Delete image">✕</button>
        </div>` : ''}
      <div class="project-body">
        <div class="project-head">
          ${reorderControls('projects', i, model.projects.length, p.title)}
          <h4>${esc(p.title)}</h4>
          <div class="project-actions">
            ${editBtn('project', i)}
            ${rmBtn('project', i)}
          </div>
        </div>
        <p>${esc(p.description || '')}</p>
        <div class="project-tech">${(p.tech || []).map(t => `<span>${esc(t)}</span>`).join('')}</div>
        <div class="project-links">
          ${safeUrl(p.github) ? `<a href="${esc(safeUrl(p.github))}" target="_blank" rel="noopener" draggable="false">GitHub ↗</a>` : ''}
          ${safeUrl(p.live)   ? `<a href="${esc(safeUrl(p.live))}"   target="_blank" rel="noopener" draggable="false">Live ↗</a>`   : ''}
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
        <span class="card-actions">${editBtn('exp', i)}${rmBtn('exp', i)}</span>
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
        <span class="card-actions">${editBtn('edu', i)}${rmBtn('edu', i)}</span>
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

let editingExpIndex = null;
document.getElementById('addExperienceBtn')?.addEventListener('click', () => {
  const jobTitle    = document.getElementById('jobTitle')?.value?.trim();
  const company     = document.getElementById('companyName')?.value?.trim();
  const description = document.getElementById('jobDesc')?.value?.trim();
  if (!jobTitle || !company) { toast('Job title and company are required'); return; }

  if (editingExpIndex !== null && model.experience[editingExpIndex]) {
    model.experience[editingExpIndex] = { ...model.experience[editingExpIndex], jobTitle, company, description };
    editingExpIndex = null;
    const b = document.getElementById('addExperienceBtn'); if (b) b.textContent = '+ Add experience';
  } else model.experience.push({ jobTitle, company, description });
  setPortfolio(model);
  ['jobTitle','companyName','jobDesc'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  renderExperience();
});

let editingEduIndex = null;
document.getElementById('addEducationBtn')?.addEventListener('click', () => {
  const degree    = document.getElementById('degree')?.value?.trim();
  const institute = document.getElementById('institute')?.value?.trim();
  const field     = document.getElementById('field')?.value?.trim();
  if (!degree || !institute) { toast('Degree and institute are required'); return; }

  if (editingEduIndex !== null && model.education[editingEduIndex]) {
    model.education[editingEduIndex] = { ...model.education[editingEduIndex], degree, institute, field };
    editingEduIndex = null;
    const b = document.getElementById('addEducationBtn'); if (b) b.textContent = '+ Add education';
  } else model.education.push({ degree, institute, field });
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

  if (edit === 'exp' && model.experience[i]) {
    const e2 = model.experience[i]; editingExpIndex = i;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
    set('jobTitle', e2.jobTitle); set('companyName', e2.company); set('jobDesc', e2.description);
    const b = document.getElementById('addExperienceBtn'); if (b) b.textContent = 'Update experience';
    document.getElementById('jobTitle')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  if (edit === 'edu' && model.education[i]) {
    const e2 = model.education[i]; editingEduIndex = i;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
    set('degree', e2.degree); set('institute', e2.institute); set('field', e2.field);
    const b = document.getElementById('addEducationBtn'); if (b) b.textContent = 'Update education';
    document.getElementById('degree')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
});

/* 9.  TEMPLATE SELECTION + LIVE PREVIEWS
   Step 5 cards contain the real templates in scaled iframes, like the
   gallery. Previews use the user's entered details, with sample content
   only filling gaps. Templates read localStorage on load, so frames load
   one at a time: back up draft -> set preview data -> set src -> on load,
   postMessage the same data and restore the draft -> next frame. */
let selectedTemplate = model.selectedTemplate || 'modern-dark';

const TEMPLATE_PREVIEW_SAMPLE = {
  fullname: 'Ayesha Khan',
  title: 'Full-Stack Developer & UI Designer',
  bio: 'I build clean, fast web experiences and turn ideas into products people love to use.',
  description: 'Full-stack developer with 3+ years of experience shipping production web apps ' +
    'with JavaScript, Node.js and modern CSS. I care about accessible design, measurable ' +
    'performance, and code the next developer will thank me for.',
  skills_summary: 'JavaScript, React, Node.js, MongoDB, UI/UX design and REST APIs.',
  location: 'Lahore, Pakistan',
  email: 'ayesha.khan@example.com',
  phone: '+92 300 1234567',
  linkedin: 'https://www.linkedin.com/in/ayeshakhan',
  github_social: 'https://github.com/ayeshakhan',
  instagram: 'https://www.instagram.com/ayeshakhan',
  skills: [
    { name: 'JavaScript', level: 92, category: 'Languages' },
    { name: 'React', level: 88, category: 'Frontend' },
    { name: 'Node.js', level: 85, category: 'Backend' },
    { name: 'MongoDB', level: 80, category: 'Database' },
    { name: 'UI / UX Design', level: 84, category: 'Design' },
    { name: 'REST APIs', level: 90, category: 'Backend' }
  ],
  projects: [
    {
      title: 'ShopSphere',
      description: 'E-commerce storefront with cart, checkout and an admin dashboard.',
      tech: ['React', 'Node.js', 'MongoDB'],
      github: 'https://github.com/ayeshakhan/shopsphere',
      live: 'https://shopsphere.example.com'
    },
    {
      title: 'TaskFlow',
      description: 'Real-time team task board with drag-and-drop, labels and activity history.',
      tech: ['JavaScript', 'Express', 'WebSockets'],
      github: 'https://github.com/ayeshakhan/taskflow',
      live: 'https://taskflow.example.com'
    },
    {
      title: 'WeatherNow',
      description: 'Location-aware weather app with hourly forecasts and offline caching.',
      tech: ['JavaScript', 'REST API', 'CSS'],
      github: 'https://github.com/ayeshakhan/weathernow',
      live: 'https://weathernow.example.com'
    }
  ],
  experience: [
    {
      jobTitle: 'Senior Full-Stack Developer',
      company: 'TechNova Studio',
      description: 'Lead developer for client web platforms and the deployment pipeline.'
    },
    {
      jobTitle: 'Frontend Developer',
      company: 'PixelWorks',
      description: 'Built responsive marketing sites and design systems for client projects.'
    }
  ],
  education: [
    {
      degree: 'BS Computer Science',
      institute: 'University of the Punjab',
      field: 'Computer Science'
    }
  ]
};

function previewImageValue(value) {
  const image = typeof value === 'string' ? value : '';
  // A multi-megabyte base64 photo would make every preview payload huge.
  // Hosted URLs and modest data URLs still show the user's own image.
  return image.startsWith('data:') && image.length > 250000 ? '' : image;
}

function buildTemplatePreviewData(templateId) {
  if (typeof syncFormToModel === 'function') {
    try { syncFormToModel(); } catch { /* form fields not ready yet */ }
  }
  const data = { ...TEMPLATE_PREVIEW_SAMPLE, ...model };
  ['fullname', 'title', 'bio', 'description', 'skills_summary', 'location',
    'email', 'phone', 'linkedin', 'github_social', 'instagram']
    .forEach((key) => {
      if (!String(data[key] || '').trim()) data[key] = TEMPLATE_PREVIEW_SAMPLE[key];
    });
  ['skills', 'projects', 'experience', 'education'].forEach((key) => {
    if (!Array.isArray(data[key]) || !data[key].length) {
      data[key] = TEMPLATE_PREVIEW_SAMPLE[key];
    }
  });
  data.projects = data.projects.map((project) => ({
    ...project,
    image_base64: previewImageValue(project && project.image_base64)
  }));
  data.profile_base64 = previewImageValue(model.profile_base64);
  data.customization = normalizeCustomization(model.customization);
  data.selectedTemplate = templateId;
  return data;
}

function templatePreviewSignature() {
  const data = buildTemplatePreviewData('');
  delete data.selectedTemplate;
  return JSON.stringify(data);
}

const templatePreviewFrames = Array.from(
  document.querySelectorAll('.tpl-preview-frame[data-src]'));
const templatePreviewQueue = [];
let templatePreviewLoading = false;
let templatePreviewSignatureLoaded = '';
let templatePreviewGeneration = 0;
let templatePreviewRefreshTimer = null;

function enqueueTemplatePreview(frame) {
  if (!frame || frame.dataset.loaded || frame.dataset.queued) return;
  frame.dataset.queued = '1';
  templatePreviewQueue.push(frame);
  loadNextTemplatePreview();
}

function loadNextTemplatePreview() {
  if (templatePreviewLoading) return;
  const frame = templatePreviewQueue.shift();
  if (!frame) return;
  templatePreviewLoading = true;
  const generation = templatePreviewGeneration;
  const previewData = buildTemplatePreviewData(frame.dataset.template);
  const previewJson = JSON.stringify(previewData);
  const previousDraft = localStorage.getItem(STORE);
  try {
    localStorage.setItem(STORE, previewJson);
  } catch { /* postMessage below still delivers the preview data */ }

  let settled = false;
  const restoreDraft = () => {
    try {
      // If the user saved a real change while this frame loaded, their
      // newer draft wins; only restore over our temporary preview value.
      if (localStorage.getItem(STORE) !== previewJson) return;
      if (previousDraft === null) localStorage.removeItem(STORE);
      else localStorage.setItem(STORE, previousDraft);
    } catch { /* storage blocked */ }
  };
  const finish = () => {
    if (settled) return;
    settled = true;
    try {
      frame.contentWindow.postMessage(
        { type: 'FOLIOCRAFT_DATA', payload: previewData },
        window.location.origin);
    } catch { /* iframe not ready / cross-origin guard */ }
    restoreDraft();
    window.removeEventListener('pagehide', restoreDraft);
    frame.dataset.loaded = generation === templatePreviewGeneration ? '1' : '';
    delete frame.dataset.queued;
    templatePreviewLoading = false;
    if (generation !== templatePreviewGeneration) {
      refreshTemplatePreviews();
    } else {
      loadNextTemplatePreview();
    }
  };

  frame.addEventListener('load', finish, { once: true });
  frame.addEventListener('error', finish, { once: true });
  setTimeout(finish, 8000); // one slow template must not stall the rest
  window.addEventListener('pagehide', restoreDraft);
  frame.src = frame.dataset.src;
}

function refreshTemplatePreviews() {
  if (!templatePreviewFrames.length) return;
  const signature = templatePreviewSignature();
  if (signature === templatePreviewSignatureLoaded) {
    templatePreviewFrames.forEach((frame) => {
      const rect = frame.getBoundingClientRect();
      if (rect.bottom > -600 && rect.top < window.innerHeight + 600) {
        enqueueTemplatePreview(frame);
      }
    });
    return;
  }

  templatePreviewSignatureLoaded = signature;
  templatePreviewGeneration++;
  templatePreviewQueue.length = 0;
  templatePreviewFrames.forEach((frame) => {
    delete frame.dataset.loaded;
    delete frame.dataset.queued;
    frame.removeAttribute('src');
    const rect = frame.getBoundingClientRect();
    if (rect.bottom > -600 && rect.top < window.innerHeight + 600) {
      enqueueTemplatePreview(frame);
    }
  });
}

function scheduleTemplatePreviewRefresh() {
  clearTimeout(templatePreviewRefreshTimer);
  templatePreviewRefreshTimer = setTimeout(refreshTemplatePreviews, 700);
}

if ('IntersectionObserver' in window) {
  const templatePreviewObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) enqueueTemplatePreview(entry.target);
    });
  }, { rootMargin: '600px 0px' });
  templatePreviewFrames.forEach((frame) =>
    templatePreviewObserver.observe(frame));
}

function markTemplate() {
  document.querySelectorAll('.tpl-card').forEach(card => {
    const sel = card.dataset.template === selectedTemplate;
    card.setAttribute('aria-checked', sel ? 'true' : 'false');
    card.tabIndex = sel ? 0 : -1; // roving tabindex, radio-group style
    card.classList.toggle('is-selected', sel);
  });
}

function selectTemplateCard(card, { focus = false } = {}) {
  if (!card) return;
  selectedTemplate = card.dataset.template;
  model.selectedTemplate = selectedTemplate;
  localStorage.setItem('selectedTemplate', selectedTemplate);
  setPortfolio(model);
  markTemplate();
  if (focus) card.focus();
}

const templateCards = Array.from(document.querySelectorAll('.tpl-card'));
templateCards.forEach((card, index) => {
  card.addEventListener('click', () => selectTemplateCard(card));
  card.addEventListener('keydown', e => {
    let nextIndex = null;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      selectTemplateCard(card);
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = (index + 1) % templateCards.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = (index - 1 + templateCards.length) % templateCards.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = templateCards.length - 1;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      selectTemplateCard(templateCards[nextIndex], { focus: true });
    }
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
  // Generate does its own create/PUT below; a debounced autosave firing
  // mid-flight could race it with a stale payload, so cancel it.
  if (typeof cancelAutosave === 'function') cancelAutosave();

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
  model.customization = normalizeCustomization(model.customization);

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
/* ════════════════ PHASE 3 ════════════════
   Import (GitHub/resume), AI improve, customization, drag-drop reorder,
   autosave. `phase3Ready` (var = hoisted) guards hooks that earlier code
   may call before this section runs (setPortfolio during preselection,
   showStep(0) on load). */
var phase3Ready = false;

const isAuthed = () => !!(window.FolioAPI && window.FolioAPI.isLoggedIn());

function setImportStatus(el, msg, opts = {}) {
  if (!el) return;
  el.textContent = '';
  el.classList.toggle('is-error', !!opts.error);
  if (msg) el.appendChild(document.createTextNode(msg));
  if (opts.loginLink) {
    el.appendChild(document.createTextNode(' '));
    const a = document.createElement('a');
    a.href = 'index.html';
    a.textContent = 'Log in / sign up';
    el.appendChild(a);
  }
}

/* ── 5. AUTOSAVE ──
   Guest: local draft only. Logged in WITHOUT a portfolio yet: local draft
   only, honestly labelled — we never create a portfolio just to autosave
   (empty-portfolio hotfix); Generate creates it. Logged in WITH an
   existing portfolio (currentPortfolioId): debounced PUT to that same
   portfolio via the existing save endpoint. */
let autosaveTimer = null;
let autosaveDirty = false;
let autosaveInFlight = false;
let autosaveAgain = false;
let autosaveFailed = false;
let suppressNextCloudAutosave = false;

const FORM_FIELDS = ['fullname','title','bio','location','email','phone',
  'description','skills_summary','linkedin','github_social','instagram'];

function syncFormToModel() {
  const form = document.getElementById('portfolioForm');
  if (!form) return;
  FORM_FIELDS.forEach((key) => {
    const input = form.querySelector(`[name="${key}"]`);
    if (input) model[key] = input.value.trim();
  });
}

function canCloudAutosave() {
  return isAuthed() && !!localStorage.getItem('currentPortfolioId');
}

function setAutosaveStatus(text, isError = false, showRetry = false) {
  const wrap = document.getElementById('autosaveStatus');
  const label = document.getElementById('autosaveText');
  const retry = document.getElementById('autosaveRetry');
  if (label) label.textContent = text;
  if (wrap) wrap.classList.toggle('is-error', isError);
  if (retry) retry.hidden = !showRetry;
}

function refreshAutosaveStatus() {
  if (!phase3Ready || autosaveFailed) return;
  if (canCloudAutosave()) {
    setAutosaveStatus('Cloud autosave on — changes save automatically');
  } else if (isAuthed()) {
    setAutosaveStatus('Draft saves locally ✓ — will save to cloud on Generate');
  } else {
    setAutosaveStatus('Draft saves locally in this browser ✓');
  }
}

function onLocalDraftSaved() {
  if (!phase3Ready) return;
  autosaveDirty = true;
  if (suppressNextCloudAutosave) {
    // Resume-import apply: local draft only, never an automatic server
    // save. The next manual edit / Generate saves as usual.
    suppressNextCloudAutosave = false;
    autosaveDirty = false;
    setAutosaveStatus('Draft saved locally ✓');
    return;
  }
  if (!canCloudAutosave()) {
    setAutosaveStatus(isAuthed()
      ? 'Draft saved locally ✓ — will save to cloud on Generate'
      : 'Draft saved locally ✓');
    return;
  }
  setAutosaveStatus('Unsaved changes…');
  scheduleAutosave(1500);
}

function scheduleAutosave(delay = 1500) {
  if (!phase3Ready) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(runCloudAutosave, delay);
}

function flushAutosave() {
  if (!phase3Ready || !autosaveDirty || !canCloudAutosave()) return;
  clearTimeout(autosaveTimer);
  runCloudAutosave();
}

function cancelAutosave() {
  if (!phase3Ready) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
}

async function runCloudAutosave() {
  if (!phase3Ready || !canCloudAutosave() || !autosaveDirty) return;
  if (autosaveInFlight) { autosaveAgain = true; return; }
  syncFormToModel();
  // Never overwrite the cloud copy with an incomplete draft (e.g. the
  // server copy is still loading, or name/title were cleared).
  if (!String(model.fullname || '').trim() ||
      !String(model.title || '').trim()) {
    setAutosaveStatus('Draft saved locally ✓ — add your name & title for cloud autosave');
    return;
  }
  autosaveInFlight = true;
  autosaveDirty = false;
  setAutosaveStatus('Saving…');
  try {
    model.customization = normalizeCustomization(model.customization);
    model.selectedTemplate = selectedTemplate;
    await window.FolioAPI.savePortfolioById(
      localStorage.getItem('currentPortfolioId'), model);
    autosaveFailed = false;
    const time = new Date().toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit' });
    setAutosaveStatus(`Saved ✓ ${time}`);
  } catch (e) {
    autosaveFailed = true;
    autosaveDirty = true; // retry sends the same draft
    setAutosaveStatus('Save failed — your draft is safe in this browser.',
      true, true);
  } finally {
    autosaveInFlight = false;
    if (autosaveAgain) { autosaveAgain = false; scheduleAutosave(300); }
  }
}

document.getElementById('autosaveRetry')?.addEventListener('click', () => {
  autosaveFailed = false;
  runCloudAutosave();
});

/* Typing in named form fields updates the local draft (debounced) so the
   autosave status is honest even before Add/Generate. Skill/project
   staging inputs have ids, not names, and are intentionally excluded. */
let formInputTimer = null;
document.getElementById('portfolioForm')?.addEventListener('input', (e) => {
  const name = e.target && e.target.name;
  if (!FORM_FIELDS.includes(name)) return;
  model[name] = e.target.value;
  clearTimeout(formInputTimer);
  formInputTimer = setTimeout(() => setPortfolio(model), 500);
});

/* ── 4. DRAG-DROP + KEYBOARD REORDER (skills & projects) ──
   Array order IS display order, so templates/preview/ZIP inherit it. */
function rerenderList(list) {
  if (list === 'skills') renderSkills(); else renderProjects();
}

function moveItem(list, from, to) {
  const arr = model[list];
  if (!Array.isArray(arr) || from === to ||
      from < 0 || to < 0 || from >= arr.length || to >= arr.length) return;
  const [item] = arr.splice(from, 1);
  arr.splice(to, 0, item);
  setPortfolio(model);
  rerenderList(list);
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-move]');
  if (!btn || btn.disabled) return;
  const [list, dir] = btn.dataset.move.split(':');
  const i = Number(btn.dataset.idx);
  moveItem(list, i, dir === 'up' ? i - 1 : i + 1);
});

let dragState = null; // { list, from }
document.addEventListener('pointerdown', (e) => {
  const handle = e.target.closest('[data-drag-handle]');
  if (!handle) return;
  const card = handle.closest('[data-reorder]');
  if (card) card.draggable = true; // drag only starts from the handle
});
document.addEventListener('dragstart', (e) => {
  const card = e.target.closest && e.target.closest('[data-reorder]');
  if (!card) return;
  dragState = { list: card.dataset.reorder, from: Number(card.dataset.idx) };
  card.classList.add('is-dragging');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', String(dragState.from)); }
    catch { /* older browsers */ }
  }
});
document.addEventListener('dragover', (e) => {
  if (!dragState) return;
  const card = e.target.closest && e.target.closest('[data-reorder]');
  if (!card || card.dataset.reorder !== dragState.list) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.drag-over')
    .forEach((el) => el.classList.remove('drag-over'));
  card.classList.add('drag-over');
});
document.addEventListener('drop', (e) => {
  if (!dragState) return;
  const card = e.target.closest && e.target.closest('[data-reorder]');
  if (card && card.dataset.reorder === dragState.list) {
    e.preventDefault();
    moveItem(dragState.list, dragState.from, Number(card.dataset.idx));
  }
  dragState = null;
});
document.addEventListener('dragend', () => {
  dragState = null;
  document.querySelectorAll('[data-reorder]').forEach((card) => {
    card.draggable = false;
    card.classList.remove('is-dragging', 'drag-over');
  });
});

/* ── 3. CUSTOMIZATION (step 5) ── */
const ACCENT_PRESETS = ['#5b4de8', '#0ba89a', '#e11d48', '#f59e0b',
  '#2563eb', '#16a34a', '#9333ea', '#0f172a'];
const FONT_STACKS = {
  default: '', inter: "'Inter',sans-serif",
  poppins: "'Poppins',sans-serif", roboto: "'Roboto',sans-serif",
  montserrat: "'Montserrat',sans-serif",
  playfair: "'Playfair Display',serif",
  'jetbrains-mono': "'JetBrains Mono',monospace"
};

function syncCustomizationUI() {
  model.customization = normalizeCustomization(model.customization);
  const c = model.customization;
  const picker = document.getElementById('accentColorInput');
  const value  = document.getElementById('accentValue');
  const font   = document.getElementById('fontFamilySelect');
  if (picker) picker.value = c.accentColor || '#5b4de8';
  if (value) value.textContent = c.accentColor || 'Template default';
  if (font) font.value = c.fontFamily;
  document.querySelectorAll('#accentSwatches .accent-swatch')
    .forEach((sw) => sw.classList.toggle('is-active',
      sw.dataset.color === c.accentColor));
  document.querySelectorAll('#sectionToggles [data-section]')
    .forEach((box) => { box.checked = c.sections[box.dataset.section]; });
  const preview = document.getElementById('customPreview');
  if (preview) {
    preview.style.setProperty('--custom-accent',
      c.accentColor || 'var(--a)');
    preview.style.fontFamily = FONT_STACKS[c.fontFamily] || '';
    const nameEl = document.getElementById('customPreviewName');
    if (nameEl) nameEl.textContent =
      String(model.fullname || '').trim() || 'Your Name';
  }
}

function updateCustomization(patch) {
  model.customization = normalizeCustomization(
    { ...model.customization, ...patch });
  setPortfolio(model);
  syncCustomizationUI();
  if (typeof scheduleTemplatePreviewRefresh === 'function') {
    scheduleTemplatePreviewRefresh();
  }
}

(function initCustomization() {
  const swatches = document.getElementById('accentSwatches');
  if (swatches) {
    swatches.innerHTML = ACCENT_PRESETS.map((color) =>
      `<button type="button" class="accent-swatch" data-color="${color}"
        style="background:${color}" aria-label="Use accent colour ${color}">
       </button>`).join('');
    swatches.addEventListener('click', (e) => {
      const sw = e.target.closest('.accent-swatch');
      if (sw) updateCustomization({ accentColor: sw.dataset.color });
    });
  }
  document.getElementById('accentColorInput')
    ?.addEventListener('input', (e) =>
      updateCustomization({ accentColor: e.target.value }));
  document.getElementById('accentResetBtn')
    ?.addEventListener('click', () =>
      updateCustomization({ accentColor: '' }));
  document.getElementById('fontFamilySelect')
    ?.addEventListener('change', (e) =>
      updateCustomization({ fontFamily: e.target.value }));
  document.getElementById('sectionToggles')
    ?.addEventListener('change', (e) => {
      const box = e.target.closest('[data-section]');
      if (!box) return;
      updateCustomization({ sections: {
        ...model.customization.sections,
        [box.dataset.section]: box.checked } });
    });
})();

/* ── 1a. GITHUB IMPORT ── */
let githubFetched = [];

function renderGithubResults() {
  const wrap = document.getElementById('githubResults');
  if (!wrap) return;
  if (!githubFetched.length) { wrap.hidden = true; wrap.innerHTML = ''; return; }
  wrap.hidden = false;
  wrap.innerHTML = `
    <div class="import-actions">
      <button type="button" class="btn-ghost" id="githubSelectAll">Select all</button>
      <button type="button" class="btn-ghost" id="githubSelectNone">Select none</button>
      <button type="button" class="btn-add" id="githubImportBtn"></button>
    </div>
    <div class="import-list">
      ${githubFetched.map((p, i) => `
        <label class="import-item">
          <input type="checkbox" data-github-idx="${i}" checked/>
          <span class="import-item-main">
            <span class="import-item-title">${esc(p.title || 'Untitled')}</span>
            <span class="import-item-meta">★ ${Number(p.stars) || 0}${p.language ? ' · ' + esc(p.language) : ''}${p.updatedAt ? ' · updated ' + esc(new Date(p.updatedAt).toLocaleDateString()) : ''}</span>
            ${p.description ? `<span class="import-item-desc">${esc(p.description)}</span>` : ''}
            ${(Array.isArray(p.tech) && p.tech.length)
              ? `<span class="import-item-tech">${p.tech.map((t) => `<span>${esc(t)}</span>`).join('')}</span>` : ''}
          </span>
        </label>`).join('')}
    </div>`;
  updateGithubImportLabel();
}

function updateGithubImportLabel() {
  const btn = document.getElementById('githubImportBtn');
  if (!btn) return;
  const n = document.querySelectorAll(
    '#githubResults [data-github-idx]:checked').length;
  btn.textContent = `Import selected (${n})`;
  btn.disabled = n === 0;
}

document.getElementById('githubResults')?.addEventListener('click', (e) => {
  if (e.target.id === 'githubSelectAll' ||
      e.target.id === 'githubSelectNone') {
    const check = e.target.id === 'githubSelectAll';
    document.querySelectorAll('#githubResults [data-github-idx]')
      .forEach((box) => { box.checked = check; });
    updateGithubImportLabel();
  }
  if (e.target.id === 'githubImportBtn') importSelectedGithub();
});
document.getElementById('githubResults')?.addEventListener('change',
  updateGithubImportLabel);

function normRepoKey(url, title) {
  const u = String(url || '').trim().toLowerCase()
    .replace(/\/+$/, '').replace(/\.git$/, '');
  return u || ('title:' + String(title || '').trim().toLowerCase());
}

function importSelectedGithub() {
  const status = document.getElementById('githubStatus');
  const chosen = Array.from(document.querySelectorAll(
    '#githubResults [data-github-idx]:checked'))
    .map((box) => githubFetched[Number(box.dataset.githubIdx)])
    .filter(Boolean);
  if (!chosen.length) { toast('Select at least one repository'); return; }
  const seen = new Set(model.projects.map(
    (p) => normRepoKey(p.github, p.title)));
  const seenTitles = new Set(model.projects.map(
    (p) => String(p.title || '').trim().toLowerCase()));
  let added = 0, skipped = 0;
  chosen.forEach((p) => {
    const key = normRepoKey(p.github, p.title);
    const titleKey = String(p.title || '').trim().toLowerCase();
    if (!titleKey || seen.has(key) || seenTitles.has(titleKey)) {
      skipped++; return;
    }
    seen.add(key); seenTitles.add(titleKey);
    model.projects.push({
      title: String(p.title).trim(),
      description: String(p.description || '').trim(),
      tech: Array.isArray(p.tech)
        ? p.tech.map((t) => String(t).trim()).filter(Boolean) : [],
      github: safeUrl(p.github || ''),
      live: safeUrl(p.live || ''),
      image_base64: ''
    });
    added++;
  });
  setPortfolio(model);
  renderProjects();
  const msg = `Imported ${added} project${added === 1 ? '' : 's'}` +
    (skipped ? `, skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}` : '') + '.';
  setImportStatus(status, msg);
  toast(msg, 'success');
}

document.getElementById('githubFetchBtn')?.addEventListener('click', async () => {
  const status = document.getElementById('githubStatus');
  const btn = document.getElementById('githubFetchBtn');
  const username = document.getElementById('githubUsername')?.value?.trim();
  if (!isAuthed()) {
    setImportStatus(status,
      'GitHub import needs an account, so your projects can be saved.',
      { loginLink: true });
    return;
  }
  if (!username || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(username)) {
    setImportStatus(status, 'Enter a valid GitHub username.', { error: true });
    return;
  }
  btn.disabled = true;
  setImportStatus(status, `Fetching repositories for ${username}…`);
  try {
    const data = await window.FolioAPI.importGithub(username);
    githubFetched = Array.isArray(data.projects) ? data.projects : [];
    renderGithubResults();
    setImportStatus(status, githubFetched.length
      ? `Found ${githubFetched.length} public repositor${githubFetched.length === 1 ? 'y' : 'ies'}. Tick the ones to add, then import.`
      : 'No public repositories found for that username.');
  } catch (e) {
    githubFetched = [];
    renderGithubResults();
    setImportStatus(status,
      e.status === 401
        ? 'Your session has expired. Please log in again.'
        : (e.message || 'Could not fetch repositories. Please try again.'),
      { error: true, loginLink: e.status === 401 });
  } finally {
    btn.disabled = false;
  }
});

/* ── 1b. RESUME IMPORT (review before apply, never auto-saved) ── */
let resumeParsed = null;
const MAX_RESUME_BYTES = 4 * 1024 * 1024;

function reviewGroupHtml(id, title, lines) {
  if (!lines.length) return '';
  return `<div class="review-group">
    <label><input type="checkbox" data-resume-group="${id}" checked/> ${esc(title)}</label>
    <div class="review-fields">${lines.join('')}</div>
  </div>`;
}

function renderResumeReview(fields, warnings) {
  const wrap = document.getElementById('resumeReview');
  if (!wrap) return;
  const personal = [
    ['Full name', fields.fullname], ['Email', fields.email],
    ['Phone', fields.phone], ['Location', fields.location],
    ['LinkedIn', fields.linkedin], ['GitHub', fields.github_social],
    ['Bio', fields.bio]
  ].filter(([, v]) => String(v || '').trim())
   .map(([k, v]) => `<span><b>${esc(k)}:</b> ${esc(v)}</span>`);
  const skills = (fields.skills || []).filter((s) => s && s.name)
    .map((s) => `<span><b>${esc(s.name)}</b>${s.level ? ' · ' + clampLevel(s.level) + '%' : ''}${s.category ? ' · ' + esc(s.category) : ''}</span>`);
  const exp = (fields.experience || []).filter((e) => e && (e.jobTitle || e.company))
    .map((e) => `<span><b>${esc(e.jobTitle || '')}</b>${e.company ? ' at ' + esc(e.company) : ''}${e.description ? ' — ' + esc(e.description) : ''}</span>`);
  const edu = (fields.education || []).filter((e) => e && (e.degree || e.institute))
    .map((e) => `<span><b>${esc(e.degree || '')}</b>${e.institute ? ' · ' + esc(e.institute) : ''}${e.field ? ' · ' + esc(e.field) : ''}</span>`);
  const warn = (warnings || []).filter(Boolean)
    .map((w) => `<span>${esc(w)}</span>`);

  const groups = [
    reviewGroupHtml('personal', 'Personal details', personal),
    reviewGroupHtml('skills', `Skills (${skills.length})`, skills),
    reviewGroupHtml('experience', `Experience (${exp.length})`, exp),
    reviewGroupHtml('education', `Education (${edu.length})`, edu)
  ].join('');

  wrap.hidden = false;
  wrap.innerHTML = `
    ${warn.length ? `<div class="review-group"><div class="review-fields">${warn.join('')}</div></div>` : ''}
    ${groups || '<p class="import-status">We could not find usable details in this PDF. You can still fill the form manually.</p>'}
    ${groups ? `<div class="import-actions">
      <button type="button" class="btn-add" id="resumeApplyBtn">Apply selected to my draft</button>
      <button type="button" class="btn-ghost" id="resumeCancelBtn">Cancel</button>
    </div>
    <p class="import-status">Applying only updates your draft in this browser — nothing is saved to the server until you Generate.</p>` : ''}`;
}

function applyResumeSelection() {
  if (!resumeParsed) return;
  const status = document.getElementById('resumeStatus');
  const checked = (id) => !!document.querySelector(
    `[data-resume-group="${id}"]:checked`);
  const f = resumeParsed;
  const form = document.getElementById('portfolioForm');
  const counts = [];

  if (checked('personal')) {
    ['fullname','email','phone','location','linkedin','github_social','bio']
      .forEach((key) => {
        const v = String(f[key] || '').trim();
        if (!v) return; // never blank an existing value with empty parse
        model[key] = v;
        const input = form && form.querySelector(`[name="${key}"]`);
        if (input) input.value = v;
      });
    counts.push('personal details');
  }
  if (checked('skills')) {
    const seen = new Set(model.skills.map(
      (s) => String(s.name || '').trim().toLowerCase()));
    let n = 0;
    (f.skills || []).forEach((s) => {
      const name = String(s && s.name || '').trim();
      if (!name || seen.has(name.toLowerCase())) return;
      seen.add(name.toLowerCase());
      model.skills.push({ name, level: clampLevel(s.level),
        category: String(s.category || 'Other').trim() || 'Other' });
      n++;
    });
    counts.push(`${n} skill${n === 1 ? '' : 's'}`);
    renderSkills();
  }
  if (checked('experience')) {
    const seen = new Set(model.experience.map((e) =>
      (String(e.jobTitle || '') + '|' + String(e.company || ''))
        .trim().toLowerCase()));
    let n = 0;
    (f.experience || []).forEach((e) => {
      const jobTitle = String(e && e.jobTitle || '').trim();
      const company = String(e && e.company || '').trim();
      if (!jobTitle && !company) return;
      const key = (jobTitle + '|' + company).toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      model.experience.push({ jobTitle, company,
        description: String(e.description || '').trim() });
      n++;
    });
    counts.push(`${n} experience item${n === 1 ? '' : 's'}`);
    renderExperience();
  }
  if (checked('education')) {
    const seen = new Set(model.education.map((e) =>
      (String(e.degree || '') + '|' + String(e.institute || ''))
        .trim().toLowerCase()));
    let n = 0;
    (f.education || []).forEach((e) => {
      const degree = String(e && e.degree || '').trim();
      const institute = String(e && e.institute || '').trim();
      if (!degree && !institute) return;
      const key = (degree + '|' + institute).toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      model.education.push({ degree, institute,
        field: String(e.field || '').trim() });
      n++;
    });
    counts.push(`${n} education item${n === 1 ? '' : 's'}`);
    renderEducation();
  }

  // Local draft only — importing/applying never saves to the server.
  clearTimeout(formInputTimer);
  suppressNextCloudAutosave = true;
  setPortfolio(model);
  resumeParsed = null;
  const wrap = document.getElementById('resumeReview');
  if (wrap) { wrap.hidden = true; wrap.innerHTML = ''; }
  const msg = counts.length
    ? `Applied ${counts.join(', ')} to your draft. Review the steps, then Generate when ready.`
    : 'Nothing was selected, so nothing changed.';
  setImportStatus(status, msg);
  toast(msg, 'success');
}

document.getElementById('resumeReview')?.addEventListener('click', (e) => {
  if (e.target.id === 'resumeApplyBtn') applyResumeSelection();
  if (e.target.id === 'resumeCancelBtn') {
    resumeParsed = null;
    const wrap = document.getElementById('resumeReview');
    if (wrap) { wrap.hidden = true; wrap.innerHTML = ''; }
    setImportStatus(document.getElementById('resumeStatus'),
      'Import cancelled — nothing was applied.');
  }
});

document.getElementById('resumeImportBtn')?.addEventListener('click', async () => {
  const status = document.getElementById('resumeStatus');
  const btn = document.getElementById('resumeImportBtn');
  const file = document.getElementById('resumeFile')?.files?.[0];
  if (!isAuthed()) {
    setImportStatus(status,
      'Resume import needs an account, so your details stay private.',
      { loginLink: true });
    return;
  }
  if (!file) {
    setImportStatus(status, 'Choose a PDF resume first.', { error: true });
    return;
  }
  if (!/\.pdf$/i.test(file.name) &&
      file.type !== 'application/pdf') {
    setImportStatus(status, 'Only PDF resumes are supported.',
      { error: true });
    return;
  }
  if (file.size > MAX_RESUME_BYTES) {
    setImportStatus(status,
      'That PDF is larger than 4 MB. Please compress it and try again.',
      { error: true });
    return;
  }
  btn.disabled = true;
  setImportStatus(status, 'Reading your resume…');
  try {
    const dataUrl = await fileToBase64(file);
    const dataBase64 = String(dataUrl).split(',')[1] || '';
    if (!dataBase64) throw new Error('Could not read that file.');
    const data = await window.FolioAPI.importResume(file.name, dataBase64);
    resumeParsed = data.fields || {};
    renderResumeReview(resumeParsed, data.warnings || []);
    setImportStatus(status,
      'Here is what we found. Tick what to apply — nothing changes until you confirm.');
  } catch (e) {
    resumeParsed = null;
    const wrap = document.getElementById('resumeReview');
    if (wrap) { wrap.hidden = true; wrap.innerHTML = ''; }
    if (e.status === 422) {
      setImportStatus(status,
        'This PDF looks scanned or image-only, so there is no text to read. ' +
        'Please upload a text-based PDF (exported from Word/Google Docs), ' +
        'or fill the form manually.', { error: true });
    } else if (e.status === 401) {
      setImportStatus(status,
        'Resume import needs an account. Please log in and try again.',
        { error: true, loginLink: true });
    } else {
      setImportStatus(status,
        e.message || 'Could not import that resume. Please try again.',
        { error: true });
    }
  } finally {
    btn.disabled = false;
  }
});

/* ── 2. AI IMPROVE (review first, never auto-overwrite) ── */
function showAiReview(wrap, text, onUse) {
  if (!wrap) return;
  wrap.hidden = false;
  wrap.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'ai-review-title';
  title.textContent = 'AI suggestion — review before using';
  const body = document.createElement('p');
  body.className = 'ai-review-text';
  body.textContent = text; // textContent: AI output can never inject HTML
  const actions = document.createElement('div');
  actions.className = 'ai-review-actions';
  const useBtn = document.createElement('button');
  useBtn.type = 'button';
  useBtn.className = 'btn-add';
  useBtn.textContent = 'Use this';
  const keepBtn = document.createElement('button');
  keepBtn.type = 'button';
  keepBtn.className = 'btn-ghost btn-small';
  keepBtn.textContent = 'Keep original';
  useBtn.addEventListener('click', () => {
    onUse(text);
    wrap.hidden = true;
    wrap.innerHTML = '';
    toast('Updated with the AI suggestion', 'success');
  });
  keepBtn.addEventListener('click', () => {
    wrap.hidden = true;
    wrap.innerHTML = '';
  });
  actions.append(useBtn, keepBtn);
  wrap.append(title, body, actions);
  wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function setupAiImprove({ kind, btnId, reviewId, getText, getTitle, apply }) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const text = String(getText() || '').trim();
    if (!text) {
      toast(kind === 'bio'
        ? 'Write a short bio first, then let AI polish it'
        : 'Write a project description first, then let AI polish it');
      return;
    }
    const originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Improving…';
    try {
      const payload = { kind, text };
      const title = getTitle && String(getTitle() || '').trim();
      if (title) payload.title = title;
      const data = await window.FolioAPI.aiImprove(payload);
      const improved = String(data.text || '').trim();
      if (!improved) throw new Error('AI returned an empty suggestion.');
      showAiReview(document.getElementById(reviewId), improved, apply);
    } catch (e) {
      if (e.status === 501 || e.code === 'AI_NOT_CONFIGURED') {
        toast('AI improve is not configured yet — your text is unchanged.');
      } else if (e.status === 401) {
        toast('Please log in to use AI improve.');
      } else {
        toast(e.message || 'AI improve failed. Please try again.');
      }
    } finally {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  });
}

setupAiImprove({
  kind: 'bio',
  btnId: 'aiBioBtn',
  reviewId: 'aiBioReview',
  getText: () => document.querySelector('textarea[name="bio"]')?.value,
  getTitle: () => document.querySelector('input[name="title"]')?.value,
  apply: (text) => {
    const field = document.querySelector('textarea[name="bio"]');
    if (field) field.value = text;
    model.bio = text;
    setPortfolio(model);
  }
});

setupAiImprove({
  kind: 'project',
  btnId: 'aiProjectBtn',
  reviewId: 'aiProjectReview',
  getText: () => document.getElementById('projectDescription')?.value,
  getTitle: () => document.getElementById('projectTitle')?.value,
  apply: (text) => {
    const field = document.getElementById('projectDescription');
    if (field) field.value = text;
    // Staging field: it joins the model when the project is added/updated.
  }
});

/* Phase 3 init */
phase3Ready = true;
syncCustomizationUI();
refreshAutosaveStatus();


/* Wizard top links: Dashboard when logged in, Login when guest.
   Draft autosaves locally/cloud, so leaving loses nothing. */
(function () {
  const loggedIn = !!(window.FolioAPI && window.FolioAPI.isLoggedIn());
  const dash = document.getElementById('wizardDashboardLink');
  const login = document.getElementById('wizardLoginLink');
  if (dash) dash.hidden = !loggedIn;
  if (login) login.hidden = loggedIn;
})();
