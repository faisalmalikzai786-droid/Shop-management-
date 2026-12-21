const { Op, fn, col, literal, QueryTypes } = require('sequelize');
const {
  getModels,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
} = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { roundMoney } = require('../utils/money');
const { toApi } = require('../utils/toApi');
const { assertValidObjectId, escapeLike } = require('../utils/validators');
const { deriveCreditStatus } = require('../utils/creditStatus');
const {
  BUSINESS_TIMEZONE,
  resolveReportRange,
  formatBusinessDateKey,
} = require('../utils/businessDate');
const { computeCogs, profitFromRevenue } = require('../utils/profit');

const DAY_MS = 24 * 60 * 60 * 1000;

/** SQL fragment: active product at or below its low-stock threshold (alias `Product`). */
const LOW_STOCK_SQL = literal(
  '"Product"."stockQuantity" <= "Product"."minStockThreshold"'
);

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

/**
 * Admin sees all sales; cashier only their own; everyone else gets null.
 * Returned as a Sequelize where fragment ({ cashierId }) so it can be spread.
 */
const saleScopeForUser = (user) => {
  if (user.role === 'admin') return {};
  if (user.role === 'cashier') return { cashierId: user.id };
  return null;
};

const requireSalesAccess = (user) => {
  if (user.role !== 'admin' && user.role !== 'cashier') {
    throw new AppError('You do not have permission to view sales reports.', 403);
  }
};

const requirePurchaseAccess = (user) => {
  if (user.role !== 'admin' && user.role !== 'stock_clerk') {
    throw new AppError('You do not have permission to view purchase reports.', 403);
  }
};

const requireExpenseAccess = (user) => {
  if (user.role !== 'admin') {
    throw new AppError('You do not have permission to view expense reports.', 403);
  }
};

const requireInventoryAccess = (user) => {
  if (user.role !== 'admin' && user.role !== 'stock_clerk') {
    throw new AppError('You do not have permission to view inventory reports.', 403);
  }
};

const requireCustomerCreditAccess = (user) => {
  if (user.role !== 'admin' && user.role !== 'cashier') {
    throw new AppError(
      'You do not have permission to view customer credit reports.',
      403
    );
  }
};

const parseRangeFromQuery = (query) => {
  try {
    return resolveReportRange(query.preset || query.range || 'month', query.from, query.to);
  } catch (err) {
    throw new AppError(err.message || 'Invalid date range', err.statusCode || 400);
  }
};

const parsePageLimit = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const idOrNull = (value) => (value == null ? null : String(value));

const likeTerm = (value) => `%${escapeLike(String(value).trim())}%`;

// ---------------------------------------------------------------------------
// Raw SQL helpers (used for JOIN + GROUP BY reports over sale_items)
// ---------------------------------------------------------------------------

/**
 * Sequelize stores DATE columns as wall-clock time in the connection timezone
 * (`timezone: '+04:30'` in config/db.js = Asia/Kabul). Named replacements are
 * formatted without that timezone, so Dates are pre-formatted here to match
 * exactly what Sequelize writes for model queries.
 */
const parseOffsetMinutes = (tz) => {
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(String(tz || ''));
  if (!match) return 270; // Asia/Kabul fallback (UTC+04:30)
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
};

const toSqlDateTime = (sequelize, date) => {
  const offset = parseOffsetMinutes(sequelize.options?.timezone);
  return new Date(date.getTime() + offset * 60 * 1000)
    .toISOString()
    .replace('T', ' ')
    .replace('Z', '');
};

const queryRows = (sequelize, sql, replacements = {}) =>
  sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

const queryOne = async (sequelize, sql, replacements = {}) => {
  const rows = await queryRows(sequelize, sql, replacements);
  return rows[0] || {};
};

/**
 * Completed-sale filter for a business-date range, expressed both as a
 * Sequelize `where` (lists/counts) and as raw SQL on alias `s` (aggregates).
 */
const buildSaleFilter = (sequelize, { range, scope, paymentMethod }) => {
  const where = { status: 'completed' };
  const clauses = ["s.status = 'completed'"];
  const replacements = {};

  if (scope && scope.cashierId != null) {
    where.cashierId = scope.cashierId;
    clauses.push('s.cashier_id = :cashierId');
    replacements.cashierId = scope.cashierId;
  }

  if (range) {
    where.soldAt = { [Op.gte]: range.start, [Op.lt]: range.endExclusive };
    clauses.push('s."soldAt" >= :rangeStart AND s."soldAt" < :rangeEnd');
    replacements.rangeStart = toSqlDateTime(sequelize, range.start);
    replacements.rangeEnd = toSqlDateTime(sequelize, range.endExclusive);
  }

  if (paymentMethod) {
    where.paymentMethod = paymentMethod;
    clauses.push('s."paymentMethod" = :paymentMethod');
    replacements.paymentMethod = paymentMethod;
  }

  return { where, sql: clauses.join(' AND '), replacements };
};

