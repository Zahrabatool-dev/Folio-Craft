// tests/phase3.test.js - Phase 3 backend: GitHub import, resume PDF
// import, AI improve, portfolio customization. Pure utils + mocked fetch
// only (no DB, no network), matching the existing test style.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');

const {
  validateGithubUsername, prettifyRepoName, mapRepos, fetchGithubProjects,
} = require('../utils/githubImport');
const {
  MAX_RESUME_BYTES, validateResumePayload, extractPdfText,
  extractPdfTextZlib, parseResumeText,
} = require('../utils/resumeParse');
const {
  validateImproveInput, buildPrompt, parseGeminiResponse,
  parseChatResponse, resolveModel, resolveProviderModel,
  configuredProviders, extractProviderError, upstreamClientError, improveText,
} = require('../utils/aiImprove');
const {
  DEFAULT_CUSTOMIZATION, normalizeAccentColor, validateCustomization,
  normalizeCustomization,
} = require('../utils/customization');
const { buildSnapshot, restoreFields } = require('../utils/snapshot');

// ── GitHub import ────────────────────────────────────────────────────────

test('github username validation follows GitHub rules', () => {
  for (const ok of ['zahra', 'a', 'zahra-dev', 'Zahra123', 'a'.repeat(39)]) {
    assert.equal(validateGithubUsername(ok).ok, true, ok);
  }
  assert.equal(validateGithubUsername('  zahra  ').username, 'zahra');
  for (const bad of ['', '   ', '-zahra', 'zahra-', 'za--hra', 'zahra_dev',
    'zahra.dev', 'a'.repeat(40), 'za hra', '../etc', null, 42]) {
    assert.equal(validateGithubUsername(bad).ok, false, String(bad));
  }
});

test('mapRepos filters forks/archived, sorts stars then recency, caps at 12', () => {
  const repo = (name, extra = {}) => ({
    name, fork: false, archived: false, stargazers_count: 0,
    html_url: `https://github.com/u/${name}`, homepage: '',
    description: '', language: null, topics: [],
    pushed_at: '2026-01-01T00:00:00Z', ...extra,
  });
  const repos = [
    repo('forked', { fork: true, stargazers_count: 999 }),
    repo('old', { archived: true, stargazers_count: 999 }),
    repo('low-stars-new', { stargazers_count: 1, pushed_at: '2026-12-01T00:00:00Z' }),
    repo('top', { stargazers_count: 50 }),
    repo('mid', { stargazers_count: 10, pushed_at: '2026-06-01T00:00:00Z' }),
    repo('mid-newer', { stargazers_count: 10, pushed_at: '2026-11-01T00:00:00Z' }),
    ...Array.from({ length: 12 }, (_, i) => repo(`filler-${i}`)),
  ];
  const projects = mapRepos(repos);
  assert.equal(projects.length, 12);
  assert.deepEqual(projects.slice(0, 4).map((p) => p.title),
    ['Top', 'Mid Newer', 'Mid', 'Low Stars New']);
  assert.ok(!projects.some((p) => p.title === 'Forked' || p.title === 'Old'));
  assert.deepEqual(mapRepos(null), []);
  assert.deepEqual(mapRepos('nope'), []);
});

test('mapRepos prettifies titles, builds tech, validates live URL', () => {
  const [p] = mapRepos([{
    name: 'folio-craft_v2', fork: false, archived: false, stargazers_count: 7,
    description: 'Portfolio builder', language: 'JavaScript',
    topics: ['javascript', 'react', 'portfolio'],
    html_url: 'https://github.com/u/folio-craft_v2',
    homepage: 'https://folio.example.com/',
    pushed_at: '2026-12-20T00:00:00Z',
  }]);
  assert.equal(p.title, 'Folio Craft V2');
  assert.deepEqual(p.tech, ['JavaScript', 'react', 'portfolio']); // deduped
  assert.equal(p.github, 'https://github.com/u/folio-craft_v2');
  assert.equal(p.live, 'https://folio.example.com/');
  assert.equal(p.stars, 7);
  assert.equal(p.language, 'JavaScript');
  assert.equal(p.updatedAt, '2026-12-20T00:00:00Z');

  const [bad] = mapRepos([{
    name: 'x', html_url: 'javascript:alert(1)', homepage: 'not a url',
    stargazers_count: 'many',
  }]);
  assert.equal(bad.github, '');
  assert.equal(bad.live, '');
  assert.equal(bad.stars, 0);
  assert.equal(prettifyRepoName('my--cool__app'), 'My Cool App');
});

