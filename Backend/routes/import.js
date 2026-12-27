// routes/import.js - Phase 3 imports (login required, rate-limited in
// server.js). Cookie-authenticated mutations need the X-FolioCraft-Client
// header, enforced by the protect middleware like every other route.
//
// POST /api/import/github { username }
//   -> { success:true, username, count, projects:[{ title, description,
//        tech[], github, live, stars, language, updatedAt }] }
//   Errors: 400 invalid username, 404 GitHub user not found,
//           429 GitHub rate limit, 502 upstream failure.
// POST /api/import/resume { filename, dataBase64 }  (PDF, max 4MB decoded)
//   -> { success:true, fields:{ fullname, title, email, phone, location,
//        linkedin, github_social, bio, skills:[{name,level,category}],
//        experience:[{jobTitle,company,description}],
//        education:[{degree,institute,field}] }, warnings:[], textLength }
//   Errors: 400 not a PDF / bad payload, 413 over 4MB,
//           422 no extractable text (scanned/image-only PDF).
//   The uploaded file is parsed in memory and never stored.

const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const { fetchGithubProjects } = require('../utils/githubImport');
const {
  MIN_TEXT_LENGTH, validateResumePayload, extractPdfText, parseResumeText,
} = require('../utils/resumeParse');
const logger = require('../config/logger');

router.use(protect);

router.post('/github', async (req, res) => {
  try {
    const { username, projects } = await fetchGithubProjects(req.body && req.body.username);
    res.json({ success: true, username, count: projects.length, projects });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    logger.error('GitHub import failed', error.message);
    res.status(502).json({ error: 'GitHub import failed. Please try again.', code: 'GITHUB_UPSTREAM_ERROR' });
  }
});

router.post('/resume', async (req, res) => {
  try {
    const verdict = validateResumePayload(req.body);
    if (!verdict.ok) {
      return res.status(verdict.status).json({ error: verdict.error, code: verdict.code });
    }
    const text = await extractPdfText(verdict.buffer);
    if (!text || text.trim().length < MIN_TEXT_LENGTH) {
      return res.status(422).json({
        error: 'No readable text found in this PDF. It may be a scanned image; please use a text-based PDF or fill the form manually.',
        code: 'RESUME_NO_TEXT',
      });
    }
    const { fields, warnings, textLength } = parseResumeText(text);
    res.json({ success: true, fields, warnings, textLength });
  } catch (error) {
    logger.error('Resume import failed', error.message);
    res.status(500).json({ error: 'Resume import failed. Please try again.' });
  }
});

module.exports = router;
