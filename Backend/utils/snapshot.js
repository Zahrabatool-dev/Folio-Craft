// utils/snapshot.js - Portfolio version-history snapshots (pure).
// A snapshot is the portfolio's CONTENT only: identity/publishing/analytics
// fields (shareId, isPublished, views, totalViews, user, timestamps) are
// never snapshotted and never restored, so restoring an old version can
// not unpublish a portfolio, resurrect an old share link, or rewind views.

const crypto = require('crypto');

const CONTENT_FIELDS = [
  'portfolioName', 'fullname', 'title', 'bio', 'profile_base64',
  'location', 'email', 'phone', 'description', 'skills_summary',
  'skills', 'projects', 'experience', 'education',
  'linkedin', 'github_social', 'instagram', 'selectedTemplate', 'customization',
  'metaTitle', 'metaDescription',
];

const MAX_VERSIONS_PER_PORTFOLIO = 10;

function buildSnapshot(portfolio) {
  const source = portfolio && typeof portfolio.toObject === 'function'
    ? portfolio.toObject()
    : (portfolio || {});
  const snapshot = {};
  CONTENT_FIELDS.forEach((field) => {
    if (source[field] !== undefined) {
      // Deep-copy via JSON so later edits to the live document (or mongoose
      // subdocuments) can never mutate a stored snapshot.
      snapshot[field] = JSON.parse(JSON.stringify(source[field]));
    }
  });
  return snapshot;
}

// Stable stringify (sorted keys) so hash comparison is order-insensitive.
function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function snapshotHash(snapshot) {
  return crypto.createHash('sha256').update(stableStringify(snapshot || {})).digest('hex');
}

// Dedupe: skip saving a version identical to the most recent one.
function shouldSnapshot(latestSnapshot, newSnapshot) {
  if (!latestSnapshot) return true;
  return snapshotHash(latestSnapshot) !== snapshotHash(newSnapshot);
}

function snapshotSummary(snapshot) {
  const s = snapshot || {};
  return {
    fullname: s.fullname || '',
    selectedTemplate: s.selectedTemplate || '',
    portfolioName: s.portfolioName || '',
  };
}

// Pick only content fields out of a stored snapshot for restore.
function restoreFields(snapshot) {
  const out = {};
  CONTENT_FIELDS.forEach((field) => {
    if (snapshot && snapshot[field] !== undefined) {
      out[field] = JSON.parse(JSON.stringify(snapshot[field]));
    }
  });
  return out;
}

module.exports = {
  CONTENT_FIELDS,
  MAX_VERSIONS_PER_PORTFOLIO,
  buildSnapshot,
  stableStringify,
  snapshotHash,
  shouldSnapshot,
  snapshotSummary,
  restoreFields,
};
