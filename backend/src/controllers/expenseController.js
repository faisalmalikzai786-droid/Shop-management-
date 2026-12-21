const { Op } = require('sequelize');
const { getModels } = require('../models');
const {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
} = require('../models/Expense');
const { toApi } = require('../utils/toApi');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { roundMoney } = require('../utils/money');
const { assertValidObjectId, escapeLike } = require('../utils/validators');
const { writeAudit, pickFields } = require('../services/auditService');

const EXPENSE_AUDIT_FIELDS = [
  'expenseNumber',
  'category',
  'amount',
  'expenseDate',
  'paymentMethod',
  'description',
];
const {
  BUSINESS_TIMEZONE,
  startOfBusinessDay,
  endOfBusinessDay,
  startOfBusinessWeek,
  startOfBusinessMonth,
  formatBusinessDateKey,
} = require('../utils/businessDate');

const userIdOf = (user) => user?.id ?? user?._id;

const generateExpenseNumber = async () => {
  const { Counter } = getModels();
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = await Counter.getNext(`expense-${y}${m}${d}`);
  return `EXP-${y}${m}${d}-${String(seq).padStart(6, '0')}`;
};

const parseExpenseDate = (value, label = 'Expense date') => {
  if (value === undefined || value === null || value === '') {
    throw new AppError(`${label} is required.`, 400);
  }
  // Date-only strings are stored as the start of that Asia/Kabul business day
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    const [y, m, d] = String(value).split('-').map(Number);
    const provisional = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return startOfBusinessDay(provisional);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(`Invalid ${label.toLowerCase()}.`, 400);
  }
  return date;
};

const parseAmount = (value) => {
  const amount = roundMoney(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError('Amount must be a positive number greater than zero.', 400);
  }
  return amount;
};

const parseCategory = (value) => {
  const category = typeof value === 'string' ? value.trim() : '';
  if (!EXPENSE_CATEGORIES.includes(category)) {
    throw new AppError(
      `Category must be one of: ${EXPENSE_CATEGORIES.join(', ')}`,
      400
    );
  }
  return category;
};

const parsePaymentMethod = (value) => {
  const method = typeof value === 'string' ? value.trim() : '';
  if (!EXPENSE_PAYMENT_METHODS.includes(method)) {
    throw new AppError(
      'Payment method must be cash, bank_transfer, or other.',
      400
    );
  }
  return method;
};

const parseDescription = (value) => {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new AppError('Description must be a string.', 400);
  }
  const description = value.trim();
  if (description.length > 1000) {
    throw new AppError('Description cannot exceed 1000 characters.', 400);
  }
  return description;
};

/**
 * Sum + count expenses where start <= expenseDate < endExclusive.
 */
const sumExpensesInRange = async (start, endExclusive) => {
  const { Expense, sequelize } = getModels();
  const row = await Expense.findOne({
    attributes: [
      [sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('amount')), 0), 'total'],
      [sequelize.fn('COUNT', sequelize.col('id')), 'count'],
    ],
    where: {
      expenseDate: { [Op.gte]: start, [Op.lt]: endExclusive },
    },
    raw: true,
  });

  return {
    total: roundMoney(Number(row?.total) || 0),
    count: Number(row?.count) || 0,
  };
};

/**
 * Parse optional from/to query values into a date range.
 * Returns { gte?, lt?, lte? } (date-only `to` is exclusive end of business day).
 */
const parseDateRange = (query) => {
  const range = {};

  if (query.from) {
    const from = new Date(query.from);
    if (Number.isNaN(from.getTime())) {
      throw new AppError('Invalid from date.', 400);
    }
    range.gte = /^\d{4}-\d{2}-\d{2}$/.test(String(query.from))
      ? startOfBusinessDay(from)
      : from;
  }

  if (query.to) {
    const to = new Date(query.to);
    if (Number.isNaN(to.getTime())) {
      throw new AppError('Invalid to date.', 400);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(query.to))) {
      range.lt = endOfBusinessDay(to);
    } else {
      range.lte = to;
    }
  }

  return range;
};

