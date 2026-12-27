// utils/resumeParse.js - Resume PDF import (Phase 3).
//
// The frontend sends JSON { filename, dataBase64 }; the file is decoded in
// memory, text is extracted, heuristically parsed into portfolio fields,
// and then discarded. Nothing is stored.
//
// Text extraction: `unpdf` (maintained, serverless build of Mozilla
// PDF.js, no native deps) is dynamically imported so a runtime that cannot
// load it still boots; if it is unavailable or yields no text, a built-in
// zlib-based extractor (FlateDecode streams, Tj/TJ text operators) runs as
// fallback. Limitations, honestly:
//  - Scanned/image-only PDFs have no text layer: neither extractor can
//    read them (no OCR) and the route returns 422.
//  - The zlib fallback cannot apply ToUnicode CMaps, so PDFs with custom
//    font encodings may extract as garbled characters through it; unpdf
//    handles those correctly, which is why it is preferred.
//  - Multi-column layouts may interleave lines; the parser is heuristic
//    and every field is meant to be reviewed/edited by the user.

const zlib = require('zlib');

const MAX_RESUME_BYTES = 4 * 1024 * 1024; // 4MB decoded
const MIN_TEXT_LENGTH = 40; // below this we treat the PDF as no-text/scanned
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

// Validate { filename, dataBase64 } and decode. Returns
// { ok:true, buffer, bytes } or { ok:false, status, code, error }.
function validateResumePayload(body) {
  const { filename, dataBase64 } = body || {};
  if (filename !== undefined
    && (typeof filename !== 'string' || filename.length > 255
      || (filename && !/\.pdf$/i.test(filename.trim())))) {
    return { ok: false, status: 400, code: 'INVALID_FILENAME', error: 'Please upload a PDF file.' };
  }
  if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
    return { ok: false, status: 400, code: 'RESUME_REQUIRED', error: 'Resume PDF data is required.' };
  }
  let base64 = dataBase64.trim()
    .replace(/^data:application\/pdf;base64,/i, '')
    .replace(/\s+/g, '');
  if (!BASE64_RE.test(base64) || base64.length % 4 === 1) {
    return { ok: false, status: 400, code: 'INVALID_BASE64', error: 'Resume data is not valid base64.' };
  }
  while (base64.length % 4) base64 += '=';
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const bytes = Math.floor((base64.length * 3) / 4) - padding;
  if (bytes <= 0) {
    return { ok: false, status: 400, code: 'RESUME_EMPTY', error: 'Resume file is empty.' };
  }
  if (bytes > MAX_RESUME_BYTES) {
    return { ok: false, status: 413, code: 'RESUME_TOO_LARGE', error: 'Resume PDF must be 4MB or smaller.' };
  }
  const buffer = Buffer.from(base64, 'base64');
  // PDF header magic; spec allows it within the first 1024 bytes.
  if (!buffer.subarray(0, 1024).includes('%PDF-')) {
    return { ok: false, status: 400, code: 'NOT_A_PDF', error: 'That file is not a PDF.' };
  }
  return { ok: true, buffer, bytes: buffer.length };
}

// ── zlib fallback extractor ─────────────────────────────────────────────

function unescapePdfString(s) {
  return s.replace(/\\(\\|\(|\)|n|r|t|b|f|\d{1,3}|\r\n|\n|\r)?/g, (m, esc) => {
    if (esc === undefined) return '';
    switch (esc) {
      case 'n': return '\n';
      case 'r': return '\r';
      case 't': return '\t';
      case 'b': return '\b';
      case 'f': return '\f';
      case '(': case ')': case '\\': return esc;
      default:
        if (/^\d+$/.test(esc)) return String.fromCharCode(parseInt(esc, 8) & 0xff);
        return ''; // line continuation
    }
  });
}

