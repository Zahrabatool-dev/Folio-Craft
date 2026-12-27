const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const {
  isConfigured, signParams, validateDataUrlImage, isCloudinaryUrl,
  isAllowedImageValue, extractPublicId, cloudinaryUrlsInPortfolio,
  destroyByUrl, MAX_IMAGE_BYTES,
} = require('../utils/cloudinary');

const ENV = {
  CLOUDINARY_CLOUD_NAME: 'foliocraft-demo',
  CLOUDINARY_API_KEY: 'key123',
  CLOUDINARY_API_SECRET: 'secret456',
};

test('isConfigured requires all three env vars', () => {
  assert.equal(isConfigured(ENV), true);
  assert.equal(isConfigured({}), false);
  assert.equal(isConfigured({ CLOUDINARY_CLOUD_NAME: 'x', CLOUDINARY_API_KEY: 'y' }), false);
});

test('signParams: sorted k=v joined with &, sha1 with secret appended', () => {
  const expected = crypto.createHash('sha1')
    .update('folder=foliocraft/u1&timestamp=1700000000' + 'secret456')
    .digest('hex');
  assert.equal(signParams({ timestamp: 1700000000, folder: 'foliocraft/u1' }, 'secret456'), expected);
  // api_key/file/signature are excluded from the signed string.
  assert.equal(
    signParams({ folder: 'foliocraft/u1', timestamp: 1700000000, api_key: 'k', file: 'x' }, 'secret456'),
    expected
  );
});

test('validateDataUrlImage accepts png/jpg/webp/gif and enforces 2MB', () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(validateDataUrlImage(tinyPng).ok, true);
  assert.equal(validateDataUrlImage('data:image/jpeg;base64,/9j/4AAQ').ok, true);
  assert.equal(validateDataUrlImage('data:image/webp;base64,UklGRg==').ok, true);
  assert.equal(validateDataUrlImage('data:image/gif;base64,R0lGODlh').ok, true);
  assert.equal(validateDataUrlImage('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
  assert.equal(validateDataUrlImage('https://example.com/x.png').ok, false);
  assert.equal(validateDataUrlImage('').ok, false);
  assert.equal(validateDataUrlImage(null).ok, false);
  const oversized = 'data:image/png;base64,' + 'A'.repeat(Math.ceil((MAX_IMAGE_BYTES + 1) * 4 / 3));
  const verdict = validateDataUrlImage(oversized);
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /2MB/);
});

test('isCloudinaryUrl checks host, path shape and our cloud name', () => {
  const good = 'https://res.cloudinary.com/foliocraft-demo/image/upload/v1700/foliocraft/u1/abc.jpg';
  assert.equal(isCloudinaryUrl(good, ENV), true);
  assert.equal(isCloudinaryUrl(good, {}), true); // unconfigured: host+shape still checked
  assert.equal(isCloudinaryUrl('https://res.cloudinary.com/other-cloud/image/upload/v1/x.jpg', ENV), false);
  assert.equal(isCloudinaryUrl('http://res.cloudinary.com/foliocraft-demo/image/upload/v1/x.jpg', ENV), false);
  assert.equal(isCloudinaryUrl('https://evil.example.com/foliocraft-demo/image/upload/v1/x.jpg', ENV), false);
  assert.equal(isCloudinaryUrl('https://res.cloudinary.com/foliocraft-demo/video/upload/v1/x.mp4', ENV), false);
  assert.equal(isCloudinaryUrl('not a url', ENV), false);
  assert.equal(isCloudinaryUrl('', ENV), false);
});

test('isAllowedImageValue: data URL or our Cloudinary URL only', () => {
  assert.equal(isAllowedImageValue('data:image/png;base64,iVBORw0KGgo=', ENV), true);
  assert.equal(isAllowedImageValue('https://res.cloudinary.com/foliocraft-demo/image/upload/v1/a.png', ENV), true);
  assert.equal(isAllowedImageValue('https://example.com/a.png', ENV), false);
  assert.equal(isAllowedImageValue('javascript:alert(1)', ENV), false);
  assert.equal(isAllowedImageValue('', ENV), false);
});

test('extractPublicId strips version/transformations and extension', () => {
  assert.equal(
    extractPublicId('https://res.cloudinary.com/foliocraft-demo/image/upload/v1700/foliocraft/u1/abc.jpg'),
    'foliocraft/u1/abc'
  );
  assert.equal(
    extractPublicId('https://res.cloudinary.com/foliocraft-demo/image/upload/w_400,h_400/v1700/foliocraft/u1/abc.png'),
    'foliocraft/u1/abc'
  );
  assert.equal(extractPublicId('https://example.com/image/upload/v1/x.jpg'), null);
  assert.equal(extractPublicId('garbage'), null);
});

test('cloudinaryUrlsInPortfolio collects profile + project images, deduped', () => {
  const a = 'https://res.cloudinary.com/foliocraft-demo/image/upload/v1/foliocraft/u1/a.jpg';
  const b = 'https://res.cloudinary.com/foliocraft-demo/image/upload/v1/foliocraft/u1/b.jpg';
  const urls = cloudinaryUrlsInPortfolio({
    profile_base64: a,
    projects: [{ image_base64: b }, { image_base64: a }, { image_base64: 'data:image/png;base64,x' }, {}],
  }, ENV);
  assert.deepEqual(urls.sort(), [a, b].sort());
  assert.deepEqual(cloudinaryUrlsInPortfolio(null, ENV), []);
});

test('destroyByUrl is best-effort: false when unconfigured, never throws', async () => {
  const url = 'https://res.cloudinary.com/foliocraft-demo/image/upload/v1/foliocraft/u1/a.jpg';
  assert.equal(await destroyByUrl(url, { env: {} }), false);
  assert.equal(await destroyByUrl('https://example.com/x.jpg', { env: ENV }), false);
  const failingFetch = async () => { throw new Error('network down'); };
  assert.equal(await destroyByUrl(url, { env: ENV, fetchImpl: failingFetch }), false);
  let seenUrl = null;
  const okFetch = async (u) => {
    seenUrl = u;
    return { ok: true, json: async () => ({ result: 'ok' }) };
  };
  assert.equal(await destroyByUrl(url, { env: ENV, fetchImpl: okFetch }), true);
  assert.match(seenUrl, /api\.cloudinary\.com\/v1_1\/foliocraft-demo\/image\/destroy$/);
});
