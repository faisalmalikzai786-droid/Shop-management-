const { Op } = require('sequelize');
const { getModels, AUDIT_ACTION_TYPES, AUDIT_MODULES } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { toApi } = require('../utils/toApi');
const {
  startOfBusinessDay,
  endOfBusinessDay,
} = require('../utils/businessDate');

const parsePositiveInt = (value, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.floor(n);
};

const parseDateBoundary = (value, endOfDay = false) => {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new AppError('Dates must use YYYY-MM-DD format.', 400);
  }
  const [y, m, d] = trimmed.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) {
    throw new AppError('Invalid date value.', 400);
  }
  // Align with Asia/Kabul business day helpers via local calendar day
  return endOfDay
    ? endOfBusinessDay(new Date(`${trimmed}T12:00:00+04:30`))
    : startOfBusinessDay(new Date(`${trimmed}T12:00:00+04:30`));
};

const buildAuditWhere = (query) => {
  const where = {};

  if (query.action) {
    const action = String(query.action).trim().toUpperCase();
    if (!AUDIT_ACTION_TYPES.includes(action)) {
      throw new AppError(`Invalid action type: ${action}`, 400);
    }
    where.action = action;
  }

  if (query.module) {
    const module = String(query.module).trim().toLowerCase();
    if (!AUDIT_MODULES.includes(module)) {
      throw new AppError(`Invalid module: ${module}`, 400);
    }
    where.module = module;
  }

  if (query.userId) {
    where.userId = String(query.userId).trim();
  }

  if (query.recordId) {
    where.recordId = String(query.recordId).trim();
  }

  if (query.status) {
    where.status = String(query.status).trim().toLowerCase();
  }

  if (query.q) {
    const term = String(query.q).trim();
    if (term) {
      where[Op.or] = [
        { description: { [Op.iLike]: `%${term}%` } },
        { username: { [Op.iLike]: `%${term}%` } },
        { userFullName: { [Op.iLike]: `%${term}%` } },
        { recordId: { [Op.iLike]: `%${term}%` } },
        { recordRef: { [Op.iLike]: `%${term}%` } },
      ];
    }
  }

  const from = parseDateBoundary(query.from, false);
  const to = parseDateBoundary(query.to, true);
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt[Op.gte] = from;
    if (to) where.createdAt[Op.lt] = to;
  }

  return where;
};

/**
 * GET /api/history/summary
 * KPI cards for the History & Audit dashboard.
 */
const getHistorySummary = asyncHandler(async (req, res) => {
  const { AuditLog, User, sequelize } = getModels();
  const todayStart = startOfBusinessDay();
  const todayEnd = endOfBusinessDay();

  const [
    totalActivities,
    todayActivities,
    activeUsers,
    recentRows,
    moduleBreakdown,
  ] = await Promise.all([
    AuditLog.count(),
    AuditLog.count({
      where: { createdAt: { [Op.gte]: todayStart, [Op.lt]: todayEnd } },
    }),
    User.count({ where: { isActive: true } }),
    AuditLog.findAll({
      order: [['createdAt', 'DESC']],
      limit: 8,
    }),
    AuditLog.findAll({
      attributes: [
        'module',
        [sequelize.fn('COUNT', sequelize.col('id')), 'count'],
      ],
      group: ['module'],
      raw: true,
    }),
  ]);

  return sendSuccess(res, {
    message: 'History summary retrieved successfully',
    data: {
      totalActivities,
      todayActivities,
      activeUsers,
      recentActivities: toApi(recentRows),
      moduleBreakdown: moduleBreakdown.map((row) => ({
        module: row.module,
        count: Number(row.count) || 0,
      })),
      notes: {
        returnsRefunds:
          'Product returns and refunds are not enabled in this system yet; no fabricated records are shown.',
      },
    },
  });
});

/**
 * GET /api/history/audit
 * Paginated system audit log with filters.
 */
const getAuditLogs = asyncHandler(async (req, res) => {
  const { AuditLog } = getModels();
  const page = parsePositiveInt(req.query.page, 1);
  const limit = Math.min(parsePositiveInt(req.query.limit, 20), 100);
  const offset = (page - 1) * limit;
  const where = buildAuditWhere(req.query);

  const { rows, count } = await AuditLog.findAndCountAll({
    where,
    order: [['createdAt', 'DESC']],
    limit,
    offset,
  });

  return sendSuccess(res, {
    message: 'Audit logs retrieved successfully',
    data: toApi(rows),
    meta: {
      page,
      limit,
      total: count,
      totalPages: Math.max(1, Math.ceil(count / limit)),
    },
  });
});

