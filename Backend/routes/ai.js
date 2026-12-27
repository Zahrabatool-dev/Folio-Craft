// routes/ai.js - Phase 3 AI text improvement (login required, stricter
// rate limit in server.js: 20/hour). Cookie-authenticated mutations need
// the X-FolioCraft-Client header, enforced by protect.
//
// POST /api/ai/improve { kind:'bio'|'project', text, title?, length? }
//   length: 'short' | 'medium' (default 'medium')
//   -> { success:true, kind, text }   (text = rewritten plain text)
//   Errors: 400 invalid input, 501 AI not configured
//           ({ code:'AI_NOT_CONFIGURED' } when none of GEMINI_API_KEY,
//           GROQ_API_KEY or OPENROUTER_API_KEY is set),
//           429 upstream rate limit ({ code:'AI_RATE_LIMITED' }),
//           502 bad key/model ({ code:'AI_CONFIG_ERROR' }) or provider
//           outage ({ code:'AI_UPSTREAM_ERROR' }). Provider details are
//           logged server-side only, never returned to the client.

const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const { validateImproveInput, improveText } = require('../utils/aiImprove');
const logger = require('../config/logger');

router.use(protect);

router.post('/improve', async (req, res) => {
  try {
    const verdict = validateImproveInput(req.body);
    if (!verdict.ok) return res.status(400).json({ error: verdict.error });
    const { kind, text } = await improveText(verdict.value);
    res.json({ success: true, kind, text });
  } catch (error) {
    if (error.status) {
      if (error.code && error.code !== 'AI_NOT_CONFIGURED') {
        logger.error('AI improve failed provider=' + (error.provider || 'none')
          + ' status=' + (error.upstreamStatus || error.status)
          + ' code=' + error.code);
      }
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    logger.error('AI improve failed', error.message);
    res.status(502).json({ error: 'AI improvement failed. Please try again.', code: 'AI_UPSTREAM_ERROR' });
  }
});

module.exports = router;
