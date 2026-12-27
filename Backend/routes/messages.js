// routes/messages.js - Owner contact inbox (login required)
// Public submissions live in routes/public.js: POST /api/public/contact/:shareId

const express  = require('express');
const router   = express.Router();
const mongoose = require('mongoose');
const Message  = require('../models/Message');
const { protect } = require('../middleware/auth');
const logger = require('../config/logger');

router.use(protect);

// GET /api/messages - newest first (max 100) + unread count
router.get('/', async (req, res) => {
  try {
    const [messages, unreadCount] = await Promise.all([
      Message.find({ owner: req.user._id })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Message.countDocuments({ owner: req.user._id, isRead: false }),
    ]);
    res.json({ success: true, messages, unreadCount });
  } catch (error) {
    logger.error('Inbox fetch failed', error.message);
    res.status(500).json({ error: 'Something went wrong loading messages.' });
  }
});

// PATCH /api/messages/read-all - mark every message read
// (registered before /:id/read so "read-all" is never treated as an id)
router.patch('/read-all', async (req, res) => {
  try {
    await Message.updateMany(
      { owner: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );
    res.json({ success: true, message: 'All messages marked as read.', unreadCount: 0 });
  } catch (error) {
    logger.error('Mark all read failed', error.message);
    res.status(500).json({ error: 'Something went wrong updating messages.' });
  }
});

// PATCH /api/messages/:id/read - mark one message read (owner only)
router.patch('/:id/read', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid message id.' });
    }
    const message = await Message.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { $set: { isRead: true } },
      { new: true }
    ).lean();
    if (!message) return res.status(404).json({ error: 'Message not found.' });
    const unreadCount = await Message.countDocuments({ owner: req.user._id, isRead: false });
    res.json({ success: true, message, unreadCount });
  } catch (error) {
    logger.error('Mark read failed', error.message);
    res.status(500).json({ error: 'Something went wrong updating the message.' });
  }
});

// DELETE /api/messages/:id - delete one message (owner only)
router.delete('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid message id.' });
    }
    const message = await Message.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!message) return res.status(404).json({ error: 'Message not found.' });
    const unreadCount = await Message.countDocuments({ owner: req.user._id, isRead: false });
    res.json({ success: true, message: 'Message deleted.', unreadCount });
  } catch (error) {
    logger.error('Message delete failed', error.message);
    res.status(500).json({ error: 'Something went wrong deleting the message.' });
  }
});

module.exports = router;
