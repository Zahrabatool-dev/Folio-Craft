
const mongoose = require('mongoose');
const crypto = require('crypto');
const { FONT_FAMILIES, normalizeCustomization } = require('../utils/customization');

// ── Skill Sub-Schema ──
const skillSchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true },
  level:    { type: Number, min: 0, max: 100, default: 50 },
  category: { type: String, default: 'Other' }
}, { _id: false });

// ── Project Sub-Schema ──
const projectSchema = new mongoose.Schema({
  title:        { type: String, required: true },
  description:  { type: String },
  tech:         [{ type: String }],
  github:       { type: String },
  live:         { type: String },
  image_base64: { type: String }  
}, { _id: true });

// ── Experience Sub-Schema ──
const experienceSchema = new mongoose.Schema({
  jobTitle:    { type: String, required: true },
  company:     { type: String, required: true },
  description: { type: String }
}, { _id: true });

// ── Education Sub-Schema ──
const educationSchema = new mongoose.Schema({
  degree:    { type: String, required: true },
  institute: { type: String, required: true },
  field:     { type: String }
}, { _id: true });

// ── Analytics View Sub-Schema ──
const viewSchema = new mongoose.Schema({
  date:      { type: Date, default: Date.now },
  country:   { type: String },
  device:    { type: String },      // mobile, desktop, tablet
  referrer:  { type: String },
  // sha256(ip | user-agent | portfolioId | salt) — used only to dedupe
  // repeat views within 30 minutes. The raw IP is never stored, and this
  // hash is never exposed publicly (views are stripped in toPublicObject).
  visitorHash: { type: String }
}, { _id: false });

// ── Customization Sub-Schema (Phase 3) ──
// accentColor: '' = template default, otherwise normalized #rrggbb.
// Validation/sanitization lives in utils/customization.js; the enum and
// match here are the last line of defence at the DB layer.
const customizationSchema = new mongoose.Schema({
  accentColor: {
    type: String,
    default: '',
    validate: {
      validator: (v) => v === '' || /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v),
      message: 'accentColor must be a hex color like #7c3aed, or empty.',
    },
  },
  fontFamily: { type: String, default: 'default', enum: FONT_FAMILIES },
  sections: {
    type: new mongoose.Schema({
      about:      { type: Boolean, default: true },
      skills:     { type: Boolean, default: true },
      projects:   { type: Boolean, default: true },
      experience: { type: Boolean, default: true },
      education:  { type: Boolean, default: true },
      contact:    { type: Boolean, default: true },
    }, { _id: false }),
    default: () => ({}),
  },
}, { _id: false });

// ── Main Portfolio Schema ──
const portfolioSchema = new mongoose.Schema({

  // ── Owner ──
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  // ── Unique Share URL ──
  shareId: {
    type: String,
    unique: true,
    default: () => crypto.randomBytes(9).toString('hex')    
  },

  // ── Personal Info (Step 1) ──
  fullname:       { type: String, trim: true, maxlength: 100 },
  title:          { type: String, maxlength: 150 },
  bio:            { type: String, maxlength: 2000 },
  profile_base64: { type: String },     
  location:       { type: String },
  email:          { type: String },
  phone:          { type: String },
  description:    { type: String, maxlength: 5000 },
  skills_summary: { type: String },

  // ── Skills & Projects (Step 2) ──
  skills:   [skillSchema],
  projects: [projectSchema],

  // ── Experience & Education (Step 3) ──
  experience: [experienceSchema],
  education:  [educationSchema],

  // ── Social Links (Step 4) ──
  linkedin:       { type: String },
  github_social:  { type: String },
  instagram:      { type: String },

  // ── Template (Step 5) ──
  selectedTemplate: {
    type: String,
    default: 'modern-dark',
    enum: [
      'modern-dark', 'minimal-white', 'cyber-neon',
      'creative-gradient', 'split-layout', 'corporate',
      'card-grid', 'cv-single', 'neumorphism', 'terminal'
    ]
  },

  // ── Customization (Phase 3) ──
  customization: { type: customizationSchema, default: () => ({}) },

  // ── Portfolio Settings ──
  portfolioName: {
    type: String,
    default: 'My Portfolio',
    trim: true
  },
  
  isPublished: {          
  type: Boolean,
  default: false
},

  customDomain: { type: String },

  // ── Analytics ──
  views: [viewSchema],
  totalViews: { type: Number, default: 0 },

  // ── SEO ──
  metaTitle:       { type: String },
  metaDescription: { type: String },

}, { timestamps: true });

// ── View Count Update ──
// Atomic update: avoids loading/saving the whole document (base64 images
// included) and losing counts when views arrive at the same time.
// When dedupeCutoff + viewData.visitorHash are given, the update only
// applies if no view from the same visitorHash exists at/after the cutoff,
// so repeat views inside the window never increment totalViews — and two
// simultaneous requests from the same visitor cannot both slip through.
// Returns the update result; matchedCount 0 means "deduped, not counted".
portfolioSchema.statics.recordViewAtomic = function(portfolioId, viewData = {}, dedupeCutoff = null) {
  const filter = { _id: portfolioId };
  if (dedupeCutoff && viewData.visitorHash) {
    filter.views = {
      $not: { $elemMatch: { visitorHash: viewData.visitorHash, date: { $gte: dedupeCutoff } } },
    };
  }
  return this.updateOne(filter, {
    $inc: { totalViews: 1 },
    $push: { views: { $each: [viewData], $slice: -1000 } },
  });
};

portfolioSchema.methods.recordView = async function(viewData = {}, dedupeCutoff = null) {
  return this.constructor.recordViewAtomic(this._id, viewData, dedupeCutoff);
};

// Safe Portfolio Data  //
portfolioSchema.methods.toPublicObject = function() {
  const obj = this.toObject();
  // Analytics data share link pe na dikhao
  delete obj.views;
  delete obj.user;
  delete obj.totalViews;
  delete obj.customDomain;
  delete obj.isPublished;
  delete obj.__v;
  // Always expose a complete, valid customization object, even for legacy
  // documents saved before Phase 3.
  obj.customization = normalizeCustomization(obj.customization);
  return obj;
};

module.exports = mongoose.model('Portfolio', portfolioSchema);