function decodeHexString(hex) {
  const clean = hex.replace(/\s+/g, '');
  const padded = clean.length % 2 ? `${clean}0` : clean;
  const bytes = Buffer.from(padded, 'hex');
  // UTF-16BE (with or without BOM) is common for embedded-font text.
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return Buffer.from(bytes.subarray(2)).swap16().toString('utf16le');
  }
  if (bytes.length >= 4 && bytes[0] === 0 && bytes[2] === 0) {
    return Buffer.from(bytes).swap16().toString('utf16le');
  }
  return bytes.toString('latin1');
}

// Pull text out of one (already inflated) PDF content stream.
function textFromContentStream(content) {
  const out = [];
  // Tokenize the operators we care about, in order.
  const tokenRe = /\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")|\[(?:[^\]]|\](?!\s*TJ))*\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj|\b(?:Td|TD|T\*)\b/g;
  let m;
  while ((m = tokenRe.exec(content)) !== null) {
    const token = m[0];
    if (/^(?:Td|TD|T\*)$/.test(token)) { out.push('\n'); continue; }
    if (m[1] !== undefined) { out.push(decodeHexString(m[1])); continue; }
    if (token.startsWith('[')) {
      // TJ array: concatenate literal/hex strings; large negative kern
      // adjustments usually mark word gaps.
      const parts = token.match(/\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>|-?\d+(?:\.\d+)?/g) || [];
      parts.forEach((part) => {
        if (part.startsWith('(')) out.push(unescapePdfString(part.slice(1, -1)));
        else if (part.startsWith('<')) out.push(decodeHexString(part.slice(1, -1)));
        else if (Number(part) < -120) out.push(' ');
      });
      continue;
    }
    const literal = token.match(/^\((?:\\.|[^\\()])*\)/);
    if (literal) {
      if (/['"]$/.test(token.trim())) out.push('\n');
      out.push(unescapePdfString(literal[0].slice(1, -1)));
    }
  }
  return out.join('');
}

function extractPdfTextZlib(buffer) {
  const latin = buffer.toString('latin1');
  const chunks = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = streamRe.exec(latin)) !== null) {
    const raw = Buffer.from(m[1], 'latin1');
    let content = null;
    try { content = zlib.inflateSync(raw).toString('latin1'); } catch { /* not flate */ }
    if (!content) {
      try { content = zlib.inflateRawSync(raw).toString('latin1'); } catch { /* raw */ }
    }
    if (!content && /(?:Tj|TJ)\b/.test(m[1])) content = m[1]; // uncompressed stream
    if (content) {
      const text = textFromContentStream(content);
      if (text.trim()) chunks.push(text);
    }
  }
  return chunks.join('\n');
}

// ── Preferred extractor (unpdf) with zlib fallback ──────────────────────

async function extractPdfText(buffer) {
  try {
    const { extractText } = await import('unpdf');
    const { text } = await extractText(new Uint8Array(buffer), { mergePages: true });
    if (typeof text === 'string' && text.trim().length >= MIN_TEXT_LENGTH) return text;
    // unpdf read it but found (almost) no text: fall through to zlib in
    // case it does better, then keep whichever found more.
    const fallback = extractPdfTextZlib(buffer);
    return fallback.trim().length > (text || '').trim().length ? fallback : (text || '');
  } catch {
    return extractPdfTextZlib(buffer);
  }
}

// ── Heuristic field parser (pure, exported for tests) ───────────────────

const SECTION_HEADINGS = [
  ['summary', /^(?:professional\s+)?(?:summary|profile|objective|about(?:\s+me)?)\b/i],
  ['skills', /^(?:technical\s+|core\s+|key\s+)?skills?\b|^(?:technologies|tech\s*stack|competencies)\b/i],
  ['experience', /^(?:work\s+|professional\s+|employment\s+)?(?:experience|history)\b|^employment\b/i],
  ['education', /^education\b|^academic\b/i],
  ['projects', /^projects?\b/i],
  ['other', /^(?:certifications?|languages?|interests?|hobbies|references?|achievements?|awards?|publications?|contact)\b/i],
];

