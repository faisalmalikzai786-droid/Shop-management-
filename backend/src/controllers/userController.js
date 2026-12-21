const { Op } = require('sequelize');
const { getModels } = require('../models');
const { ROLES } = require('../models/User');
const { toApi } = require('../utils/toApi');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { sanitizeUser } = require('../utils/sanitizeUser');
const { assertValidObjectId, escapeLike } = require('../utils/validators');
const { writeAudit, pickFields } = require('../services/auditService');

const USER_AUDIT_FIELDS = ['fullName', 'username', 'role', 'isActive'];

const ADMIN_ROLE = 'admin';

const idOf = (user) => user?.id ?? user?._id;

/**
 * Count historical records that still identify this user.
 * Permanent delete is blocked when any count is > 0.
 */
const getUserHistoryCounts = async (userId) => {
  const {
    Sale,
    SalePayment,
    Expense,
    Purchase,
    PurchasePayment,
    InventoryMovement,
  } = getModels();

  const [saleCount, salePaymentCount, expenses, purchaseCount, purchasePaymentCount, movements] =
    await Promise.all([
      Sale.count({ where: { cashierId: userId } }),
      SalePayment.count({ where: { recordedById: userId } }),
      Expense.count({
        where: {
          [Op.or]: [{ createdById: userId }, { updatedById: userId }],
        },
      }),
      Purchase.count({
        where: {
          [Op.or]: [{ createdById: userId }, { receivedById: userId }],
        },
      }),
      PurchasePayment.count({ where: { recordedById: userId } }),
      InventoryMovement.count({ where: { performedById: userId } }),
    ]);

  return {
    sales: saleCount + salePaymentCount,
    expenses,
    purchases: purchaseCount + purchasePaymentCount,
    movements,
  };
};

const normalizeUsername = (value) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

const normalizeFullName = (value) =>
  typeof value === 'string' ? value.trim() : '';

const isValidRole = (role) => ROLES.includes(role);

/**
 * Ensure at least one active admin remains after a change.
 */
const assertNotLastActiveAdmin = async (user) => {
  if (user.role !== ADMIN_ROLE || !user.isActive) {
    return;
  }

  const { User } = getModels();
  const activeAdminCount = await User.count({
    where: {
      role: ADMIN_ROLE,
      isActive: true,
    },
  });

  if (activeAdminCount <= 1) {
    throw new AppError(
      'Cannot deactivate or demote the last active administrator account.',
      409
    );
  }
};

/**
 * Prevent an admin from deactivating or demoting their own account
 * (would lock them out of the session).
 */
const assertNotSelfStatusLockout = (req, targetUser, { deactivating, demoting }) => {
  if (!req.user || String(idOf(req.user)) !== String(idOf(targetUser))) {
    return;
  }

  if (deactivating) {
    throw new AppError(
      'You cannot deactivate your own account. Ask another administrator to do it.',
      409
    );
  }

  if (demoting) {
    throw new AppError(
      'You cannot demote your own administrator account. Ask another administrator to do it.',
      409
    );
  }
};

/**
 * Validate create/update payloads.
 */