const buildListFilter = (query) => {
  const where = {};

  if (query.category) {
    where.category = parseCategory(query.category);
  }

  if (query.paymentMethod) {
    where.paymentMethod = parsePaymentMethod(query.paymentMethod);
  }

  if (query.search && String(query.search).trim()) {
    const like = { [Op.iLike]: `%${escapeLike(String(query.search).trim())}%` };
    where[Op.or] = [
      { description: like },
      { expenseNumber: like },
      { category: like },
    ];
  }

  if (query.from || query.to) {
    const range = parseDateRange(query);
    const dateCond = {};
    if (range.gte) dateCond[Op.gte] = range.gte;
    if (range.lt) dateCond[Op.lt] = range.lt;
    if (range.lte) dateCond[Op.lte] = range.lte;
    where.expenseDate = dateCond;
  }

  return where;
};

/**
 * GET /api/expenses/categories
 */
const getExpenseCategories = asyncHandler(async (req, res) =>
  sendSuccess(res, {
    message: 'Expense categories retrieved successfully',
    data: EXPENSE_CATEGORIES,
  })
);

/**
 * GET /api/expenses/summary
 * Optional from/to for selectedPeriod; always includes today/week/month.
 */
const getExpenseSummary = asyncHandler(async (req, res) => {
  const now = new Date();
  const todayStart = startOfBusinessDay(now);
  const todayEnd = endOfBusinessDay(now);
  const weekStart = startOfBusinessWeek(now);
  const monthStart = startOfBusinessMonth(now);

  // Selected period = custom from/to when provided; otherwise all-time
  let selectedStart = new Date(0);
  let selectedEnd = todayEnd;
  let selectedLabel = 'All time';

  if (req.query.from || req.query.to) {
    const range = parseDateRange({ from: req.query.from, to: req.query.to });
    selectedStart = range.gte || new Date(0);
    if (range.lt) {
      selectedEnd = range.lt;
    } else if (range.lte) {
      selectedEnd = new Date(range.lte.getTime() + 1);
    }
    selectedLabel = 'Selected period';
  }

  const [today, week, month, selected] = await Promise.all([
    sumExpensesInRange(todayStart, todayEnd),
    sumExpensesInRange(weekStart, todayEnd),
    sumExpensesInRange(monthStart, todayEnd),
    sumExpensesInRange(selectedStart, selectedEnd),
  ]);

  return sendSuccess(res, {
    message: 'Expense summary retrieved successfully',
    data: {
      businessTimezone: BUSINESS_TIMEZONE,
      businessDate: formatBusinessDateKey(now),
      today: { ...today, label: 'Today', start: todayStart, endExclusive: todayEnd },
      week: {
        ...week,
        label: 'This week (Mon–today)',
        start: weekStart,
        endExclusive: todayEnd,
      },
      month: {
        ...month,
        label: 'This month to date',
        start: monthStart,
        endExclusive: todayEnd,
      },
      selectedPeriod: {
        ...selected,
        label: selectedLabel,
        start: selectedStart,
        endExclusive: selectedEnd,
      },
    },
  });
});

/**
 * GET /api/expenses
 */