/**
 * GET /api/history/audit/:id
 */
const getAuditLogById = asyncHandler(async (req, res) => {
  const { AuditLog } = getModels();
  const log = await AuditLog.findByPk(req.params.id);
  if (!log) {
    throw new AppError('Audit log entry not found.', 404);
  }

  return sendSuccess(res, {
    message: 'Audit log retrieved successfully',
    data: toApi(log),
  });
});

/**
 * GET /api/history/transactions
 * Unified read-only feed from existing business tables (no duplicates of audit).
 * Query: type=sales|purchases|credit|inventory|expenses|adjustments|all
 */
const getTransactions = asyncHandler(async (req, res) => {
  const {
    Sale,
    Purchase,
    SalePayment,
    Expense,
    InventoryMovement,
  } = getModels();

  const type = String(req.query.type || 'all').trim().toLowerCase();
  const page = parsePositiveInt(req.query.page, 1);
  const limit = Math.min(parsePositiveInt(req.query.limit, 20), 100);
  const from = parseDateBoundary(req.query.from, false);
  const to = parseDateBoundary(req.query.to, true);

  const dateWhere = (field = 'createdAt') => {
    if (!from && !to) return {};
    const range = {};
    if (from) range[Op.gte] = from;
    if (to) range[Op.lt] = to;
    return { [field]: range };
  };

  const mapSale = (sale) => ({
    type: 'sale',
    reference: sale.saleNumber,
    recordId: String(sale.id),
    date: sale.soldAt || sale.createdAt,
    user: sale.cashierName,
    amount: sale.total,
    status: sale.status,
    module: 'sales',
    description: `Sale ${sale.saleNumber} · ${sale.paymentMethod}`,
  });

  const mapPurchase = (purchase) => ({
    type: 'purchase',
    reference: purchase.purchaseNumber,
    recordId: String(purchase.id),
    date: purchase.purchaseDate || purchase.createdAt,
    user: purchase.createdByName,
    amount: purchase.total,
    status: purchase.status,
    module: 'purchases',
    description: `Purchase ${purchase.purchaseNumber} · ${purchase.supplierName}`,
  });

  const mapCredit = (payment) => ({
    type: 'customer_credit',
    reference: payment.idempotencyKey || `PAY-${payment.id}`,
    recordId: String(payment.id),
    date: payment.paidAt || payment.createdAt,
    user: payment.recordedByName,
    amount: payment.amount,
    status: 'recorded',
    module: 'customers',
    description: `Credit repayment on sale #${payment.saleId}`,
    relatedSaleId: payment.saleId != null ? String(payment.saleId) : null,
  });

  const mapExpense = (expense) => ({
    type: 'expense',
    reference: expense.expenseNumber,
    recordId: String(expense.id),
    date: expense.expenseDate || expense.createdAt,
    user: expense.createdByName,
    amount: expense.amount,
    status: 'recorded',
    module: 'expenses',
    description: `${expense.category}${expense.description ? ` · ${expense.description}` : ''}`,
  });

  const mapMovement = (movement) => {
    const isAdjustment = String(movement.type || '').startsWith('adjustment');
    return {
      type: isAdjustment ? 'stock_adjustment' : 'inventory_movement',
      reference: movement.operationKey,
      recordId: String(movement.id),
      date: movement.createdAt,
      user: movement.performedByName,
      amount: null,
      quantityChange: movement.quantityChange,
      status: 'recorded',
      module: 'inventory',
      description: `${movement.type.replace(/_/g, ' ')} · ${movement.productName}`,
    };
  };

  let items = [];

  if (type === 'sales' || type === 'all') {
    const sales = await Sale.findAll({
      where: dateWhere('soldAt'),
      order: [['soldAt', 'DESC']],
      limit: type === 'all' ? 100 : limit * page,
    });
    items = items.concat(sales.map(mapSale));
  }

  if (type === 'purchases' || type === 'all') {
    const purchases = await Purchase.findAll({
      where: dateWhere('purchaseDate'),
      order: [['purchaseDate', 'DESC']],
      limit: type === 'all' ? 100 : limit * page,
    });
    items = items.concat(purchases.map(mapPurchase));
  }

  if (type === 'credit' || type === 'customer_credit' || type === 'all') {
    const payments = await SalePayment.findAll({
      where: dateWhere('paidAt'),
      order: [['paidAt', 'DESC']],
      limit: type === 'all' ? 100 : limit * page,
    });
    items = items.concat(payments.map(mapCredit));
  }

  if (type === 'expenses' || type === 'all') {
    const expenses = await Expense.findAll({
      where: dateWhere('expenseDate'),
      order: [['expenseDate', 'DESC']],
      limit: type === 'all' ? 100 : limit * page,
    });
    items = items.concat(expenses.map(mapExpense));
  }

  if (
    type === 'inventory' ||
    type === 'adjustments' ||
    type === 'stock_adjustment' ||
    type === 'all'
  ) {
    const movementWhere = {
      ...dateWhere('createdAt'),
    };
    if (type === 'adjustments' || type === 'stock_adjustment') {
      movementWhere.type = {
        [Op.in]: ['adjustment_increase', 'adjustment_decrease'],
      };
    }
    const movements = await InventoryMovement.findAll({
      where: movementWhere,
      order: [['createdAt', 'DESC']],
      limit: type === 'all' ? 100 : limit * page,
    });
    items = items.concat(movements.map(mapMovement));
  }

  if (type === 'returns' || type === 'refunds') {
    return sendSuccess(res, {
      message: 'Returns/refunds are not implemented in this system',
      data: [],
      meta: {
        page: 1,
        limit,
        total: 0,
        totalPages: 1,
        available: false,
      },
    });
  }

  items.sort((a, b) => new Date(b.date) - new Date(a.date));

  const total = items.length;
  const start = (page - 1) * limit;
  const pageItems = items.slice(start, start + limit);

  return sendSuccess(res, {
    message: 'Transaction history retrieved successfully',
    data: pageItems,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit) || 1),
      types: [
        'sales',
        'purchases',
        'credit',
        'expenses',
        'inventory',
        'adjustments',
      ],
      unavailable: ['returns', 'refunds'],
    },
  });
});

