const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildSnapshot, snapshotHash, shouldSnapshot, snapshotSummary, restoreFields,
} = require('../utils/snapshot');
const { buildShareUrls } = require('../utils/share');

const portfolio = {
  _id: 'p1', user: 'u1', shareId: 'abc123', isPublished: true,
  views: [{ date: '2026-01-01' }], totalViews: 42,
  fullname: 'Zahra Batool', selectedTemplate: 'modern-dark',
  portfolioName: 'My Portfolio', bio: 'hello',
  skills: [{ name: 'JS', level: 90, category: 'Web' }],
  projects: [{ title: 'FolioCraft', image_base64: 'data:image/png;base64,x' }],
};

test('buildSnapshot keeps content only, drops identity/publishing/analytics', () => {
  const snap = buildSnapshot(portfolio);
  assert.equal(snap.fullname, 'Zahra Batool');
  assert.equal(snap.selectedTemplate, 'modern-dark');
  for (const banned of ['_id', 'user', 'shareId', 'isPublished', 'views', 'totalViews']) {
    assert.equal(snap[banned], undefined, banned);
  }
  // Deep copy: mutating the source afterwards does not touch the snapshot.
  portfolio.skills[0].name = 'Changed';
  assert.equal(snap.skills[0].name, 'JS');
  portfolio.skills[0].name = 'JS';
});

test('snapshotHash is key-order insensitive; dedupe skips identical', () => {
  const a = { fullname: 'A', bio: 'b', skills: [{ name: 'x', level: 1 }] };
  const b = { skills: [{ level: 1, name: 'x' }], bio: 'b', fullname: 'A' };
  assert.equal(snapshotHash(a), snapshotHash(b));
  assert.equal(shouldSnapshot(a, b), false);
  assert.equal(shouldSnapshot(a, { ...a, bio: 'different' }), true);
  assert.equal(shouldSnapshot(null, a), true);
  assert.equal(shouldSnapshot(undefined, a), true);
});

test('snapshotSummary + restoreFields only expose/apply content', () => {
  const snap = buildSnapshot(portfolio);
  assert.deepEqual(snapshotSummary(snap), {
    fullname: 'Zahra Batool',
    selectedTemplate: 'modern-dark',
    portfolioName: 'My Portfolio',
  });
  assert.deepEqual(snapshotSummary(null), { fullname: '', selectedTemplate: '', portfolioName: '' });
  const fields = restoreFields({ ...snap, isPublished: false, shareId: 'evil', views: [] });
  assert.equal(fields.fullname, 'Zahra Batool');
  assert.equal(fields.isPublished, undefined);
  assert.equal(fields.shareId, undefined);
  assert.equal(fields.views, undefined);
});

test('buildShareUrls prefers the username slug, keeps shareId fallback', () => {
  const base = 'https://folio-craft-6frg.vercel.app/';
  assert.deepEqual(buildShareUrls(base, { shareId: 'abc123' }, 'zahra'), {
    shareUrl: 'https://folio-craft-6frg.vercel.app/p/zahra',
    slugUrl: 'https://folio-craft-6frg.vercel.app/p/zahra',
    shareId: 'abc123',
  });
  assert.deepEqual(buildShareUrls(base, { shareId: 'abc123' }, null), {
    shareUrl: 'https://folio-craft-6frg.vercel.app/p/abc123',
    slugUrl: null,
    shareId: 'abc123',
  });
  assert.deepEqual(buildShareUrls(base, {}, undefined), {
    shareUrl: null, slugUrl: null, shareId: null,
  });
});
