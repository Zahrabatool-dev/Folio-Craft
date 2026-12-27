// utils/cloudinary.js - Cloudinary signed uploads without a new dependency.
// Only Node builtins at module load; network calls use global fetch
// (Node >= 18). The API secret never leaves the server: uploads are signed
// here and the browser only ever receives the resulting secure_url.

const crypto = require('crypto');

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB decoded
const DATA_URL_RE = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/;

function cloudinaryConfig(env = process.env) {
  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: env.CLOUDINARY_API_KEY || '',
    apiSecret: env.CLOUDINARY_API_SECRET || '',
  };
}

function isConfigured(env = process.env) {
  const c = cloudinaryConfig(env);
  return Boolean(c.cloudName && c.apiKey && c.apiSecret);
}

// Cloudinary signature: sha1 of "k1=v1&k2=v2..." (params sorted by key,
// excluding file/api_key/resource_type/signature) + API secret.
function signParams(params, apiSecret) {
  const toSign = Object.keys(params)
    .filter((k) => !['file', 'api_key', 'resource_type', 'signature'].includes(k))
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(toSign + apiSecret).digest('hex');
}

// Validate an incoming data URL; returns { ok, format, bytes } or
// { ok:false, reason }. Decoded size is computed from the base64 length
// without allocating the buffer.
function validateDataUrlImage(value) {
  if (typeof value !== 'string' || !value) {
    return { ok: false, reason: 'Image is required.' };
  }
  const match = DATA_URL_RE.exec(value.trim());
  if (!match) {
    return { ok: false, reason: 'Image must be a PNG, JPG, WebP or GIF data URL.' };
  }
  const base64 = match[2];
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const bytes = Math.floor((base64.length * 3) / 4) - padding;
  if (bytes <= 0) return { ok: false, reason: 'Image is empty.' };
  if (bytes > MAX_IMAGE_BYTES) {
    return { ok: false, reason: 'Image must be 2MB or smaller.' };
  }
  return { ok: true, format: match[1], bytes };
}

// A stored image value may be a data URL (legacy) or a Cloudinary URL.
// When our cloud name is configured, only OUR cloud's URLs are accepted;
// other hosts/URLs are rejected so portfolios cannot hotlink arbitrary
// images through the profile/project image fields.
function isCloudinaryUrl(value, env = process.env) {
  if (typeof value !== 'string' || !value) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') return false;
  const parts = url.pathname.split('/').filter(Boolean);
  // /<cloud>/image/upload/...
  if (parts.length < 4 || parts[1] !== 'image' || parts[2] !== 'upload') return false;
  const { cloudName } = cloudinaryConfig(env);
  if (cloudName && parts[0] !== cloudName) return false;
  return true;
}

function isAllowedImageValue(value, env = process.env) {
  if (typeof value !== 'string' || !value) return false;
  return /^data:image\/(png|jpe?g|webp|gif);base64,/.test(value) || isCloudinaryUrl(value, env);
}

// https://res.cloudinary.com/<cloud>/image/upload/v123/foliocraft/<uid>/abc.jpg
// -> foliocraft/<uid>/abc   (version + transformation segments dropped)
function extractPublicId(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.hostname !== 'res.cloudinary.com') return null;
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const uploadIdx = parts.indexOf('upload');
  if (uploadIdx === -1 || parts[uploadIdx - 1] !== 'image') return null;
  let rest = parts.slice(uploadIdx + 1);
  while (rest.length > 1 && (/^v\d+$/.test(rest[0]) || rest[0].includes(','))) {
    rest = rest.slice(1);
  }
  if (!rest.length) return null;
  const joined = rest.join('/');
  const publicId = joined.replace(/\.[a-zA-Z0-9]+$/, '');
  return publicId || null;
}

async function uploadDataUrl(dataUrl, { userId, env = process.env, fetchImpl = fetch } = {}) {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig(env);
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `foliocraft/${userId}`;
  const signature = signParams({ folder, timestamp }, apiSecret);
  const form = new FormData();
  form.append('file', dataUrl);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);
  const res = await fetchImpl(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    const err = new Error('Image upload failed.');
    err.status = 502;
    throw err;
  }
  // Never trust the response blindly: the URL must be on Cloudinary's CDN
  // under our own cloud name before we hand it to the frontend/store it.
  if (!isCloudinaryUrl(data.secure_url, env)) {
    const err = new Error('Image upload returned an unexpected URL.');
    err.status = 502;
    throw err;
  }
  return { url: data.secure_url, publicId: data.public_id || extractPublicId(data.secure_url) };
}

// Best-effort delete; returns true/false, never throws. Used when a
// portfolio/account is deleted so hosted images do not linger forever.
async function destroyByUrl(value, { env = process.env, fetchImpl = fetch } = {}) {
  try {
    if (!isConfigured(env) || !isCloudinaryUrl(value, env)) return false;
    const publicId = extractPublicId(value);
    if (!publicId) return false;
    const { cloudName, apiKey, apiSecret } = cloudinaryConfig(env);
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signParams({ public_id: publicId, timestamp }, apiSecret);
    const form = new FormData();
    form.append('public_id', publicId);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
    const res = await fetchImpl(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && (data.result === 'ok' || data.result === 'not found');
  } catch {
    return false;
  }
}

// Collect every Cloudinary URL stored on a portfolio-like object.
function cloudinaryUrlsInPortfolio(portfolio, env = process.env) {
  if (!portfolio) return [];
  const urls = [];
  if (isCloudinaryUrl(portfolio.profile_base64, env)) urls.push(portfolio.profile_base64);
  (portfolio.projects || []).forEach((p) => {
    if (p && isCloudinaryUrl(p.image_base64, env)) urls.push(p.image_base64);
  });
  return [...new Set(urls)];
}

module.exports = {
  MAX_IMAGE_BYTES,
  cloudinaryConfig,
  isConfigured,
  signParams,
  validateDataUrlImage,
  isCloudinaryUrl,
  isAllowedImageValue,
  extractPublicId,
  uploadDataUrl,
  destroyByUrl,
  cloudinaryUrlsInPortfolio,
};