const SKILL_CATEGORIES = [
  ['Languages', ['javascript', 'typescript', 'python', 'java', 'c++', 'c#', 'c', 'php', 'ruby', 'go', 'rust', 'kotlin', 'swift', 'sql', 'html', 'css']],
  ['Frontend', ['react', 'angular', 'vue', 'next.js', 'tailwind', 'bootstrap', 'jquery', 'redux', 'sass']],
  ['Backend', ['node.js', 'express', 'django', 'flask', 'laravel', 'spring', 'asp.net', 'rest api', 'graphql', 'fastapi']],
  ['Database', ['mongodb', 'mysql', 'postgresql', 'postgres', 'sqlite', 'redis', 'firebase', 'oracle', 'sql server']],
  ['Tools', ['git', 'github', 'docker', 'kubernetes', 'aws', 'azure', 'gcp', 'linux', 'figma', 'postman', 'vercel', 'ci/cd']],
];
const KNOWN_SKILLS = SKILL_CATEGORIES.flatMap(([category, names]) =>
  names.map((name) => ({ name, category })));

const SKILL_DISPLAY = {
  javascript: 'JavaScript', typescript: 'TypeScript', 'node.js': 'Node.js',
  'next.js': 'Next.js', 'asp.net': 'ASP.NET', 'rest api': 'REST API',
  graphql: 'GraphQL', mongodb: 'MongoDB', mysql: 'MySQL', postgresql: 'PostgreSQL',
  sqlite: 'SQLite', html: 'HTML', css: 'CSS', sql: 'SQL', php: 'PHP',
  aws: 'AWS', gcp: 'GCP', 'ci/cd': 'CI/CD', 'c++': 'C++', 'c#': 'C#',
};
const displaySkill = (name) =>
  SKILL_DISPLAY[name.toLowerCase()]
  || name.replace(/\b\w/g, (c) => c.toUpperCase());

function categorizeSkill(name) {
  const lower = name.toLowerCase();
  const hit = KNOWN_SKILLS.find((s) => s.name === lower);
  return hit ? hit.category : 'Other';
}

function splitSections(lines) {
  const sections = { header: [] };
  let current = 'header';
  lines.forEach((line) => {
    const trimmed = line.trim();
    // A heading is a short line that is (mostly) just the heading text.
    const heading = trimmed.length <= 40
      && SECTION_HEADINGS.find(([, re]) => re.test(trimmed.replace(/[:\-–—]+$/, '')));
    if (heading) {
      current = heading[0];
      sections[current] = sections[current] || [];
      // Keep inline content after "Skills: React, Node" style headings.
      const inline = trimmed.replace(/^[^:]{0,30}:\s*/, '');
      if (inline && inline !== trimmed) sections[current].push(inline);
      return;
    }
    sections[current] = sections[current] || [];
    sections[current].push(line);
  });
  return sections;
}

const DATE_RE = /\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*)?\d{4}\s*(?:-|–|—|to)\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*)?(?:\d{4}|present|current)\b/i;
const TITLE_WORDS = /\b(?:developer|engineer|lecturer|teacher|professor|designer|manager|analyst|intern|consultant|architect|administrator|scientist|specialist|lead|officer|assistant|freelancer)\b/i;