const saleTotals = async (sequelize, filter) => {
  const [salesRow, unitsRow] = await Promise.all([
    queryOne(
      sequelize,
      `SELECT COALESCE(SUM(s.total), 0) AS revenue, COUNT(*) AS "saleCount"
       FROM sales s
       WHERE ${filter.sql}`,
      filter.replacements
    ),
    queryOne(
      sequelize,
      `SELECT COALESCE(SUM(si.quantity), 0) AS "quantitySold"
       FROM sale_items si
       INNER JOIN sales s ON s.id = si.sale_id
       WHERE ${filter.sql}`,
      filter.replacements
    ),
  ]);
  return {
    revenue: roundMoney(num(salesRow.revenue)),
    count: num(salesRow.saleCount),
    quantitySold: num(unitsRow.quantitySold),
  };
};

const liveCustomerDebt = async (sequelize) => {
  const row = await queryOne(
    sequelize,
    `SELECT COALESCE(SUM("outstandingBalance"), 0) AS "totalOutstanding", COUNT(*) AS "saleCount"
     FROM sales
     WHERE "paymentMethod" = 'credit' AND status = 'completed' AND "outstandingBalance" > 0`
  );
  return {
    totalOutstanding: roundMoney(num(row.totalOutstanding)),
    count: num(row.saleCount),
  };
};

// ---------------------------------------------------------------------------
// Sequelize aggregate helpers (single-table SUM/COUNT with model `where`)
// ---------------------------------------------------------------------------

const sumAs = (column, alias) => [
  fn('COALESCE', fn('SUM', col(column)), 0),
  alias,
];
const countAs = (alias) => [fn('COUNT', literal('*')), alias];
const dayKeyAs = (column, alias = 'dateKey') => [
  fn('to_char', fn('timezone', 'Asia/Kabul', col(column)), 'YYYY-MM-DD'),
  alias,
];

/**
 * Fill every business day in `range` (up to 31 days) for short presets so
 * charts always have a continuous series.
 */
const fillSalesByDay = (byDayRows, range) => {
  let byDay = byDayRows;
  if (['today', 'yesterday', 'week', 'month'].includes(range.preset)) {
    const days =
      range.preset === 'today' || range.preset === 'yesterday'
        ? 1
        : range.preset === 'week'
          ? 7
          : Math.min(31, Math.ceil((range.endExclusive - range.start) / DAY_MS));
    if (days <= 31) {
      const keys = [];
      for (
        let t = range.start.getTime();
        t < range.endExclusive.getTime();
        t += DAY_MS
      ) {
        keys.push(formatBusinessDateKey(new Date(t)));
      }
      const byKey = new Map(byDay.map((d) => [d.date, d]));
      byDay = keys.map((key) => byKey.get(key) || { date: key, revenue: 0, count: 0 });
    }
  }
  return byDay;
};

/**
 * GET /api/reports/overview
 */
