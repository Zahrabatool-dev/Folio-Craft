const mongoose = require('mongoose');

// ── Contact Message (sent from a public portfolio page) ──
const messageSchema = new mongoose.Schema({
  portfolio: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Portfolio',
    required: true,
  },
  // Denormalised owner so inbox queries never need a join.
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  senderName: {
    type: String,
    required: [true, 'Name is required.'],
    trim: true,
    maxlength: [100, 'Name cannot exceed 100 characters.'],
  },
  senderEmail: {
    type: String,
    required: [true, 'Email is required.'],
    trim: true,
    lowercase: true,
    maxlength: [254, 'Email is too long.'],
    match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address.'],
  },
  message: {
    type: String,
    required: [true, 'Message is required.'],
    trim: true,
    maxlength: [2000, 'Message cannot exceed 2000 characters.'],
  },
  isRead: {
    type: Boolean,
    default: false,
  },
}, { timestamps: true });

messageSchema.index({ owner: 1, createdAt: -1 });
messageSchema.index({ owner: 1, isRead: 1 });

module.exports = mongoose.model('Message', messageSchema);
