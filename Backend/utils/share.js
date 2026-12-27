// utils/share.js - Share URL construction (pure).
// shareUrl prefers the pretty /p/<username> slug when the owner has set a
// username; the unguessable /p/<shareId> link keeps working either way.

function buildShareUrls(frontendUrl, portfolio, username) {
  const base = String(frontendUrl || '').replace(/\/$/, '');
  const shareId = portfolio && portfolio.shareId ? portfolio.shareId : null;
  const slugUrl = username ? `${base}/p/${username}` : null;
  return {
    shareUrl: slugUrl || (shareId ? `${base}/p/${shareId}` : null),
    slugUrl,
    shareId,
  };
}

module.exports = { buildShareUrls };