test('fetchGithubProjects uses fixed host, headers and optional token', async () => {
  let seen;
  const fetchImpl = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, status: 200, headers: new Map(), json: async () => [] };
  };
  const out = await fetchGithubProjects('zahra-dev', {
    env: { GITHUB_TOKEN: 'test-token' }, fetchImpl,
  });
  assert.deepEqual(out, { username: 'zahra-dev', projects: [] });
  assert.equal(seen.url,
    'https://api.github.com/users/zahra-dev/repos?per_page=100&sort=updated');
  assert.equal(seen.opts.headers.Authorization, 'Bearer test-token');
  assert.match(seen.opts.headers['User-Agent'], /FolioCraft/);
});

test('fetchGithubProjects maps upstream errors to 400/404/429/502', async () => {
  const respond = (status, headers = {}) => async () => ({
    ok: status < 300, status,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    json: async () => ({}),
  });
  await assert.rejects(fetchGithubProjects('bad--name', { env: {}, fetchImpl: respond(200) }),
    (e) => e.status === 400 && e.code === 'INVALID_USERNAME');
  await assert.rejects(fetchGithubProjects('ghost', { env: {}, fetchImpl: respond(404) }),
    (e) => e.status === 404 && e.code === 'GITHUB_USER_NOT_FOUND');
  await assert.rejects(fetchGithubProjects('zahra', { env: {}, fetchImpl: respond(429) }),
    (e) => e.status === 429 && e.code === 'GITHUB_RATE_LIMITED');
  await assert.rejects(fetchGithubProjects('zahra', {
    env: {}, fetchImpl: respond(403, { 'x-ratelimit-remaining': '0' }),
  }), (e) => e.status === 429);
  await assert.rejects(fetchGithubProjects('zahra', { env: {}, fetchImpl: respond(500) }),
    (e) => e.status === 502);
  await assert.rejects(fetchGithubProjects('zahra', {
    env: {}, fetchImpl: async () => { throw new Error('timeout'); },
  }), (e) => e.status === 502 && e.code === 'GITHUB_UNREACHABLE');
});

// ── Resume import ────────────────────────────────────────────────────────

const SAMPLE_RESUME = [
  'Zahra Batool',
  'Computer Science Lecturer',
  'Multan, Pakistan',
  'zb@example.com | +92 300 1234567',
  'linkedin.com/in/zahra-batool | github.com/zahra-dev',
  'Summary',
  'BS IT graduate building secure web apps with JavaScript and Node.js.',
  'Skills',
  'JavaScript, React, Node.js, MongoDB, Python, Git',
  'Experience',
  'Computer Science Lecturer at Example University',
  '2026 - Present',
  '- Teaching web development courses.',
  'Frontend Developer - Acme Labs',
  '2024 - 2026',
  'Built portfolio tools.',
  'Education',
  'BS Information Technology, Example University of Agriculture',
  '2022 - 2026',
].join('\n');

test('parseResumeText extracts name/contact/skills/experience/education', () => {
  const { fields, warnings, textLength } = parseResumeText(SAMPLE_RESUME);
  assert.equal(fields.fullname, 'Zahra Batool');
  assert.equal(fields.title, 'Computer Science Lecturer');
  assert.equal(fields.email, 'zb@example.com');
  assert.equal(fields.phone, '+92 300 1234567');
  assert.equal(fields.location, 'Multan, Pakistan');
  assert.equal(fields.linkedin, 'https://linkedin.com/in/zahra-batool');
  assert.equal(fields.github_social, 'https://github.com/zahra-dev');
  assert.match(fields.bio, /secure web apps/);
  assert.deepEqual(fields.skills.map((s) => s.name),
    ['JavaScript', 'React', 'Node.js', 'MongoDB', 'Python', 'Git']);
  assert.ok(fields.skills.every((s) => s.level === 70 && s.category));
  assert.equal(fields.skills.find((s) => s.name === 'React').category, 'Frontend');
  assert.deepEqual(fields.experience[0], {
    jobTitle: 'Computer Science Lecturer',
    company: 'Example University',
    description: 'Teaching web development courses.',
  });
  assert.equal(fields.experience[1].company, 'Acme Labs');
  assert.deepEqual(fields.education[0], {
    degree: 'BS Information Technology',
    institute: 'Example University of Agriculture',
    field: 'Information Technology',
  });
  assert.equal(textLength, SAMPLE_RESUME.length);
  assert.ok(warnings.length >= 1); // review-before-saving note
});

