const rateLimit = require('express-rate-limit');

/**
 * Basic login rate limiter to slow credential stuffing.
 * Compatible with Express; uses IP as the default key.
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Higher ceiling in development so regression scripts are not blocked
  max: process.env.NODE_ENV === 'production' ? 20 : 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again later.',
  },
});

module.exports = {
  loginLimiter,
};
