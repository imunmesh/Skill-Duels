const rateLimit = require('express-rate-limit');

/**
 * General API rate limiter (NFR-03)
 * Limits requests to 100 per minute per IP across /api endpoints
 */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after a minute.',
  },
});

/**
 * Strict authentication limiter (NFR-03)
 * Limits login & registration to 10 requests per minute per IP.
 * Uses a generic message that does not leak account existence.
 */
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again after a minute.',
  },
});

module.exports = {
  apiLimiter,
  authLimiter,
};
