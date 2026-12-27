// utils/githubImport.js - GitHub project import (Phase 3).
// Pure validation/mapping helpers + one fetch wrapper with an injectable
// fetchImpl for tests. The host is FIXED to api.github.com and the username
// is validated + encoded, so user input can never steer the request to
// another host (no SSRF surface).

const MAX_PROJECTS = 12;
const MAX_TECH = 8;

// GitHub username rules: 1-39 chars, alphanumeric or single hyphens,
// may not begin/end with a hyphen or contain consecutive hyphens.
function validateGithubUsername(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return { ok: false, reason: 'GitHub username is required.' };
  }
  const username = value.trim();
  if (username.length > 39
    || !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(username)
    || username.includes('--')) {
    return { ok: false, reason: 'Invalid GitHub username.' };
  }
  return { ok: true, username };
}

// "folio-craft_v2" -> "Folio Craft V2"; already-spaced names pass through.
function prettifyRepoName(name) {
  return String(name || '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ')
    .slice(0, 150);
}

// Only absolute http(s) URLs with a real host survive (homepage field is
// free-text on GitHub and may contain junk or javascript: URLs).
function safeHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname || !url.hostname.includes('.')) return '';
    return url.href;
  } catch {
    return '';
  }
}

function repoTime(repo) {
  const t = Date.parse((repo && (repo.pushed_at || repo.updated_at)) || '');
  return Number.isNaN(t) ? 0 : t;
}

// Map raw GitHub repo objects to portfolio project objects.
// Forks and archived repos are dropped; the rest sort by stars desc,
// then most recently pushed, capped at MAX_PROJECTS.
function mapRepos(repos, cap = MAX_PROJECTS) {
  if (!Array.isArray(repos)) return [];
  return repos
    .filter((r) => r && typeof r.name === 'string' && r.name && !r.fork && !r.archived)
    .sort((a, b) => ((b.stargazers_count || 0) - (a.stargazers_count || 0))
      || (repoTime(b) - repoTime(a)))
    .slice(0, cap)
    .map((r) => {
      const tech = [];
      const seen = new Set();
      [r.language, ...(Array.isArray(r.topics) ? r.topics : [])].forEach((t) => {
        if (typeof t !== 'string' || !t.trim()) return;
        const label = t.trim().slice(0, 50);
        const key = label.toLowerCase();
        if (seen.has(key) || tech.length >= MAX_TECH) return;
        seen.add(key);
        tech.push(label);
      });
      return {
        title: prettifyRepoName(r.name),
        description: typeof r.description === 'string' ? r.description.slice(0, 2000) : '',
        tech,
        github: safeHttpUrl(r.html_url),
        live: safeHttpUrl(r.homepage),
        stars: Number.isFinite(r.stargazers_count) ? r.stargazers_count : 0,
        language: typeof r.language === 'string' ? r.language : '',
        updatedAt: r.pushed_at || r.updated_at || null,
      };
    });
}

function githubError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

// Fetch + map a user's public repos. Throws errors carrying .status/.code
// that the route forwards verbatim: 400 invalid username, 404 unknown
// user, 429 GitHub rate limit, 502 any other upstream failure/timeout.
async function fetchGithubProjects(username, {
  env = process.env, fetchImpl = fetch, timeoutMs = 10000,
} = {}) {
  const verdict = validateGithubUsername(username);
  if (!verdict.ok) throw githubError(400, 'INVALID_USERNAME', verdict.reason);

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'FolioCraft/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  // Optional token raises the GitHub rate limit; never required.
  if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;

  const url = `https://api.github.com/users/${encodeURIComponent(verdict.username)}`
    + '/repos?per_page=100&sort=updated';

  let res;
  try {
    res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw githubError(502, 'GITHUB_UNREACHABLE', 'Could not reach GitHub. Please try again.');
  }

  if (res.status === 404) {
    throw githubError(404, 'GITHUB_USER_NOT_FOUND', 'GitHub user not found.');
  }
  if (res.status === 429
    || (res.status === 403 && res.headers
      && typeof res.headers.get === 'function'
      && res.headers.get('x-ratelimit-remaining') === '0')) {
    throw githubError(429, 'GITHUB_RATE_LIMITED',
      'GitHub rate limit reached. Please try again later.');
  }
  if (!res.ok) {
    throw githubError(502, 'GITHUB_UPSTREAM_ERROR', 'GitHub request failed. Please try again.');
  }

  const repos = await res.json().catch(() => null);
  if (!Array.isArray(repos)) {
    throw githubError(502, 'GITHUB_UPSTREAM_ERROR', 'Unexpected response from GitHub.');
  }
  return { username: verdict.username, projects: mapRepos(repos) };
}

module.exports = {
  MAX_PROJECTS,
  validateGithubUsername,
  prettifyRepoName,
  safeHttpUrl,
  mapRepos,
  fetchGithubProjects,
};