const buildUserPayload = (body, mode) => {
  const errors = [];
  const payload = {};

  if (mode === 'create' || body.fullName !== undefined) {
    const fullName = normalizeFullName(body.fullName);
    if (!fullName) {
      errors.push('Full name is required');
    } else if (fullName.length > 120) {
      errors.push('Full name cannot exceed 120 characters');
    } else {
      payload.fullName = fullName;
    }
  }

  if (mode === 'create' || body.username !== undefined) {
    const username = normalizeUsername(body.username);
    if (!username) {
      errors.push('Username is required');
    } else if (username.length < 3 || username.length > 50) {
      errors.push('Username must be between 3 and 50 characters');
    } else if (!/^[a-z0-9._-]+$/.test(username)) {
      errors.push(
        'Username may only contain lowercase letters, numbers, dots, underscores, and hyphens'
      );
    } else {
      payload.username = username;
    }
  }

  if (mode === 'create' || (body.password !== undefined && body.password !== '')) {
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      errors.push('Password is required');
    } else if (password.length < 8) {
      errors.push('Password must be at least 8 characters');
    } else if (password.length > 128) {
      errors.push('Password cannot exceed 128 characters');
    } else {
      payload.password = password;
    }
  }

  if (mode === 'create' || body.role !== undefined) {
    if (!isValidRole(body.role)) {
      errors.push(`Role must be one of: ${ROLES.join(', ')}`);
    } else {
      payload.role = body.role;
    }
  }

  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') {
      errors.push('isActive must be a boolean');
    } else {
      payload.isActive = body.isActive;
    }
  } else if (mode === 'create') {
    payload.isActive = true;
  }

  if (errors.length) {
    throw new AppError(errors.join('. '), 400);
  }

  return payload;
};

/**
 * GET /api/users
 * Admin only. Query: search, role, isActive, page, limit
 */