const getExpenses = asyncHandler(async (req, res) => {
  const { Expense } = getModels();
  const where = buildListFilter(req.query);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const [expenses, total] = await Promise.all([
    Expense.findAll({
      where,
      order: [
        ['expenseDate', 'DESC'],
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      offset,
      limit,
    }),
    Expense.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Expenses retrieved successfully',
    data: toApi(expenses),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * GET /api/expenses/:id
 */
const getExpenseById = asyncHandler(async (req, res) => {
  const { Expense } = getModels();
  assertValidObjectId(req.params.id, 'expense ID');
  const expense = await Expense.findByPk(req.params.id);
  if (!expense) throw new AppError('Expense not found', 404);
  return sendSuccess(res, {
    message: 'Expense retrieved successfully',
    data: toApi(expense),
  });
});

/**
 * POST /api/expenses
 */
const createExpense = asyncHandler(async (req, res) => {
  const { Expense } = getModels();
  const category = parseCategory(req.body.category);
  const amount = parseAmount(req.body.amount);
  const expenseDate = parseExpenseDate(req.body.expenseDate);
  const paymentMethod = parsePaymentMethod(req.body.paymentMethod);
  const description = parseDescription(req.body.description);

  const expenseNumber = await generateExpenseNumber();
  const expense = await Expense.create({
    expenseNumber,
    category,
    amount,
    expenseDate,
    paymentMethod,
    description,
    createdById: userIdOf(req.user),
    createdByName: req.user.fullName,
  });

  await writeAudit({
    req,
    action: 'CREATE',
    module: 'expenses',
    recordId: expense.id,
    recordRef: expense.expenseNumber,
    description: `Recorded expense ${expense.expenseNumber} (${expense.category})`,
    newValues: pickFields(expense, EXPENSE_AUDIT_FIELDS),
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Expense recorded successfully',
    data: toApi(expense),
  });
});

/**
 * PUT /api/expenses/:id
 */
const updateExpense = asyncHandler(async (req, res) => {
  const { Expense } = getModels();
  assertValidObjectId(req.params.id, 'expense ID');
  const expense = await Expense.findByPk(req.params.id);
  if (!expense) throw new AppError('Expense not found', 404);

  const updates = {};

  if (req.body.category !== undefined) {
    updates.category = parseCategory(req.body.category);
  }
  if (req.body.amount !== undefined) {
    updates.amount = parseAmount(req.body.amount);
  }
  if (req.body.expenseDate !== undefined) {
    updates.expenseDate = parseExpenseDate(req.body.expenseDate);
  }
  if (req.body.paymentMethod !== undefined) {
    updates.paymentMethod = parsePaymentMethod(req.body.paymentMethod);
  }
  if (req.body.description !== undefined) {
    updates.description = parseDescription(req.body.description);
  }

  updates.updatedById = userIdOf(req.user);
  updates.updatedByName = req.user.fullName;
  const before = pickFields(expense, EXPENSE_AUDIT_FIELDS);
  await expense.update(updates);

  await writeAudit({
    req,
    action: 'UPDATE',
    module: 'expenses',
    recordId: expense.id,
    recordRef: expense.expenseNumber,
    description: `Updated expense ${expense.expenseNumber}`,
    previousValues: before,
    newValues: pickFields(expense, EXPENSE_AUDIT_FIELDS),
  });

  return sendSuccess(res, {
    message: 'Expense updated successfully',
    data: toApi(expense),
  });
});

/**
 * DELETE /api/expenses/:id
 */
const deleteExpense = asyncHandler(async (req, res) => {
  const { Expense } = getModels();
  assertValidObjectId(req.params.id, 'expense ID');
  const expense = await Expense.findByPk(req.params.id);
  if (!expense) throw new AppError('Expense not found', 404);

  const payload = toApi(expense);
  const before = pickFields(expense, EXPENSE_AUDIT_FIELDS);
  await expense.destroy();

  await writeAudit({
    req,
    action: 'DELETE',
    module: 'expenses',
    recordId: payload._id,
    recordRef: before?.expenseNumber,
    description: `Deleted expense ${before?.expenseNumber || payload._id}`,
    previousValues: before,
  });

  return sendSuccess(res, {
    message: 'Expense deleted successfully',
    data: payload,
  });
});

module.exports = {
  getExpenseCategories,
  getExpenseSummary,
  getExpenses,
  getExpenseById,
  createExpense,
  updateExpense,
  deleteExpense,
};
