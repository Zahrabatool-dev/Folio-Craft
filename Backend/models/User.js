const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

const userSchema = new mongoose.Schema({

  // ── Basic Info ──
  name: {
    type: String,
    required: [true, 'Name is required.'],
    trim: true,
    maxlength: [100, 'Name cannot exceed 100 characters']
  },

  email: {
    type: String,
    required: [true, 'Email not required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^\S+@\S+\.\S+$/, 'Add correct email address']
  },

  password: {
    type: String,
    required: false,
    minlength: [6, 'Password length should be minimum 6'],
    select: false
  },
  
  // ── Username slug (/p/<username>) ──
  // No default: the sparse unique index must skip users who never set one
  // (a stored null would be indexed and collide). Validation lives in
  // utils/slug.js and is enforced by PUT /api/auth/username.
  username: {
    type: String,
    unique: true,
    sparse: true,
    lowercase: true,
    trim: true,
    minlength: 3,
    maxlength: 30
  },

  // ── Account Status ──
  isVerified: {
    type: Boolean,
    default: false
  },

  // True only for email/password accounts registered after Phase 2.
  // Grandfather rule: undefined/false (pre-Phase-2 and Google accounts)
  // means "treated as verified" - publishing is never blocked for them.
  verificationRequired: {
    type: Boolean,
    default: false
  },

  // sha256 hash of the emailed token (raw token is never stored)
  verificationToken: String,
  verificationTokenExpires: Date,
  resetPasswordToken: String,
  resetPasswordExpires: Date,

  // ── Refresh sessions (Phase 2 cookie auth) ──
  // One entry per logged-in browser/device. Only the sha256 hash of each
  // refresh token is stored. select:false so it never leaks by accident;
  // code that issues/rotates/revokes sessions must select('+refreshSessions').
  refreshSessions: {
    type: [{
      jti: String,
      tokenHash: String,
      createdAt: Date,
      lastUsedAt: Date,
      expiresAt: Date
    }],
    select: false,
    default: []
  },

  // ── Analytics ──
  totalViews: {
    type: Number,
    default: 0
  },

 // ── Google Auth ──
  googleId: {
    type: String,
    sparse: true,
    unique: true,
    default: null
  },

  // Bumped on password change/reset so old JWTs stop working
  tokenVersion: {
    type: Number,
    default: 0
  },

  avatar: {
    type: String,
    default: null
  },

  // ── Timestamps ──
}, { timestamps: true });

// ── Password Hash ── //
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();

  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// ── Password Compare Method ──
userSchema.methods.comparePassword = async function(enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// ── Safe User Object (password hide) ──
userSchema.methods.toSafeObject = function() {
  const obj = this.toObject();
  delete obj.password;
  delete obj.verificationToken;
  delete obj.verificationTokenExpires;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpires;
  delete obj.refreshSessions;
  // Always present for the frontend, even on pre-Phase-2 documents.
  obj.username = obj.username || null;
  obj.isVerified = Boolean(obj.isVerified);
  obj.verificationRequired = Boolean(obj.verificationRequired);
  return obj;
};

module.exports = mongoose.model('User', userSchema);