const getUsers = asyncHandler(async (req, res) => {
  const { User } = getModels();
  const where = {};

  if (req.query.isActive === 'true' || req.query.isActive === 'false') {
    where.isActive = req.query.isActive === 'true';
  }

  if (req.query.role) {
    if (!isValidRole(req.query.role)) {
      throw new AppError(`Role must be one of: ${ROLES.join(', ')}`, 400);
    }
    where.role = req.query.role;
  }

  if (req.query.search && String(req.query.search).trim()) {
    const like = { [Op.iLike]: `%${escapeLike(String(req.query.search).trim())}%` };
    where[Op.or] = [{ fullName: like }, { username: like }];
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.findAll({
      where,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      offset,
      limit,
    }),
    User.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Users retrieved successfully',
    data: users.map(sanitizeUser),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * GET /api/users/:id
 */
const getUserById = asyncHandler(async (req, res) => {
  const { User } = getModels();
  assertValidObjectId(req.params.id, 'user ID');

  const user = await User.findByPk(req.params.id);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  return sendSuccess(res, {
    message: 'User retrieved successfully',
    data: sanitizeUser(user),
  });
});

/**
 * POST /api/users
 * Admin only — create staff accounts (no public registration).
 */
const createUser = asyncHandler(async (req, res) => {
  const { User } = getModels();
  const payload = buildUserPayload(req.body, 'create');

  const user = await User.create(payload);

  await writeAudit({
    req,
    action: 'CREATE',
    module: 'users',
    recordId: user.id,
    recordRef: user.username,
    description: `Created user ${user.username} (${user.role})`,
    newValues: pickFields(user, USER_AUDIT_FIELDS),
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'User created successfully',
    data: sanitizeUser(user),
  });
});

/**
 * PUT /api/users/:id
 * Admin only. Role/status changes are validated; last admin is protected.
 */
const updateUser = asyncHandler(async (req, res) => {
  const { User } = getModels();
  assertValidObjectId(req.params.id, 'user ID');

  const user = await User.scope('withPassword').findByPk(req.params.id);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  const payload = buildUserPayload(req.body, 'update');

  const willDemoteAdmin =
    user.role === ADMIN_ROLE &&
    payload.role !== undefined &&
    payload.role !== ADMIN_ROLE;

  const willDeactivate =
    user.isActive &&
    payload.isActive !== undefined &&
    payload.isActive === false;

  assertNotSelfStatusLockout(req, user, {
    deactivating: willDeactivate,
    demoting: willDemoteAdmin,
  });

  if (willDemoteAdmin || willDeactivate) {
    await assertNotLastActiveAdmin(user);
  }

  const updates = {};
  if (payload.fullName !== undefined) updates.fullName = payload.fullName;
  if (payload.username !== undefined) updates.username = payload.username;
  if (payload.password !== undefined) updates.password = payload.password;
  if (payload.role !== undefined) updates.role = payload.role;
  if (payload.isActive !== undefined) updates.isActive = payload.isActive;

  const before = pickFields(user, USER_AUDIT_FIELDS);
  const passwordChanged = payload.password !== undefined;
  await user.update(updates);

  await writeAudit({
    req,
    action: 'UPDATE',
    module: 'users',
    recordId: user.id,
    recordRef: user.username,
    description: passwordChanged
      ? `Updated user ${user.username} (password changed)`
      : `Updated user ${user.username}`,
    previousValues: before,
    newValues: {
      ...pickFields(user, USER_AUDIT_FIELDS),
      ...(passwordChanged ? { password: '[redacted]' } : {}),
    },
  });

  return sendSuccess(res, {
    message: 'User updated successfully',
    data: sanitizeUser(user),
  });
});

/**
 * PATCH /api/users/:id/status
 * Body: { isActive: boolean }
 * Soft-deactivate only — users with historical sales/expenses/audit
 * identity are never permanently deleted.
 */
const updateUserStatus = asyncHandler(async (req, res) => {
  const { User } = getModels();
  assertValidObjectId(req.params.id, 'user ID');

  if (typeof req.body.isActive !== 'boolean') {
    throw new AppError('isActive must be a boolean', 400);
  }

  const user = await User.findByPk(req.params.id);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  const willDeactivate = user.isActive && !req.body.isActive;

  assertNotSelfStatusLockout(req, user, {
    deactivating: willDeactivate,
    demoting: false,
  });

  if (willDeactivate) {
    await assertNotLastActiveAdmin(user);
  }

  const before = { isActive: user.isActive };
  await user.update({ isActive: req.body.isActive });

  await writeAudit({
    req,
    action: req.body.isActive ? 'UPDATE' : 'ARCHIVE',
    module: 'users',
    recordId: user.id,
    recordRef: user.username,
    description: `User ${user.username} ${
      req.body.isActive ? 'activated' : 'deactivated'
    }`,
    previousValues: before,
    newValues: { isActive: user.isActive },
  });

  return sendSuccess(res, {
    message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
    data: sanitizeUser(user),
  });
});

/**
 * DELETE /api/users/:id
 * Permanent delete only when the user has no sales, expenses, purchases,
 * or inventory movements. Otherwise deactivate instead.
 * Never deletes the requesting admin's own account.
 */
const deleteUser = asyncHandler(async (req, res) => {
  const { User } = getModels();
  assertValidObjectId(req.params.id, 'user ID');

  const user = await User.findByPk(req.params.id);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  if (String(idOf(req.user)) === String(idOf(user))) {
    throw new AppError(
      'You cannot delete your own account. Ask another administrator if needed, or deactivate other accounts instead.',
      409
    );
  }

  if (user.role === ADMIN_ROLE && user.isActive) {
    await assertNotLastActiveAdmin(user);
  }

  const history = await getUserHistoryCounts(user.id);
  const relatedTotal =
    history.sales + history.expenses + history.purchases + history.movements;

  if (relatedTotal > 0) {
    throw new AppError(
      `Cannot permanently delete this user because related history exists ` +
        `(sales: ${history.sales}, expenses: ${history.expenses}, purchases: ${history.purchases}, inventory movements: ${history.movements}). ` +
        `Deactivate the account instead so historical records stay intact.`,
      409
    );
  }

  const deletedId = String(user.id);
  const snapshot = pickFields(user, USER_AUDIT_FIELDS);
  await user.destroy();

  await writeAudit({
    req,
    action: 'DELETE',
    module: 'users',
    recordId: deletedId,
    recordRef: snapshot?.username,
    description: `Permanently deleted user ${snapshot?.username || deletedId}`,
    previousValues: snapshot,
  });

  return sendSuccess(res, {
    message: 'User deleted successfully',
    data: toApi({ id: deletedId }),
  });
});

module.exports = {
  getUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserStatus,
  deleteUser,
  ROLES,
};