test('parseResumeText falls back to known-skill scan and warns on gaps', () => {
  const { fields, warnings } = parseResumeText(
    'I build APIs with Python and Django and deploy with Docker every day at work.',
  );
  assert.deepEqual(fields.skills.map((s) => s.name).sort(),
    ['Django', 'Docker', 'Python']);
  assert.equal(fields.fullname, '');
  assert.ok(warnings.some((w) => /name/i.test(w)));
  assert.ok(warnings.some((w) => /experience/i.test(w)));
});

// Build a minimal, valid one-page PDF with a FlateDecode content stream.
function buildPdf(lines) {
  const escape = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = ['BT /F1 12 Tf 72 720 Td',
    ...lines.flatMap((l) => [`(${escape(l)}) Tj`, '0 -16 Td']), 'ET'].join('\n');
  const stream = zlib.deflateSync(Buffer.from(content, 'latin1'));
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] '
      + '/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null, // stream object, filled below
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    if (body === null) {
      pdf += `${i + 1} 0 obj\n<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n`;
      pdf += stream.toString('latin1');
      pdf += '\nendstream\nendobj\n';
    } else {
      pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    }
  });
  const xrefAt = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => { pdf += `${String(o).padStart(10, '0')} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`
    + `startxref\n${xrefAt}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

test('validateResumePayload enforces filename, base64, magic and 4MB cap', () => {
  const pdf = buildPdf(['Zahra Batool']);
  const ok = validateResumePayload({
    filename: 'resume.pdf', dataBase64: pdf.toString('base64'),
  });
  assert.equal(ok.ok, true);
  assert.ok(ok.buffer.equals(pdf));
  // data: URL prefix is accepted too.
  assert.equal(validateResumePayload({
    dataBase64: `data:application/pdf;base64,${pdf.toString('base64')}`,
  }).ok, true);

  assert.equal(validateResumePayload({ filename: 'resume.docx', dataBase64: 'AAAA' }).status, 400);
  assert.equal(validateResumePayload({}).status, 400);
  assert.equal(validateResumePayload({ dataBase64: '!!!not-base64!!!' }).code, 'INVALID_BASE64');
  const notPdf = Buffer.from('hello world, definitely not a pdf').toString('base64');
  assert.equal(validateResumePayload({ filename: 'x.pdf', dataBase64: notPdf }).code, 'NOT_A_PDF');
  const huge = Buffer.alloc(MAX_RESUME_BYTES + 1);
  huge.write('%PDF-', 0);
  assert.equal(validateResumePayload({
    filename: 'x.pdf', dataBase64: huge.toString('base64'),
  }).status, 413);
});

test('zlib extractor and extractPdfText read a generated PDF', async () => {
  const pdf = buildPdf(['Zahra Batool', 'Computer Science Lecturer',
    'Skills', 'JavaScript, React, Node.js']);
  const zlibText = extractPdfTextZlib(pdf);
  assert.match(zlibText, /Zahra Batool/);
  assert.match(zlibText, /JavaScript, React, Node\.js/);
  const text = await extractPdfText(pdf);
  assert.match(text, /Zahra Batool/);
  // No-text PDF: extractor returns little/nothing (route turns it into 422).
  const blank = buildPdf([]);
  assert.ok(extractPdfTextZlib(blank).trim().length < 40);
});

// ── AI improve ───────────────────────────────────────────────────────────

test('validateImproveInput checks kind, text and length', () => {
  assert.equal(validateImproveInput({ kind: 'bio', text: 'I build web apps.' }).ok, true);
  assert.equal(validateImproveInput({ kind: 'bio', text: 'I build web apps.' }).value.length, 'medium');
  assert.equal(validateImproveInput({ kind: 'essay', text: 'I build web apps.' }).ok, false);
  assert.equal(validateImproveInput({ kind: 'bio', text: 'short' }).ok, false);
  assert.equal(validateImproveInput({ kind: 'bio', text: 'x'.repeat(3001) }).ok, false);
  assert.equal(validateImproveInput({ kind: 'project', text: 'A cool project here.', length: 'long' }).ok, false);
  assert.equal(validateImproveInput(null).ok, false);
});

test('buildPrompt demands facts-only plain text; parse strips fences', () => {
  const prompt = buildPrompt({
    kind: 'project', text: 'I made a portfolio builder.', title: 'FolioCraft', length: 'short',
  });
  assert.match(prompt, /FolioCraft/);
  assert.match(prompt, /Do not invent/);
  assert.match(prompt, /plain text/);
  assert.match(prompt, /under 60 words/);
  assert.match(prompt, /I made a portfolio builder\./);

  const reply = (text) => ({ candidates: [{ content: { parts: [{ text }] } }] });
  assert.equal(parseGeminiResponse(reply('  Better text.  ')), 'Better text.');
  assert.equal(parseGeminiResponse(reply('```\nBetter text.\n```')), 'Better text.');
  assert.equal(parseGeminiResponse(reply('"Better text."')), 'Better text.');
  assert.equal(parseGeminiResponse({}), '');
  assert.equal(parseGeminiResponse(null), '');
  assert.equal(parseGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }), '');
});

test('improveText returns 501 without a key and never calls fetch', async () => {
  let called = false;
  await assert.rejects(improveText(
    { kind: 'bio', text: 'I build web apps.', title: '', length: 'medium' },
    { env: {}, fetchImpl: async () => { called = true; } },
  ), (e) => e.status === 501 && e.code === 'AI_NOT_CONFIGURED');
  assert.equal(called, false);
});

test('improveText calls Gemini with header key and maps failures to 502', async () => {
  let seen;
  const fetchImpl = async (url, opts) => {
    seen = { url, opts };
    return {
      ok: true, status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'I build polished web apps.' }] } }],
      }),
    };
  };
  const out = await improveText(
    { kind: 'bio', text: 'i build web apps ok', title: '', length: 'short' },
    { env: { GEMINI_API_KEY: 'test-key' }, fetchImpl },
  );
  assert.deepEqual(out, { kind: 'bio', text: 'I build polished web apps.' });
  assert.equal(seen.url, 'https://generativelanguage.googleapis.com/v1beta/models/'
    + 'gemini-3.5-flash-lite:generateContent');
  assert.equal(seen.opts.headers['x-goog-api-key'], 'test-key');
  assert.ok(!seen.url.includes('test-key'));

  const fail = (impl) => improveText(
    { kind: 'bio', text: 'i build web apps ok', title: '', length: 'medium' },
    { env: { GEMINI_API_KEY: 'test-key' }, fetchImpl: impl },
  );
  await assert.rejects(fail(async () => ({ ok: false, status: 500, json: async () => ({}) })),
    (e) => e.status === 502);
  await assert.rejects(fail(async () => { throw new Error('timeout'); }),
    (e) => e.status === 502);
  await assert.rejects(fail(async () => ({ ok: true, status: 200, json: async () => ({}) })),
    (e) => e.status === 502 && e.code === 'AI_EMPTY_RESPONSE');
  assert.equal(resolveModel({ GEMINI_MODEL: 'gemini-2.5-flash' }), 'gemini-2.5-flash');
  assert.equal(resolveModel({ GEMINI_MODEL: '../evil' }), 'gemini-3.5-flash-lite');
});


test('AI provider priority is Gemini, Groq, then OpenRouter', () => {
  assert.deepEqual(configuredProviders({
    OPENROUTER_API_KEY: 'or-key',
    GROQ_API_KEY: 'groq-key',
    GEMINI_API_KEY: 'gemini-key',
  }).map((p) => p.provider), ['gemini', 'groq', 'openrouter']);
  assert.deepEqual(configuredProviders({ GROQ_API_KEY: ' groq-key ' }),
    [{ provider: 'groq', apiKey: 'groq-key', model: 'openai/gpt-oss-120b' }]);
  assert.deepEqual(configuredProviders({ GEMINI_API_KEY: '   ' }), []);
  assert.equal(resolveProviderModel('groq', { GROQ_MODEL: 'llama-3.3-70b-versatile' }),
    'llama-3.3-70b-versatile');
  assert.equal(resolveProviderModel('groq', { GROQ_MODEL: '../evil' }),
    'openai/gpt-oss-120b');
  assert.equal(resolveProviderModel('openrouter', {
    OPENROUTER_MODEL: 'meta-llama/llama-3.3-70b-instruct:free',
  }), 'meta-llama/llama-3.3-70b-instruct:free');
  assert.equal(resolveProviderModel('openrouter', {
    OPENROUTER_MODEL: 'paid/model:turbo',
  }), 'openai/gpt-oss-120b:free');
  assert.equal(parseChatResponse({
    choices: [{ message: { content: '  Polished text.  ' } }],
  }), 'Polished text.');
  assert.equal(parseChatResponse({
    choices: [{ message: { content: [{ type: 'text', text: 'Part one. ' },
      { type: 'text', text: 'Part two.' }] } }],
  }), 'Part one. Part two.');
  assert.equal(parseChatResponse({ choices: [{ message: { reasoning: 'hidden' } }] }), '');
});

test('improveText supports Groq and OpenRouter chat APIs', async () => {
  const input = { kind: 'bio', text: 'i build web apps ok', title: '', length: 'short' };
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    return {
      ok: true, status: 200,
      json: async () => ({
        choices: [{ message: { content: 'I build polished web apps.' } }],
      }),
    };
  };

  assert.deepEqual(await improveText(input, {
    env: { GROQ_API_KEY: 'groq-test-key' }, fetchImpl,
  }), { kind: 'bio', text: 'I build polished web apps.' });
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer groq-test-key');
  assert.equal(calls[0].body.model, 'openai/gpt-oss-120b');
  assert.match(calls[0].body.messages[0].content, /Do not invent/);
  assert.ok(!calls[0].url.includes('groq-test-key'));

  assert.deepEqual(await improveText(input, {
    env: { OPENROUTER_API_KEY: 'or-test-key' }, fetchImpl,
  }), { kind: 'bio', text: 'I build polished web apps.' });
  assert.equal(calls[1].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(calls[1].opts.headers.Authorization, 'Bearer or-test-key');
  assert.equal(calls[1].body.model, 'openai/gpt-oss-120b:free');
  assert.ok(!calls[1].url.includes('or-test-key'));
});

test('improveText falls back on 429/5xx but not on a bad-key 401', async () => {
  const input = { kind: 'bio', text: 'i build web apps ok', title: '', length: 'medium' };
  const env = {
    GEMINI_API_KEY: 'gemini-test-key',
    GROQ_API_KEY: 'groq-test-key',
    OPENROUTER_API_KEY: 'or-test-key',
  };
  const urls = [];
  const fallbackFetch = async (url) => {
    urls.push(url);
    if (urls.length < 3) {
      return { ok: false, status: urls.length === 1 ? 429 : 503, json: async () => ({}) };
    }
    return {
      ok: true, status: 200,
      json: async () => ({
        choices: [{ message: { content: 'Fallback worked.' } }],
      }),
    };
  };
  assert.equal((await improveText(input, { env, fetchImpl: fallbackFetch })).text,
    'Fallback worked.');
  assert.equal(urls.length, 3);
  assert.match(urls[0], /generativelanguage\.googleapis\.com/);
  assert.match(urls[1], /api\.groq\.com/);
  assert.match(urls[2], /openrouter\.ai/);

  let calls = 0;
  await assert.rejects(improveText(input, {
    env,
    fetchImpl: async () => {
      calls++;
      return { ok: false, status: 401, json: async () => ({}) };
    },
  }), (e) => e.status === 502 && e.upstreamStatus === 401);
  assert.equal(calls, 1);
});

test('AI failures are classified and logged without the key', async () => {
  const input = { kind: 'bio', text: 'i build web apps ok', title: '', length: 'medium' };
  const logs = [];
  const logImpl = (msg) => logs.push(msg);

  // Retired model / bad key: 404 from Gemini becomes a config error, and
  // the server log carries provider, status and provider message.
  await assert.rejects(improveText(input, {
    env: { GEMINI_API_KEY: 'secret-test-key' },
    logImpl,
    fetchImpl: async () => ({
      ok: false, status: 404,
      json: async () => ({ error: { message: 'models/gemini-2.0-flash is not found' } }),
    }),
  }), (e) => e.status === 502 && e.code === 'AI_CONFIG_ERROR'
    && e.upstreamStatus === 404 && /not set up correctly/.test(e.message));
  assert.equal(logs.length, 1);
  assert.match(logs[0], /provider=gemini/);
  assert.match(logs[0], /model=gemini-3\.5-flash-lite/);
  assert.match(logs[0], /status=404/);
  assert.match(logs[0], /is not found/);
  assert.ok(!logs[0].includes('secret-test-key'));

  // Rate limit with no fallback key left: 429 with its own code/message.
  await assert.rejects(improveText(input, {
    env: { GROQ_API_KEY: 'groq-test-key' },
    logImpl,
    fetchImpl: async () => ({
      ok: false, status: 429,
      json: async () => ({ error: { message: 'Rate limit reached' } }),
    }),
  }), (e) => e.status === 429 && e.code === 'AI_RATE_LIMITED'
    && /rate limit/.test(e.message));

  // Provider outage: 5xx stays a generic unavailable message.
  await assert.rejects(improveText(input, {
    env: { OPENROUTER_API_KEY: 'or-test-key' },
    logImpl,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
  }), (e) => e.status === 502 && e.code === 'AI_UPSTREAM_ERROR'
    && /unavailable/.test(e.message));

  assert.equal(extractProviderError(
    { error: { message: 'bad key secret-test-key here' } }, 'secret-test-key'),
  'bad key [redacted] here');
  assert.equal(upstreamClientError(401).code, 'AI_CONFIG_ERROR');
  assert.equal(upstreamClientError(429).status, 429);
  assert.equal(upstreamClientError(500).code, 'AI_UPSTREAM_ERROR');
});

// ── Customization ────────────────────────────────────────────────────────

test('customization defaults, color normalization and partial merge', () => {
  assert.deepEqual(validateCustomization(undefined).value, {
    accentColor: '', fontFamily: 'default',
    sections: {
      about: true, skills: true, projects: true,
      experience: true, education: true, contact: true,
    },
  });
  assert.equal(normalizeAccentColor('#AbC'), '#aabbcc');
  assert.equal(normalizeAccentColor('#7C3AED'), '#7c3aed');
  assert.equal(normalizeAccentColor(''), '');
  assert.equal(normalizeAccentColor('red'), null);
  assert.equal(normalizeAccentColor('#12345'), null);
  assert.equal(normalizeAccentColor('javascript:x'), null);

  const base = validateCustomization({
    accentColor: '#111111', fontFamily: 'inter', sections: { about: false },
  }).value;
  const merged = validateCustomization({ sections: { skills: false } }, base).value;
  assert.equal(merged.accentColor, '#111111'); // untouched keys keep base
  assert.equal(merged.fontFamily, 'inter');
  assert.equal(merged.sections.about, false);
  assert.equal(merged.sections.skills, false);
  assert.equal(merged.sections.projects, true);
});

test('invalid customization is rejected (route turns this into 400)', () => {
  assert.equal(validateCustomization({ accentColor: 'purple' }).ok, false);
  assert.equal(validateCustomization({ accentColor: 123 }).ok, false);
  assert.equal(validateCustomization({ fontFamily: 'comic-sans' }).ok, false);
  assert.equal(validateCustomization({ sections: { about: 'yes' } }).ok, false);
  assert.equal(validateCustomization({ sections: [] }).ok, false);
  assert.equal(validateCustomization('dark').ok, false);
  for (const font of ['default', 'inter', 'poppins', 'roboto',
    'montserrat', 'playfair', 'jetbrains-mono']) {
    assert.equal(validateCustomization({ fontFamily: font }).ok, true, font);
  }
});

test('normalizeCustomization repairs legacy/garbage stored values', () => {
  assert.deepEqual(normalizeCustomization(undefined), {
    accentColor: '', fontFamily: 'default',
    sections: { ...DEFAULT_CUSTOMIZATION.sections },
  });
  const fixed = normalizeCustomization({
    accentColor: 'bogus', fontFamily: 'poppins', sections: { contact: false, about: 'x' },
  });
  assert.equal(fixed.accentColor, '');
  assert.equal(fixed.fontFamily, 'poppins');
  assert.equal(fixed.sections.contact, false);
  assert.equal(fixed.sections.about, true);
});

test('snapshots include customization and restore applies it', () => {
  const customization = validateCustomization({
    accentColor: '#7c3aed', fontFamily: 'montserrat', sections: { education: false },
  }).value;
  const snap = buildSnapshot({ fullname: 'Zahra', customization, isPublished: true });
  assert.deepEqual(snap.customization, customization);
  assert.equal(snap.isPublished, undefined);
  assert.deepEqual(restoreFields(snap).customization, customization);
});