function parseExperience(lines) {
  const entries = [];
  let current = null;
  const push = () => { if (current && (current.jobTitle || current.company)) entries.push(current); };
  lines.map((l) => l.trim()).filter(Boolean).forEach((line) => {
    const clean = line.replace(/^[•\-*·]\s*/, '');
    const isBullet = /^[•\-*·]/.test(line);
    const withoutDate = clean.replace(DATE_RE, '').replace(/[|•·]\s*$/, '').trim();
    // "Job Title at Company" / "Job Title - Company" / "Job Title, Company"
    const pair = !isBullet && withoutDate.match(/^(.{3,80}?)\s+(?:at|@)\s+(.{2,80})$/i)
      || (!isBullet && TITLE_WORDS.test(withoutDate)
        && withoutDate.match(/^(.{3,80}?)\s*(?:[-–—|,])\s*(.{2,80})$/));
    if (pair && TITLE_WORDS.test(pair[1])) {
      push();
      current = { jobTitle: pair[1].trim(), company: pair[2].trim(), description: '' };
      return;
    }
    if (!isBullet && TITLE_WORDS.test(withoutDate) && withoutDate.length <= 80
      && !/[.!?]$/.test(withoutDate)) {
      // Title on its own line; company usually follows on the next line.
      push();
      current = { jobTitle: withoutDate, company: '', description: '' };
      return;
    }
    if (!current) return;
    if (!current.company && !isBullet && clean.length <= 80 && !DATE_RE.test(clean)) {
      current.company = clean.replace(DATE_RE, '').trim();
      return;
    }
    if (DATE_RE.test(clean) && clean.replace(DATE_RE, '').replace(/[|•·\s]/g, '').length < 3) return;
    current.description = `${current.description} ${clean}`.trim().slice(0, 1000);
  });
  push();
  return entries.slice(0, 10).map((e) => ({
    jobTitle: e.jobTitle.slice(0, 150),
    company: (e.company || '').slice(0, 150),
    description: e.description,
  })).filter((e) => e.jobTitle && e.company);
}

const DEGREE_RE = /\b(?:ph\.?\s?d|m\.?\s?phil|master(?:'s)?|m\.?s\.?|m\.?a\.?|mba|bachelor(?:'s)?|b\.?s\.?|b\.?a\.?|b\.?e\.?|bsc|msc|associate|diploma|intermediate|matric(?:ulation)?|f\.?sc|a-?levels?|o-?levels?)\b/i;
const INSTITUTE_RE = /\b(?:university|college|institute|school|academy|polytechnic)\b/i;

function parseEducation(lines) {
  const entries = [];
  let pending = null;
  const push = () => { if (pending && pending.degree) entries.push(pending); pending = null; };
  lines.map((l) => l.trim()).filter(Boolean).forEach((line) => {
    const clean = line.replace(/^[•\-*·]\s*/, '').replace(DATE_RE, '').trim();
    if (!clean) return;
    if (DEGREE_RE.test(clean)) {
      push();
      // "BS Computer Science, Some University" / "BS in CS - University"
      const parts = clean.split(/\s*(?:,|[-–—|])\s*/).filter(Boolean);
      const degreePart = parts.find((p) => DEGREE_RE.test(p)) || parts[0];
      const institutePart = parts.find((p) => p !== degreePart && INSTITUTE_RE.test(p)) || '';
      const fieldMatch = degreePart.match(/\bin\s+(.+)$/i)
        || degreePart.match(/^(?:b\.?s\.?|m\.?s\.?|bsc|msc|bachelor(?:'s)?|master(?:'s)?)\s+(?:of\s+\w+\s+in\s+)?(.{3,60})$/i);
      pending = {
        degree: degreePart.trim().slice(0, 150),
        institute: institutePart.trim().slice(0, 150),
        field: fieldMatch ? fieldMatch[1].trim().slice(0, 100) : '',
      };
      return;
    }
    if (pending && !pending.institute && INSTITUTE_RE.test(clean)) {
      pending.institute = clean.slice(0, 150);
    }
  });
  push();
  return entries.slice(0, 10)
    .map((e) => ({ ...e, institute: e.institute || '' }))
    .filter((e) => e.degree && e.institute);
}

