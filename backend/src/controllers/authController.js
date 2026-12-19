const { getModels } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { sanitizeUser } = require('../utils/sanitizeUser');
const { writeAudit } = require('../services/auditService');
const { extractToken } = require('../middleware/auth');
const {
  signAccessToken,
  createCsrfToken,
  getCookieOptions,
  getCsrfCookieOptions,
  verifyAccessToken,
} = require('../utils/jwt');

const GENERIC_LOGIN_ERROR = 'Invalid username or password.';

/**
 * Set auth + CSRF cookies after successful login.
 */
const setAuthCookies = (res, accessToken, csrfToken) => {
  res.cookie('accessToken', accessToken, getCookieOptions());
  res.cookie('csrfToken', csrfToken, getCsrfCookieOptions());
};

const clearAuthCookies = (res) => {
  const base = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
    path: '/',
  };
  res.clearCookie('accessToken', base);
  res.clearCookie('csrfToken', {
    ...base,
    httpOnly: false,
  });
};

/**
 * POST /api/auth/login
 * Body: { username, password }
 */
const login = asyncHandler(async (req, res) => {
  const username =
    typeof req.body.username === 'string'
      ? req.body.username.trim().toLowerCase()
      : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    throw new AppError(GENERIC_LOGIN_ERROR, 401);
  }

  const { User } = getModels();
  const user = await User.scope('withPassword').findOne({ where: { username } });

  if (!user) {
    throw new AppError(GENERIC_LOGIN_ERROR, 401);
  }

  const passwordOk = await user.comparePassword(password);
  if (!passwordOk) {
    throw new AppError(GENERIC_LOGIN_ERROR, 401);
  }

  if (!user.isActive) {
    throw new AppError(
      'This account is inactive. Contact an administrator.',
      403
    );
  }

  const accessToken = signAccessToken(user);
  const csrfToken = createCsrfToken();
  setAuthCookies(res, accessToken, csrfToken);

  await writeAudit({
    req,
    user,
    action: 'LOGIN',
    module: 'auth',
    recordId: user.id,
    description: `User ${user.username} signed in`,
    newValues: { username: user.username, role: user.role },
  });

  return sendSuccess(res, {
    message: 'Login successful',
    data: {
      user: sanitizeUser(user),
      accessToken,
      csrfToken,
    },
  });
});

/**
 * POST /api/auth/logout
 */
const logout = asyncHandler(async (req, res) => {
  let actor = req.user || null;
  if (!actor) {
    try {
      const { token } = extractToken(req);
      if (token) {
        const decoded = verifyAccessToken(token);
        const { User } = getModels();
        actor = await User.findByPk(decoded.sub);
      }
    } catch {
      actor = null;
    }
  }

  if (actor) {
    await writeAudit({
      req,
      user: actor,
      action: 'LOGOUT',
      module: 'auth',
      recordId: actor.id,
      description: `User ${actor.username} signed out`,
    });
  }

  clearAuthCookies(res);
  return sendSuccess(res, {
    message: 'Logged out successfully',
    data: null,
  });
});

/**
 * GET /api/auth/me
 * Requires authenticate middleware.
 */
const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    message: 'Current user retrieved successfully',
    data: sanitizeUser(req.user),
  });
});

module.exports = {
  login,
  logout,
  getMe,
  clearAuthCookies,
};
