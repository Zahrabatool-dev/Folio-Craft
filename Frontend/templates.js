'use strict';

/* ── Theme (same key/behaviour as index.html script.js) ── */
const THEME_KEY = 'fc_theme';

function applyTheme(t) {
  document.body.classList.remove('light', 'dark');
  document.body.classList.add(t);
  localStorage.setItem(THEME_KEY, t);
}

const savedTheme = localStorage.getItem(THEME_KEY);
if (savedTheme === 'light' || savedTheme === 'dark') applyTheme(savedTheme);

document.getElementById('themeBtn')?.addEventListener('click', () => {
  applyTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
});

/* ── Nav: logged-in users get Dashboard instead of Login ──
   Cookie auth: the cached fc_user object is the login signal (the session
   itself is an httpOnly cookie JS cannot read). */
if (localStorage.getItem('fc_user')) {
  const loginBtn = document.getElementById('navLoginBtn');
  if (loginBtn) {
    loginBtn.textContent = 'Dashboard';
    loginBtn.href = 'dashboard.html';
  }
}

const footerYearEl = document.getElementById('footerYear');
if (footerYearEl) footerYearEl.textContent = new Date().getFullYear();

/* ── Live template previews with sample data ──
   Templates read localStorage 'portfolioData' as soon as they load, so
   the sample must be in place BEFORE each iframe src is set. To never
   destroy the visitor's own draft, previews load one at a time:
   back up draft -> set sample -> set src -> on load, postMessage the
   sample and restore the draft -> next preview. A pagehide restore
   covers navigating away mid-load. Iframes keep loading="lazy" and
   only enter the queue when their card nears the viewport. */
const SAMPLE = {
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
      description: 'E-commerce storefront with cart, checkout and an admin dashboard. ' +
        'Cut page load time by 45% with code splitting and image optimization.',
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
      description: 'Lead developer for client web platforms; mentor a team of three and own ' +
        'the deployment pipeline.'
    },
    {
      jobTitle: 'Frontend Developer',
      company: 'PixelWorks',
      description: 'Built responsive marketing sites and design systems used across 20+ projects.'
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

(function loadPreviews() {
  const frames = Array.from(document.querySelectorAll('.tpl-frame[data-src]'));
  if (!frames.length) return;

  const queue = [];
  let loading = false;

  function restoreDraft(previousDraft) {
    try {
      if (previousDraft === null) localStorage.removeItem('portfolioData');
      else localStorage.setItem('portfolioData', previousDraft);
    } catch (e) { /* storage blocked */ }
  }

  function loadNext() {
    if (loading) return;
    const frame = queue.shift();
    if (!frame) return;
    loading = true;

    const sample = Object.assign({}, SAMPLE, {
      selectedTemplate: frame.dataset.template
    });
    const previousDraft = localStorage.getItem('portfolioData');
    try {
      localStorage.setItem('portfolioData', JSON.stringify(sample));
    } catch (e) { /* storage full/blocked - postMessage still sent */ }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        frame.contentWindow.postMessage(
          { type: 'FOLIOCRAFT_DATA', payload: sample },
          window.location.origin
        );
      } catch (e) { /* iframe not ready / cross-origin guard */ }
      restoreDraft(previousDraft);
      window.removeEventListener('pagehide', onPageHide);
      loading = false;
      loadNext();
    };
    const onPageHide = () => restoreDraft(previousDraft);

    frame.addEventListener('load', finish, { once: true });
    frame.addEventListener('error', finish, { once: true });
    // Never let one slow template stall the rest of the gallery.
    setTimeout(finish, 8000);
    window.addEventListener('pagehide', onPageHide);

    frame.src = frame.dataset.src;
  }

  function enqueue(frame) {
    if (frame.dataset.queued) return;
    frame.dataset.queued = '1';
    queue.push(frame);
    loadNext();
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          observer.unobserve(entry.target);
          enqueue(entry.target);
        }
      });
    }, { rootMargin: '600px 0px' });
    frames.forEach((frame) => observer.observe(frame));
  } else {
    frames.forEach(enqueue);
  }
})();
