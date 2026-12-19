const { getModels } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { sanitizeUser } = require('../utils/sanitizeUser');
const {
  signAccessToken,
  createCsrfToken,
  getCookieOptions,
  getCsrfCookieOptions,
} = require('../utils/jwt');
const {
  CONFIRMATION_PHRASE,
  getResetStatus,
  performDataReset,
} = require('../services/dataResetService');
const { writeAudit } = require('../services/auditService');

const setAuthCookies = (res, accessToken, csrfToken) => {
  res.cookie('accessToken', accessToken, getCookieOptions());
  res.cookie('csrfToken', csrfToken, getCsrfCookieOptions());
};

/**
 * GET /api/settings/reset-status
 * Admin only — reports whether reset is enabled and what would be wiped.
 */
const getDataResetStatus = asyncHandler(async (req, res) => {
  const status = getResetStatus();
  return sendSuccess(res, {
    message: status.enabled
      ? 'Reset All Data is available for this environment'
      : 'Reset All Data is not available for this environment',
    data: status,
  });
});

/**
 * POST /api/settings/reset-all-data
 * Body: { password: string, confirmationPhrase: string }
 *
 * Requires authenticated admin, re-checks password, exact confirmation phrase,
 * environment allow-list, verified backup, then clears business tables.
 * Never runs on startup/login — only via this explicit endpoint.
 */
const resetAllData = asyncHandler(async (req, res) => {
  const { User } = getModels();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const confirmationPhrase =
    typeof req.body.confirmationPhrase === 'string'
      ? req.body.confirmationPhrase.trim()
      : '';

  if (!password) {
    throw new AppError('Password is required to reset all data.', 400);
  }

  if (confirmationPhrase !== CONFIRMATION_PHRASE) {
    throw new AppError(
      `Confirmation phrase must be exactly "${CONFIRMATION_PHRASE}".`,
      400
    );
  }

  // Re-authenticate: load hash and verify password for the current admin.
  // Use unscoped + explicit attributes so defaultScope cannot hide password.
  const adminId = req.user?.id ?? req.user?._id;
  const admin = await User.unscoped().findByPk(adminId, {
    attributes: [
      'id',
      'fullName',
      'username',
      'password',
      'role',
      'isActive',
      'createdAt',
      'updatedAt',
    ],
  });
  if (!admin || !admin.isActive || admin.role !== 'admin') {
    throw new AppError('Only an active administrator can reset data.', 403);
  }

  const passwordOk = await admin.comparePassword(password);
  if (!passwordOk) {
    // 403 (not 401): wrong re-auth password must not clear the browser session
    throw new AppError('Incorrect password. Reset aborted.', 403);
  }

  const result = await performDataReset({ adminUser: admin });

  await writeAudit({
    req,
    user: admin,
    action: 'RESET',
    module: 'settings',
    description: 'Administrator reset all business data',
    newValues: {
      deleted: result.deleted,
      backupPath: result.backupPath || null,
    },
  });

  // Invalidate prior sessions via resetEpoch; issue fresh tokens for this admin
  // (signAccessToken reads `_id`, which Sequelize instances do not expose).
  const accessToken = signAccessToken({
    _id: String(admin.id),
    role: admin.role,
    username: admin.username,
  });
  const csrfToken = createCsrfToken();
  setAuthCookies(res, accessToken, csrfToken);

  return sendSuccess(res, {
    message: result.message,
    data: {
      ...result,
      user: sanitizeUser(admin),
      accessToken,
      csrfToken,
    },
  });
});

module.exports = {
  getDataResetStatus,
  resetAllData,
};
