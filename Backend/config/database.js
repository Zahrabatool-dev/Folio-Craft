const mongoose = require('mongoose');
const logger   = require('./logger');

// Serverless-safe: cache the connection promise across warm invocations
// so cold starts don't open a new pool every request.
let cached = global.__foliocraftMongoose;
if (!cached) cached = global.__foliocraftMongoose = { conn: null, promise: null };

const connectDB = async () => {
  if (cached.conn && mongoose.connection.readyState === 1) return cached.conn;
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set');
  if (!cached.promise) {
    cached.promise = mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
      family: 4,
    }).then((m) => { logger.db(`Connected \u2192 ${m.connection.host}`); return m; })
      .catch((err) => { cached.promise = null; throw err; });
  }
  cached.conn = await cached.promise;
  return cached.conn;
};

module.exports = connectDB;