const getOverviewReport = asyncHandler(async (req, res) => {
  const { sequelize, Purchase, Product, Expense } = getModels();
  const range = parseRangeFromQuery(req.query);
  const role = req.user.role;
  let salesFilter = null;
  const data = {
    range,
    businessTimezone: BUSINESS_TIMEZONE,
    sales: null,
    purchases: null,
    expenses: null,
    inventory: null,
    supplierPayables: null,
    profitLoss: {
      grossProfit: {
        available: false,
        value: null,
        reason: 'Sales figures are not available for this role.',
      },
      netProfit: {
        available: false,
        value: null,
        reason: 'Sales figures are not available for this role.',
      },
      operatingExpenses: null,
      salesRevenue: null,
    },
    customerDebt: null,
  };

  if (role === 'admin' || role === 'cashier') {
    const scope = saleScopeForUser(req.user);
    const filter = buildSaleFilter(sequelize, { range, scope });
    salesFilter = filter;
    const [totals, credit] = await Promise.all([
      saleTotals(sequelize, filter),
      liveCustomerDebt(sequelize),
    ]);

    data.sales = {
      revenue: totals.revenue,
      transactionCount: totals.count,
      quantitySold: totals.quantitySold,
      averageTransaction:
        totals.count > 0 ? roundMoney(totals.revenue / totals.count) : 0,
    };
    data.profitLoss.salesRevenue = totals.revenue;
    data.customerDebt = {
      available: true,
      totalOutstanding: credit.totalOutstanding,
      openSaleCount: credit.count,
      note: 'Live outstanding customer credit balances. Not counted as cash collected.',
    };
  }

  if (role === 'admin' || role === 'stock_clerk') {
    const [purchaseRow, payableRow, lowStock, outOfStock, activeProducts] =
      await Promise.all([
        Purchase.findOne({
          attributes: [
            sumAs('total', 'receivedTotal'),
            countAs('receivedCount'),
            sumAs('amountPaid', 'amountPaidSum'),
          ],
          where: {
            status: 'received',
            receivedAt: { [Op.gte]: range.start, [Op.lt]: range.endExclusive },
          },
          raw: true,
        }),
        Purchase.findOne({
          attributes: [
            sumAs('outstandingBalance', 'totalOutstanding'),
            countAs('purchaseCount'),
          ],
          where: { status: 'received', outstandingBalance: { [Op.gt]: 0 } },
          raw: true,
        }),
        Product.count({
          where: {
            [Op.and]: [
              { isActive: true, stockQuantity: { [Op.gt]: 0 } },
              LOW_STOCK_SQL,
            ],
          },
        }),
        Product.count({
          where: { isActive: true, stockQuantity: { [Op.lte]: 0 } },
        }),
        Product.count({ where: { isActive: true } }),
      ]);

    data.purchases = {
      receivedTotal: roundMoney(num(purchaseRow?.receivedTotal)),
      receivedCount: num(purchaseRow?.receivedCount),
      amountPaidInPeriod: roundMoney(num(purchaseRow?.amountPaidSum)),
      note: 'Received purchase totals use receivedAt within the selected period. Amount paid is the cumulative paid on those received purchases, not payments recorded in-period.',
    };
    data.supplierPayables = {
      totalOutstanding: roundMoney(num(payableRow?.totalOutstanding)),
      purchaseCount: num(payableRow?.purchaseCount),
    };
    data.inventory = {
      activeProducts,
      lowStockCount: lowStock,
      outOfStockCount: outOfStock,
    };
  }

  if (role === 'admin') {
    const expenseRow = await Expense.findOne({
      attributes: [sumAs('amount', 'expenseTotal'), countAs('expenseCount')],
      where: {
        expenseDate: { [Op.gte]: range.start, [Op.lt]: range.endExclusive },
      },
      raw: true,
    });
    data.expenses = {
      total: roundMoney(num(expenseRow?.expenseTotal)),
      count: num(expenseRow?.expenseCount),
    };
    data.profitLoss.operatingExpenses = data.expenses.total;
  }

  if (salesFilter && data.sales) {
    const cogs = await computeCogs(sequelize, salesFilter);
    const profit = profitFromRevenue(
      data.sales.revenue,
      cogs,
      role === 'admin' ? data.expenses?.total ?? 0 : null
    );
    data.profitLoss.cogs = profit.cogs;
    data.profitLoss.grossProfit = profit.grossProfit;
    data.profitLoss.netProfit = profit.netProfit;
  }

  return sendSuccess(res, {
    message: 'Overview report retrieved successfully',
    data,
  });
});

/**
 * GET /api/reports/sales
 */
