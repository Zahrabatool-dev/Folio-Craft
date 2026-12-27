// utils/customization.js - Portfolio customization validation (Phase 3, pure).
//
// Contract (consistent everywhere: create, update, restore, public):
//  - accentColor: '' (template default) or a #rgb / #rrggbb hex color.
//    Stored normalized to lowercase #rrggbb. Anything else is REJECTED
//    with a 400 by the route (never silently stored).
//  - fontFamily: one of FONT_FAMILIES. Anything else is rejected (400).
//  - sections: booleans for each SECTION_KEYS entry; non-boolean values
//    are rejected (400). Missing keys keep the base value (defaults on
//    create, the portfolio's current value on update), so a partial
//    customization object never resets the rest.
//  - Unknown keys are ignored.

const FONT_FAMILIES = [
  'default', 'inter', 'poppins', 'roboto', 'montserrat', 'playfair', 'jetbrains-mono',
];

const SECTION_KEYS = ['about', 'skills', 'projects', 'experience', 'education', 'contact'];

const DEFAULT_CUSTOMIZATION = Object.freeze({
  accentColor: '',
  fontFamily: 'default',
  sections: Object.freeze({
    about: true, skills: true, projects: true,
    experience: true, education: true, contact: true,
  }),
});

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

// '#AbC' -> '#aabbcc', '#A1B2C3' -> '#a1b2c3', '' -> '', invalid -> null.
function normalizeAccentColor(value) {
  if (value === '') return '';
  if (typeof value !== 'string' || !HEX_COLOR_RE.test(value.trim())) return null;
  let hex = value.trim().slice(1).toLowerCase();
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  return `#${hex}`;
}

function cloneCustomization(c) {
  return {
    accentColor: c.accentColor,
    fontFamily: c.fontFamily,
    sections: { ...c.sections },
  };
}

// Merge a (possibly partial) customization object onto `base`.
// Returns { ok:true, value } or { ok:false, error }.
function validateCustomization(input, base = DEFAULT_CUSTOMIZATION) {
  const value = cloneCustomization(base);
  if (input === undefined) return { ok: true, value };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'customization must be an object.' };
  }
  if (input.accentColor !== undefined) {
    const color = normalizeAccentColor(input.accentColor);
    if (color === null) {
      return { ok: false, error: 'customization.accentColor must be a hex color like #7c3aed, or empty.' };
    }
    value.accentColor = color;
  }
  if (input.fontFamily !== undefined) {
    if (!FONT_FAMILIES.includes(input.fontFamily)) {
      return { ok: false, error: `customization.fontFamily must be one of: ${FONT_FAMILIES.join(', ')}.` };
    }
    value.fontFamily = input.fontFamily;
  }
  if (input.sections !== undefined) {
    if (!input.sections || typeof input.sections !== 'object' || Array.isArray(input.sections)) {
      return { ok: false, error: 'customization.sections must be an object.' };
    }
    for (const key of SECTION_KEYS) {
      const v = input.sections[key];
      if (v === undefined) continue;
      if (typeof v !== 'boolean') {
        return { ok: false, error: `customization.sections.${key} must be true or false.` };
      }
      value.sections[key] = v;
    }
  }
  return { ok: true, value };
}

// Best-effort normalization for data already stored (legacy documents with
// no customization, or values written before validation existed): invalid
// pieces fall back to defaults instead of failing a read.
function normalizeCustomization(stored) {
  const verdict = validateCustomization(stored);
  if (verdict.ok) return verdict.value;
  const value = cloneCustomization(DEFAULT_CUSTOMIZATION);
  if (stored && typeof stored === 'object') {
    const color = normalizeAccentColor(stored.accentColor);
    if (color !== null) value.accentColor = color;
    if (FONT_FAMILIES.includes(stored.fontFamily)) value.fontFamily = stored.fontFamily;
    if (stored.sections && typeof stored.sections === 'object') {
      SECTION_KEYS.forEach((key) => {
        if (typeof stored.sections[key] === 'boolean') value.sections[key] = stored.sections[key];
      });
    }
  }
  return value;
}

module.exports = {
  FONT_FAMILIES,
  SECTION_KEYS,
  DEFAULT_CUSTOMIZATION,
  normalizeAccentColor,
  validateCustomization,
  normalizeCustomization,
};
