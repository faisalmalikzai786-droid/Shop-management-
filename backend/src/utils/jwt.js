const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const AppError = require('./AppError');

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      'JWT_SECRET must be set in backend/.env and be at least 32 characters.'
    );
  }
  return secret;
};

const getJwtExpiresIn = () => process.env.JWT_EXPIRES_IN || '8h';

/**
 * Sign an access token for an authenticated user.
 * Payload contains only non-sensitive identity claims.
 */
const signAccessToken = (user) => {
  const payload = {
    sub: String(user.id ?? user._id),
    role: user.role,
    username: user.username,
  };

  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: getJwtExpiresIn(),
  });
};

const verifyAccessToken = (token) => {
  try {
    return jwt.verify(token, getJwtSecret());
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AppError('Session expired. Please log in again.', 401);
    }
    throw new AppError('Invalid or missing authentication token.', 401);
  }
};

/**
 * Create a random CSRF token for double-submit cookie protection.
 */
const createCsrfToken = () => crypto.randomBytes(32).toString('hex');

const getCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'strict' : 'lax',
    maxAge: parseExpiryToMs(getJwtExpiresIn()),
    path: '/',
  };
};

const getCsrfCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: false,
    secure: isProduction,
    sameSite: isProduction ? 'strict' : 'lax',
    maxAge: parseExpiryToMs(getJwtExpiresIn()),
    path: '/',
  };
};

/**
 * Parse simple JWT expiry strings (e.g. 8h, 30m, 7d) into milliseconds.
 */
const parseExpiryToMs = (value) => {
  if (!value || typeof value !== 'string') return 8 * 60 * 60 * 1000;
  const match = /^(\d+)([smhd])$/i.exec(value.trim());
  if (!match) return 8 * 60 * 60 * 1000;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return amount * multipliers[unit];
};

module.exports = {
  signAccessToken,
  verifyAccessToken,
  createCsrfToken,
  getCookieOptions,
  getCsrfCookieOptions,
  getJwtExpiresIn,
};
