// routes/uploads.js - Phase 2 image hosting (Cloudinary).
// POST /api/uploads/image { image: <data URL>, kind? }
// The browser sends the (already resized) image as a data URL; the server
// signs and forwards it to Cloudinary so the API secret never reaches the
// frontend. Returns a CDN URL the frontend stores in profile_base64 /
// projects[].image_base64 instead of a multi-MB base64 string.

const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const { isConfigured, validateDataUrlImage, uploadDataUrl } = require('../utils/cloudinary');
const logger = require('../config/logger');

router.use(protect);

router.post('/image', async (req, res) => {
  try {
    if (!isConfigured()) {
      return res.status(501).json({
        error: 'Image hosting is not configured.',
        code: 'CLOUDINARY_NOT_CONFIGURED',
      });
    }
    const { image, kind } = req.body || {};
    if (kind !== undefined && (typeof kind !== 'string' || kind.length > 30)) {
      return res.status(400).json({ error: 'Invalid image kind.' });
    }
    const verdict = validateDataUrlImage(image);
    if (!verdict.ok) {
      const status = verdict.reason.includes('2MB') ? 413 : 400;
      return res.status(status).json({ error: verdict.reason });
    }
    const { url, publicId } = await uploadDataUrl(image, { userId: req.user._id });
    res.json({ success: true, url, publicId });
  } catch (error) {
    logger.error('Image upload failed', error.message);
    res.status(error.status || 500).json({ error: 'Image upload failed. Please try again.' });
  }
});

module.exports = router;