/**
 * GET /api/history/meta
 * Filter option lists for the UI.
 */
const getHistoryMeta = asyncHandler(async (req, res) => {
  const { User, AuditLog } = getModels();
  const [users, distinctActors] = await Promise.all([
    User.findAll({
      attributes: ['id', 'fullName', 'username', 'role', 'isActive'],
      order: [['fullName', 'ASC']],
    }),
    AuditLog.findAll({
      attributes: ['userId', 'username', 'userFullName'],
      group: ['userId', 'username', 'userFullName'],
      raw: true,
    }),
  ]);

  return sendSuccess(res, {
    message: 'History metadata retrieved successfully',
    data: {
      actions: AUDIT_ACTION_TYPES,
      modules: AUDIT_MODULES,
      users: toApi(users),
      actors: distinctActors
        .filter((a) => a.userId != null)
        .map((a) => ({
          _id: String(a.userId),
          username: a.username,
          fullName: a.userFullName,
        })),
    },
  });
});

/**
 * GET /api/history/export
 * CSV export of filtered audit logs (admin only).
 */
const exportAuditLogs = asyncHandler(async (req, res) => {
  const { AuditLog } = getModels();
  const where = buildAuditWhere(req.query);
  const rows = await AuditLog.findAll({
    where,
    order: [['createdAt', 'DESC']],
    limit: 5000,
  });

  const header = [
    'id',
    'createdAt',
    'username',
    'userFullName',
    'action',
    'module',
    'recordId',
    'recordRef',
    'status',
    'description',
    'ipAddress',
  ];

  const escape = (value) => {
    if (value == null) return '';
    let str = String(value);
    if (/^[=+\-@]/.test(str)) str = `'${str}`;
    if (/[",\n\r]/.test(str)) str = `"${str.replace(/"/g, '""')}"`;
    return str;
  };

  const lines = [header.join(',')];
  for (const row of rows) {
    const plain = row.toJSON();
    lines.push(
      [
        plain.id,
        plain.createdAt,
        plain.username,
        plain.userFullName,
        plain.action,
        plain.module,
        plain.recordId,
        plain.recordRef,
        plain.status,
        plain.description,
        plain.ipAddress,
      ]
        .map(escape)
        .join(',')
    );
  }

  const filename = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send(`${lines.join('\n')}\n`);
});

module.exports = {
  getHistorySummary,
  getAuditLogs,
  getAuditLogById,
  getTransactions,
  getHistoryMeta,
  exportAuditLogs,
};