const getSalesReport = asyncHandler(async (req, res) => {
  requireSalesAccess(req.user);
  const { sequelize, Sale } = getModels();
  const range = parseRangeFromQuery(req.query);
  const scope = saleScopeForUser(req.user);
  const { page, limit, skip } = parsePageLimit(req.query);

  const filter = buildSaleFilter(sequelize, {
    range,
    scope,
    paymentMethod: req.query.paymentMethod
      ? String(req.query.paymentMethod)
      : undefined,
  });

  const [
    totals,
    byDayRows,
    byPaymentRows,
    topProductRows,
    byCategoryRows,
    saleRows,
    total,
  ] = await Promise.all([
    saleTotals(sequelize, filter),
    queryRows(
      sequelize,
      `SELECT to_char(s."soldAt" AT TIME ZONE 'Asia/Kabul', 'YYYY-MM-DD') AS "dateKey",
              COALESCE(SUM(s.total), 0) AS revenue,
              COUNT(*) AS "saleCount"
       FROM sales s
       WHERE ${filter.sql}
       GROUP BY to_char(s."soldAt" AT TIME ZONE 'Asia/Kabul', 'YYYY-MM-DD')
       ORDER BY "dateKey" ASC`,
      filter.replacements
    ),
    queryRows(
      sequelize,
      `SELECT s."paymentMethod" AS "paymentMethod",
              COALESCE(SUM(s.total), 0) AS revenue,
              COUNT(*) AS "saleCount"
       FROM sales s
       WHERE ${filter.sql}
       GROUP BY s."paymentMethod"
       ORDER BY revenue DESC`,
      filter.replacements
    ),
    queryRows(
      sequelize,
      `SELECT si.product_id AS "productId",
              MAX(si.product_name_en) AS "productName",
              SUM(si.quantity) AS "quantitySold",
              ROUND(SUM(si."lineTotal"), 2) AS revenue
       FROM sale_items si
       INNER JOIN sales s ON s.id = si.sale_id
       WHERE ${filter.sql}
       GROUP BY si.product_id
       ORDER BY "quantitySold" DESC, revenue DESC, si.product_id ASC
       LIMIT 10`,
      filter.replacements
    ),
    queryRows(
      sequelize,
      `SELECT p.category_id AS "categoryId",
              MAX(COALESCE(c.name, 'Uncategorized')) AS "categoryName",
              ROUND(SUM(si."lineTotal"), 2) AS revenue,
              SUM(si.quantity) AS "quantitySold"
       FROM sale_items si
       INNER JOIN sales s ON s.id = si.sale_id
       LEFT JOIN products p ON p.id = si.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE ${filter.sql}
       GROUP BY p.category_id
       ORDER BY revenue DESC`,
      filter.replacements
    ),
    Sale.findAll({
      where: filter.where,
      attributes: [
        'id',
        'saleNumber',
        'soldAt',
        'total',
        'paymentMethod',
        'status',
        'cashierName',
        'itemCount',
      ],
      order: [
        ['soldAt', 'DESC'],
        ['id', 'DESC'],
      ],
      offset: skip,
      limit,
    }),
    Sale.count({ where: filter.where }),
  ]);

  const byDay = fillSalesByDay(
    byDayRows.map((r) => ({
      date: r.dateKey,
      revenue: roundMoney(num(r.revenue)),
      count: num(r.saleCount),
    })),
    range
  );

  return sendSuccess(res, {
    message: 'Sales report retrieved successfully',
    data: {
      range,
      businessTimezone: BUSINESS_TIMEZONE,
      summary: {
        revenue: totals.revenue,
        transactionCount: totals.count,
        quantitySold: totals.quantitySold,
        averageTransaction:
          totals.count > 0 ? roundMoney(totals.revenue / totals.count) : 0,
      },
      byDay,
      byPaymentMethod: byPaymentRows.map((r) => ({
        paymentMethod: r.paymentMethod || 'unknown',
        revenue: roundMoney(num(r.revenue)),
        count: num(r.saleCount),
      })),
      topProducts: topProductRows.map((r) => ({
        productId: idOrNull(r.productId),
        productName: r.productName,
        quantitySold: num(r.quantitySold),
        revenue: roundMoney(num(r.revenue)),
      })),
      byCategory: byCategoryRows.map((r) => ({
        categoryId: idOrNull(r.categoryId),
        categoryName: r.categoryName,
        revenue: roundMoney(num(r.revenue)),
        quantitySold: num(r.quantitySold),
      })),
      sales: toApi(saleRows),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

/**
 * GET /api/reports/purchases
 */
const getPurchasesReport = asyncHandler(async (req, res) => {
  requirePurchaseAccess(req.user);
  const { Purchase } = getModels();
  const range = parseRangeFromQuery(req.query);
  const { page, limit, skip } = parsePageLimit(req.query);

  const where = {
    status: 'received',
    receivedAt: { [Op.gte]: range.start, [Op.lt]: range.endExclusive },
  };
  if (req.query.supplier) {
    assertValidObjectId(req.query.supplier, 'supplier ID');
    where.supplierId = req.query.supplier;
  }

  const [aggRow, bySupplier, byDay, purchases, total] = await Promise.all([
    Purchase.findOne({
      attributes: [
        sumAs('total', 'receivedTotal'),
        countAs('receivedCount'),
        sumAs('amountPaid', 'amountPaidSum'),
        sumAs('outstandingBalance', 'outstandingSum'),
      ],
      where,
      raw: true,
    }),
    Purchase.findAll({
      attributes: [
        'supplierId',
        [fn('MAX', col('supplierName')), 'supplierName'],
        sumAs('total', 'receivedTotal'),
        sumAs('amountPaid', 'amountPaidSum'),
        sumAs('outstandingBalance', 'outstandingSum'),
        countAs('purchaseCount'),
      ],
      where,
      group: [col('supplier_id')],
      order: [[literal('"receivedTotal"'), 'DESC']],
      raw: true,
    }),
    Purchase.findAll({
      attributes: [
        dayKeyAs('receivedAt'),
        sumAs('total', 'receivedTotal'),
        countAs('purchaseCount'),
      ],
      where,
      group: [literal('"dateKey"')],
      order: [[literal('"dateKey"'), 'ASC']],
      raw: true,
    }),
    Purchase.findAll({
      where,
      attributes: [
        'id',
        'purchaseNumber',
        'purchaseDate',
        'receivedAt',
        'total',
        'amountPaid',
        'outstandingBalance',
        'paymentStatus',
        'status',
        'supplierName',
      ],
      order: [
        ['receivedAt', 'DESC'],
        ['id', 'DESC'],
      ],
      offset: skip,
      limit,
    }),
    Purchase.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Purchase report retrieved successfully',
    data: {
      range,
      businessTimezone: BUSINESS_TIMEZONE,
      summary: {
        receivedTotal: roundMoney(num(aggRow?.receivedTotal)),
        receivedCount: num(aggRow?.receivedCount),
        amountPaid: roundMoney(num(aggRow?.amountPaidSum)),
        outstandingBalance: roundMoney(num(aggRow?.outstandingSum)),
        note: 'amountPaid/outstandingBalance are cumulative on each received purchase, not payments recorded only inside the selected period.',
      },
      bySupplier: bySupplier.map((r) => ({
        supplierId: idOrNull(r.supplierId),
        supplierName: r.supplierName,
        receivedTotal: roundMoney(num(r.receivedTotal)),
        amountPaid: roundMoney(num(r.amountPaidSum)),
        outstandingBalance: roundMoney(num(r.outstandingSum)),
        count: num(r.purchaseCount),
      })),
      byDay: byDay.map((r) => ({
        date: r.dateKey,
        receivedTotal: roundMoney(num(r.receivedTotal)),
        count: num(r.purchaseCount),
      })),
      purchases: toApi(purchases),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

/**
 * GET /api/reports/expenses
 */
const getExpensesReport = asyncHandler(async (req, res) => {
  requireExpenseAccess(req.user);
  const { Expense } = getModels();
  const range = parseRangeFromQuery(req.query);
  const { page, limit, skip } = parsePageLimit(req.query);

  const where = {
    expenseDate: { [Op.gte]: range.start, [Op.lt]: range.endExclusive },
  };
  if (req.query.category) where.category = parseCategory(req.query.category);
  if (req.query.paymentMethod) {
    where.paymentMethod = parsePaymentMethod(req.query.paymentMethod);
  }

  const [aggRow, byCategory, byDay, byPayment, expenses, total] =
    await Promise.all([
      Expense.findOne({
        attributes: [sumAs('amount', 'expenseTotal'), countAs('expenseCount')],
        where,
        raw: true,
      }),
      Expense.findAll({
        attributes: [
          'category',
          sumAs('amount', 'expenseTotal'),
          countAs('expenseCount'),
        ],
        where,
        group: ['category'],
        order: [[literal('"expenseTotal"'), 'DESC']],
        raw: true,
      }),
      Expense.findAll({
        attributes: [
          dayKeyAs('expenseDate'),
          sumAs('amount', 'expenseTotal'),
          countAs('expenseCount'),
        ],
        where,
        group: [literal('"dateKey"')],
        order: [[literal('"dateKey"'), 'ASC']],
        raw: true,
      }),
      Expense.findAll({
        attributes: [
          'paymentMethod',
          sumAs('amount', 'expenseTotal'),
          countAs('expenseCount'),
        ],
        where,
        group: ['paymentMethod'],
        order: [[literal('"expenseTotal"'), 'DESC']],
        raw: true,
      }),
      Expense.findAll({
        where,
        order: [
          ['expenseDate', 'DESC'],
          ['createdAt', 'DESC'],
          ['id', 'DESC'],
        ],
        offset: skip,
        limit,
      }),
      Expense.count({ where }),
    ]);

  return sendSuccess(res, {
    message: 'Expense report retrieved successfully',
    data: {
      range,
      businessTimezone: BUSINESS_TIMEZONE,
      summary: {
        total: roundMoney(num(aggRow?.expenseTotal)),
        count: num(aggRow?.expenseCount),
      },
      byCategory: byCategory.map((r) => ({
        category: r.category,
        total: roundMoney(num(r.expenseTotal)),
        count: num(r.expenseCount),
      })),
      byDay: byDay.map((r) => ({
        date: r.dateKey,
        total: roundMoney(num(r.expenseTotal)),
        count: num(r.expenseCount),
      })),
      byPaymentMethod: byPayment.map((r) => ({
        paymentMethod: r.paymentMethod,
        total: roundMoney(num(r.expenseTotal)),
        count: num(r.expenseCount),
      })),
      expenses: toApi(expenses),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

/**
 * GET /api/reports/profit-loss
 */
const getProfitLossReport = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') {
    throw new AppError('You do not have permission to view profit and loss.', 403);
  }
  const { sequelize, Sale, Expense } = getModels();
  const range = parseRangeFromQuery(req.query);

  const [salesRow, expenseRow] = await Promise.all([
    Sale.findOne({
      attributes: [sumAs('total', 'revenue'), countAs('saleCount')],
      where: {
        status: 'completed',
        soldAt: { [Op.gte]: range.start, [Op.lt]: range.endExclusive },
      },
      raw: true,
    }),
    Expense.findOne({
      attributes: [sumAs('amount', 'expenseTotal'), countAs('expenseCount')],
      where: {
        expenseDate: { [Op.gte]: range.start, [Op.lt]: range.endExclusive },
      },
      raw: true,
    }),
  ]);

  const salesRevenue = roundMoney(num(salesRow?.revenue));
  const operatingExpenses = roundMoney(num(expenseRow?.expenseTotal));
  const filter = buildSaleFilter(sequelize, { range });
  const cogs = await computeCogs(sequelize, filter);
  const profit = profitFromRevenue(salesRevenue, cogs, operatingExpenses);

  return sendSuccess(res, {
    message: 'Profit and loss report retrieved successfully',
    data: {
      range,
      businessTimezone: BUSINESS_TIMEZONE,
      salesRevenue,
      salesCount: num(salesRow?.saleCount),
      cogs: profit.cogs,
      grossProfit: profit.grossProfit,
      operatingExpenses,
      expenseCount: num(expenseRow?.expenseCount),
      netProfit: profit.netProfit,
      note: 'Gross profit is sales revenue minus the purchase cost saved on each sale. Older sales use the product purchase price when the sale did not store a cost.',
    },
  });
});

/**
 * GET /api/reports/inventory
 */
const getInventoryReport = asyncHandler(async (req, res) => {
  requireInventoryAccess(req.user);
  const { Product, Category, InventoryMovement } = getModels();
  const { page, limit, skip } = parsePageLimit(req.query);

  const productConditions = [{ isActive: true }];
  if (req.query.stock === 'low') {
    productConditions.push({ stockQuantity: { [Op.gt]: 0 } }, LOW_STOCK_SQL);
  } else if (req.query.stock === 'out') {
    productConditions.push({ stockQuantity: { [Op.lte]: 0 } });
  }
  if (req.query.category) {
    assertValidObjectId(req.query.category, 'category ID');
    productConditions.push({ categoryId: req.query.category });
  }
  if (req.query.search && String(req.query.search).trim()) {
    const term = likeTerm(req.query.search);
    productConditions.push({
      [Op.or]: [
        { nameEn: { [Op.iLike]: term } },
        { barcode: { [Op.iLike]: term } },
      ],
    });
  }
  const productWhere = { [Op.and]: productConditions };

  const movementWhere = {};
  if (req.query.productId) {
    assertValidObjectId(req.query.productId, 'product ID');
    movementWhere.productId = req.query.productId;
  }
  if (req.query.movementType) {
    movementWhere.type = String(req.query.movementType);
  }

  const [
    activeProducts,
    lowStockCount,
    outOfStockCount,
    valuationRow,
    products,
    productTotal,
    movements,
    movementTotal,
  ] = await Promise.all([
    Product.count({ where: { isActive: true } }),
    Product.count({
      where: {
        [Op.and]: [
          { isActive: true, stockQuantity: { [Op.gt]: 0 } },
          LOW_STOCK_SQL,
        ],
      },
    }),
    Product.count({ where: { isActive: true, stockQuantity: { [Op.lte]: 0 } } }),
    Product.findOne({
      attributes: [
        [
          fn(
            'COALESCE',
            fn('SUM', literal('"stockQuantity" * "purchasePrice"')),
            0
          ),
          'estimatedValue',
        ],
        sumAs('stockQuantity', 'totalUnits'),
      ],
      where: { isActive: true },
      raw: true,
    }),
    Product.findAll({
      where: productWhere,
      attributes: [
        'id',
        'nameEn',
        'nameFa',
        'namePs',
        'barcode',
        'stockQuantity',
        'minStockThreshold',
        'purchasePrice',
        'sellingPrice',
        'unit',
      ],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name'],
          required: false,
        },
      ],
      order: [
        ['stockQuantity', 'ASC'],
        ['nameEn', 'ASC'],
        ['id', 'ASC'],
      ],
      offset: skip,
      limit,
    }),
    Product.count({ where: productWhere }),
    InventoryMovement.findAll({
      where: movementWhere,
      attributes: [
        'id',
        'productId',
        'productName',
        'type',
        'quantityChange',
        'previousStock',
        'resultingStock',
        'reason',
        'createdAt',
        'purchaseId',
        'saleId',
      ],
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 50,
    }),
    InventoryMovement.count({ where: movementWhere }),
  ]);

  return sendSuccess(res, {
    message: 'Inventory report retrieved successfully',
    data: {
      businessTimezone: BUSINESS_TIMEZONE,
      summary: {
        activeProducts,
        lowStockCount,
        outOfStockCount,
        totalUnits: num(valuationRow?.totalUnits),
        estimatedInventoryValue: roundMoney(num(valuationRow?.estimatedValue)),
        valuationBasis:
          'Estimated value = current stockQuantity × current product purchasePrice. Not historical COGS.',
      },
      products: products.map((row) => {
        const p = toApi(row);
        return {
          ...p,
          productName: p.name?.en || 'Product',
          categoryName: p.category?.name || 'Uncategorized',
          estimatedValue: roundMoney((p.stockQuantity || 0) * (p.purchasePrice || 0)),
        };
      }),
      movements: toApi(movements),
      meta: {
        products: {
          total: productTotal,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(productTotal / limit)),
        },
        movements: { total: movementTotal, limit: 50 },
      },
    },
  });
});

/**
 * GET /api/reports/supplier-payables
 */
const getSupplierPayablesReport = asyncHandler(async (req, res) => {
  requirePurchaseAccess(req.user);
  const { Purchase } = getModels();
  const { page, limit, skip } = parsePageLimit(req.query);

  const where = {
    status: 'received',
    outstandingBalance: { [Op.gt]: 0 },
  };
  if (req.query.supplier) {
    assertValidObjectId(req.query.supplier, 'supplier ID');
    where.supplierId = req.query.supplier;
  }
  if (req.query.search && String(req.query.search).trim()) {
    const term = likeTerm(req.query.search);
    where[Op.or] = [
      { purchaseNumber: { [Op.iLike]: term } },
      { supplierName: { [Op.iLike]: term } },
    ];
  }

  const [aggRow, bySupplier, purchases, total] = await Promise.all([
    Purchase.findOne({
      attributes: [
        sumAs('outstandingBalance', 'outstandingSum'),
        sumAs('total', 'originalTotal'),
        sumAs('amountPaid', 'amountPaidSum'),
        countAs('purchaseCount'),
      ],
      where,
      raw: true,
    }),
    Purchase.findAll({
      attributes: [
        'supplierId',
        [fn('MAX', col('supplierName')), 'supplierName'],
        sumAs('outstandingBalance', 'outstandingSum'),
        sumAs('total', 'originalTotal'),
        sumAs('amountPaid', 'amountPaidSum'),
        countAs('purchaseCount'),
      ],
      where,
      group: [col('supplier_id')],
      order: [[literal('"outstandingSum"'), 'DESC']],
      raw: true,
    }),
    Purchase.findAll({
      where,
      attributes: [
        'id',
        'purchaseNumber',
        'purchaseDate',
        'total',
        'amountPaid',
        'outstandingBalance',
        'paymentStatus',
        'status',
        'supplierName',
        'supplierId',
      ],
      order: [
        ['outstandingBalance', 'DESC'],
        ['purchaseDate', 'DESC'],
        ['id', 'DESC'],
      ],
      offset: skip,
      limit,
    }),
    Purchase.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Supplier payables report retrieved successfully',
    data: {
      businessTimezone: BUSINESS_TIMEZONE,
      summary: {
        totalOutstanding: roundMoney(num(aggRow?.outstandingSum)),
        originalTotal: roundMoney(num(aggRow?.originalTotal)),
        amountPaid: roundMoney(num(aggRow?.amountPaidSum)),
        purchaseCount: num(aggRow?.purchaseCount),
        note: 'Only received purchases with outstandingBalance > 0. Drafts and cancelled purchases excluded.',
      },
      bySupplier: bySupplier.map((r) => ({
        supplierId: idOrNull(r.supplierId),
        supplierName: r.supplierName,
        totalOutstanding: roundMoney(num(r.outstandingSum)),
        originalTotal: roundMoney(num(r.originalTotal)),
        amountPaid: roundMoney(num(r.amountPaidSum)),
        count: num(r.purchaseCount),
      })),
      purchases: toApi(purchases),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

/**
 * GET /api/reports/customer-debt
 * Credit sales and repayments only — outstanding debt is never counted as cash collected.
 */
const getCustomerDebtReport = asyncHandler(async (req, res) => {
  requireCustomerCreditAccess(req.user);
  const { sequelize, Sale, Customer } = getModels();
  const range = parseRangeFromQuery(req.query);
  const { page, limit, skip } = parsePageLimit(req.query);
  const now = new Date();

  const where = {
    paymentMethod: 'credit',
    status: 'completed',
    soldAt: { [Op.gte]: range.start, [Op.lt]: range.endExclusive },
  };

  if (req.query.customer) {
    assertValidObjectId(req.query.customer, 'customer ID');
    where.customerId = req.query.customer;
  }
  if (req.query.search && String(req.query.search).trim()) {
    const term = likeTerm(req.query.search);
    where[Op.or] = [
      { saleNumber: { [Op.iLike]: term } },
      { customerName: { [Op.iLike]: term } },
      { customerPhone: { [Op.iLike]: term } },
    ];
  }

  const creditSaleRows = await Sale.findAll({
    where,
    attributes: [
      'id',
      'saleNumber',
      'soldAt',
      'total',
      'amountPaid',
      'outstandingBalance',
      'creditStatus',
      'dueDate',
      'customerId',
      'customerName',
      'customerPhone',
    ],
    order: [
      ['soldAt', 'DESC'],
      ['id', 'DESC'],
    ],
  });
  // Plain objects with model getters applied (decimals as numbers)
  const creditSales = creditSaleRows.map((row) => row.get({ plain: true }));

  let totalCreditSales = 0;
  let totalRepaymentsCollected = 0;
  let totalOutstanding = 0;
  let unpaidBalance = 0;
  let partialBalance = 0;
  let overdueBalance = 0;

  const byCustomerMap = new Map();

  for (const sale of creditSales) {
    const status = deriveCreditStatus({
      total: sale.total,
      amountPaid: sale.amountPaid,
      outstandingBalance: sale.outstandingBalance,
      dueDate: sale.dueDate,
      now,
    });
    sale.creditStatus = status;

    totalCreditSales = roundMoney(totalCreditSales + sale.total);
    totalRepaymentsCollected = roundMoney(
      totalRepaymentsCollected + (sale.amountPaid || 0)
    );
    const outstanding = roundMoney(sale.outstandingBalance || 0);
    totalOutstanding = roundMoney(totalOutstanding + outstanding);

    if (outstanding > 0) {
      if (status === 'overdue') {
        overdueBalance = roundMoney(overdueBalance + outstanding);
      } else if (status === 'unpaid') {
        unpaidBalance = roundMoney(unpaidBalance + outstanding);
      } else if (status === 'partial') {
        partialBalance = roundMoney(partialBalance + outstanding);
      }
    }

    const customerKey = sale.customerId != null ? String(sale.customerId) : 'unknown';
    if (!byCustomerMap.has(customerKey)) {
      byCustomerMap.set(customerKey, {
        customerId: idOrNull(sale.customerId),
        customerName: sale.customerName || 'Unknown',
        customerPhone: sale.customerPhone || '',
        totalCredit: 0,
        amountPaid: 0,
        outstandingBalance: 0,
        saleCount: 0,
        statuses: [],
      });
    }
    const row = byCustomerMap.get(customerKey);
    row.totalCredit = roundMoney(row.totalCredit + sale.total);
    row.amountPaid = roundMoney(row.amountPaid + (sale.amountPaid || 0));
    row.outstandingBalance = roundMoney(row.outstandingBalance + outstanding);
    row.saleCount += 1;
    if (outstanding > 0) row.statuses.push(status);
  }

  const byCustomer = Array.from(byCustomerMap.values())
    .map((row) => {
      let paymentStatus = 'paid';
      if (row.outstandingBalance > 0) {
        if (row.statuses.includes('overdue')) paymentStatus = 'overdue';
        else if (row.statuses.includes('partial') || row.amountPaid > 0) {
          paymentStatus = 'partial';
        } else paymentStatus = 'unpaid';
      }
      return {
        customerId: row.customerId,
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        totalCredit: row.totalCredit,
        amountPaid: row.amountPaid,
        outstandingBalance: row.outstandingBalance,
        saleCount: row.saleCount,
        paymentStatus,
      };
    })
    .sort((a, b) => b.outstandingBalance - a.outstandingBalance);

  const openDebts = creditSales.filter((s) => (s.outstandingBalance || 0) > 0);
  const totalOpen = openDebts.length;
  const pageDebts = openDebts.slice(skip, skip + limit);

  // Shop-wide current book (not range-limited) for live outstanding KPI
  const [live, customerCountWithDebt] = await Promise.all([
    liveCustomerDebt(sequelize),
    Customer.count({ where: { outstandingBalance: { [Op.gt]: 0 } } }),
  ]);

  return sendSuccess(res, {
    message: 'Customer credit / debt report retrieved successfully',
    data: {
      available: true,
      businessTimezone: BUSINESS_TIMEZONE,
      range,
      summary: {
        totalOutstandingDebt: totalOutstanding,
        liveOutstandingDebt: live.totalOutstanding,
        totalCreditSales,
        totalRepaymentsCollected,
        unpaidBalances: unpaidBalance,
        partiallyPaidBalances: partialBalance,
        overdueBalances: overdueBalance,
        customersWithDebt: customerCountWithDebt,
        creditSaleCount: creditSales.length,
        openSaleCount: totalOpen,
        note:
          'Credit sale totals are purchase value on account. Repayments collected are cash/card received against those sales. Outstanding debt is never counted as revenue collected.',
      },
      byCustomer,
      debts: pageDebts.map((sale) => ({
        saleId: idOrNull(sale.id),
        saleNumber: sale.saleNumber,
        soldAt: sale.soldAt,
        customerId: idOrNull(sale.customerId),
        customerName: sale.customerName,
        customerPhone: sale.customerPhone,
        total: sale.total,
        amountPaid: sale.amountPaid,
        outstandingBalance: sale.outstandingBalance,
        dueDate: sale.dueDate,
        creditStatus: sale.creditStatus,
      })),
      meta: {
        total: totalOpen,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(totalOpen / limit)),
      },
    },
  });
});

module.exports = {
  getOverviewReport,
  getSalesReport,
  getPurchasesReport,
  getExpensesReport,
  getProfitLossReport,
  getInventoryReport,
  getSupplierPayablesReport,
  getCustomerDebtReport,
};
