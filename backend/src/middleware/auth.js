const { getModels } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyAccessToken } = require('../utils/jwt');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Extract JWT from Authorization Bearer header or HttpOnly cookie.
 */
const extractToken = (req) => {
  const header = req.headers.authorization;
  if (header && typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) {
      return { token, via: 'bearer' };
    }
  }

  if (req.cookies?.accessToken) {
    return { token: req.cookies.accessToken, via: 'cookie' };
  }

  return { token: null, via: null };
};

/**
 * Require a valid authenticated session.
 * Attaches req.user (sanitized DB user) and req.auth (token claims).
 */
const authenticate = asyncHandler(async (req, res, next) => {
  const { token, via } = extractToken(req);

  if (!token) {
    throw new AppError('Authentication required.', 401);
  }

  const decoded = verifyAccessToken(token);
  const { User, AppMeta } = getModels();

  const user = await User.findByPk(decoded.sub);
  if (!user || !user.isActive) {
    throw new AppError('Authentication required.', 401);
  }

  // Tokens issued before the last successful data reset are rejected
  const meta = await AppMeta.findOne({
    where: { key: 'global' },
    raw: true,
  });
  const resetEpoch = meta?.resetEpoch || 0;
  if (
    resetEpoch > 0 &&
    typeof decoded.iat === 'number' &&
    decoded.iat < resetEpoch
  ) {
    throw new AppError(
      'Session invalidated after a data reset. Please log in again.',
      401
    );
  }

  // Cookie-based sessions need CSRF protection on state-changing requests
  if (via === 'cookie' && !SAFE_METHODS.has(req.method)) {
    const csrfCookie = req.cookies?.csrfToken;
    const csrfHeader = req.headers['x-csrf-token'];
    if (
      !csrfCookie ||
      !csrfHeader ||
      typeof csrfHeader !== 'string' ||
      csrfCookie !== csrfHeader
    ) {
      throw new AppError('Invalid CSRF token.', 403);
    }
  }

  req.user = user;
  req.auth = {
    userId: String(user.id),
    role: user.role,
    via,
  };

  next();
});

/**
 * Restrict access to one or more roles.
 * Must run after authenticate.
 */
const authorize =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action.', 403)
      );
    }

    return next();
  };

module.exports = {
  authenticate,
  authorize,
  extractToken,
};