function parseSkills(sectionLines, fullText) {
  const names = [];
  const seen = new Set();
  const add = (raw) => {
    const name = String(raw || '').trim().replace(/\.$/, '');
    if (!name || name.length > 50 || seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    names.push(name);
  };
  (sectionLines || []).forEach((line) => {
    line.replace(/^[•\-*·]\s*/, '')
      .split(/[,•|;·/]|\s{2,}/)
      .forEach((part) => {
        // Drop "Category:" prefixes like "Frontend: React".
        add(part.replace(/^[a-zA-Z ]{2,25}:\s*/, ''));
      });
  });
  if (!names.length) {
    // No skills section: scan the whole text for known skills.
    const lower = ` ${fullText.toLowerCase()} `;
    KNOWN_SKILLS.forEach(({ name }) => {
      const re = new RegExp(`(?<![a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`);
      if (re.test(lower)) add(displaySkill(name));
    });
  }
  return names.slice(0, 30).map((name) => ({
    name: displaySkill(name).slice(0, 80),
    level: 70,
    category: categorizeSkill(name),
  }));
}

function parseResumeText(text) {
  const raw = String(text || '');
  const lines = raw.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trimEnd());
  const nonEmpty = lines.filter((l) => l.trim());
  const sections = splitSections(lines);
  const warnings = [];

  const email = (raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/) || [''])[0];
  const phoneMatch = raw.match(/(?:\+\d{1,3}[\s-]?)?(?:\(?\d{3,4}\)?[\s-]?){2,3}\d{3,4}\b/);
  const phone = phoneMatch && phoneMatch[0].replace(/\D/g, '').length >= 9
    ? phoneMatch[0].trim() : '';
  const linkedinMatch = raw.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9\-_%]+/i);
  const githubMatch = raw.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?/i);
  const toHttps = (m) => (m ? `https://${m[0].replace(/^https?:\/\//i, '')}` : '');

  // Name: first header line that looks like a person's name (2-4 words,
  // letters only, no contact details / headings / "resume").
  let fullname = '';
  let title = '';
  let location = '';
  const headerLines = (sections.header || []).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < Math.min(headerLines.length, 8) && !fullname; i += 1) {
    const line = headerLines[i];
    if (/[@\d]|https?:|www\.|resume|curriculum|\bcv\b/i.test(line)) continue;
    if (/^[A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){1,3}$/.test(line)
      && !TITLE_WORDS.test(line)) {
      fullname = line;
      const next = headerLines[i + 1] || '';
      if (next && next.length <= 80 && !/[@\d]|https?:|www\./i.test(next)
        && (TITLE_WORDS.test(next) || /^[A-Za-z][A-Za-z /&-]+$/.test(next))) {
        title = next;
      }
    }
  }
  // Location: "City, Country/State" style line in the header.
  const locationLine = headerLines.find((l) =>
    /^[A-Za-z][A-Za-z .'-]+,\s*[A-Za-z][A-Za-z .'-]+$/.test(l)
    && l !== fullname && !TITLE_WORDS.test(l));
  if (locationLine) location = locationLine;

  const bio = (sections.summary || []).map((l) => l.trim()).filter(Boolean)
    .join(' ').slice(0, 2000);
  const skills = parseSkills(sections.skills, raw);
  const experience = parseExperience(sections.experience || []);
  const education = parseEducation(sections.education || []);

  if (!fullname) warnings.push('Could not detect a name; please fill it in.');
  if (!email) warnings.push('Could not detect an email address.');
  if (!skills.length) warnings.push('No skills detected; please add them manually.');
  if (!experience.length) warnings.push('No work experience detected.');
  if (!education.length) warnings.push('No education detected.');
  warnings.push('Imported fields are best-effort guesses from the PDF text; please review before saving.');

  return {
    fields: {
      fullname: fullname.slice(0, 100),
      title: title.slice(0, 150),
      email,
      phone,
      location,
      linkedin: toHttps(linkedinMatch),
      github_social: toHttps(githubMatch),
      bio,
      skills,
      experience,
      education,
    },
    warnings,
    textLength: raw.trim().length,
  };
}

module.exports = {
  MAX_RESUME_BYTES,
  MIN_TEXT_LENGTH,
  validateResumePayload,
  extractPdfText,
  extractPdfTextZlib,
  parseResumeText,
};
