const jwt    = require('jsonwebtoken');
const User   = require('../models/User');
const logger = require('../config/logger');

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Login required, token not found.' });
    }
    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Session has expired, please login again.' });
      }
      return res.status(401).json({ error: 'Invalid token. please login again.' });
    }
    const user = await User.findById(decoded.id).select('-password');
    if (!user) return res.status(401).json({ error: 'User not found.' });
    // Tokens issued before a password change/reset carry an old version.
    if ((decoded.tv || 0) !== (user.tokenVersion || 0)) {
      return res.status(401).json({ error: 'Session has expired, please login again.' });
    }
    req.user = user;
    next();
  } catch (error) {
    logger.error('Auth middleware error', error.message);
    res.status(500).json({ error: 'Something wrong with authentication.' });
  }
};

const generateToken = (user) => {
  const id = user && user._id ? user._id : user;
  const tv = user && user.tokenVersion ? user.tokenVersion : 0;
  return jwt.sign({ id, tv }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
};

module.exports = { protect, generateToken };
