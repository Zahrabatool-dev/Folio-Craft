const mongoose = require('mongoose');

// ── Portfolio Version History ──
// One document per saved snapshot of a portfolio's content fields
// (see utils/snapshot.js). Capped at 10 per portfolio, oldest pruned.
// Snapshots never contain shareId/isPublished/views, so restoring one
// cannot change publishing state or analytics.
const portfolioVersionSchema = new mongoose.Schema({
  portfolio: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Portfolio',
    required: true,
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  snapshot: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
    default: {},
  },
  // 'save' | 'publish' | 'pre-restore'
  reason: {
    type: String,
    default: 'save',
    maxlength: 50,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

portfolioVersionSchema.index({ portfolio: 1, createdAt: -1 });
portfolioVersionSchema.index({ owner: 1, createdAt: -1 });

module.exports = mongoose.model('PortfolioVersion', portfolioVersionSchema);
