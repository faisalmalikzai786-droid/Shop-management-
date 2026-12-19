const { Op, fn, col, literal, QueryTypes } = require('sequelize');
const { getModels } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { roundMoney } = require('../utils/money');
const { toApi } = require('../utils/toApi');
const {
  BUSINESS_TIMEZONE,
  startOfBusinessDay,
  endOfBusinessDay,
  getLastNBusinessDays,
  formatBusinessDateKey,
} = require('../utils/businessDate');
const { computeCogs, profitFromRevenue } = require('../utils/profit');

/** Day bucket format used for MySQL DATE_FORMAT. */
const DAY_FORMAT = '%Y-%m-%d';

/** SQL fragment: product at or below its low-stock threshold (alias `Product`). */
const LOW_STOCK_SQL = literal(
  '`Product`.`stockQuantity` <= `Product`.`minStockThreshold`'
);

const parseRangeDays = (range) => {
  if (!range || range === '7d') return 7;
  if (range === '30d') return 30;
  throw new AppError('range must be 7d or 30d', 400);
};

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const idOrNull = (value) => (value == null ? null : String(value));

const sumAs = (column, alias) => [
  fn('COALESCE', fn('SUM', col(column)), 0),
  alias,
];
const countAs = (alias) => [fn('COUNT', literal('*')), alias];

/**
 * Cashier dashboards are scoped to their own sales.
 * Admins see store-wide sales.
 */
const saleScopeForUser = (user) => {
  if (user.role === 'admin') return {};
  if (user.role === 'cashier') return { cashierId: user.id };
  return null;
};

/**
 * Sequelize stores DATE columns as wall-clock time in the connection timezone
 * (`timezone: '+04:30'` in config/db.js = Asia/Kabul). Named replacements are
 * formatted without that timezone, so Dates are pre-formatted here to match
 * exactly what Sequelize writes for model queries. DATE_FORMAT on the stored
 * value therefore already yields the Asia/Kabul calendar day.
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

/**
 * Completed-sale filter for [start, endExclusive) as both a Sequelize `where`
 * and a raw SQL fragment on alias `s`.
 */
const buildSaleFilter = (sequelize, { start, endExclusive, scope }) => {
  const where = { status: 'completed' };
  const clauses = ["s.status = 'completed'"];
  const replacements = {};

  if (scope && scope.cashierId != null) {
    where.cashierId = scope.cashierId;
    clauses.push('s.cashier_id = :cashierId');
    replacements.cashierId = scope.cashierId;
  }

  if (start && endExclusive) {
    where.soldAt = { [Op.gte]: start, [Op.lt]: endExclusive };
    clauses.push('s.soldAt >= :rangeStart AND s.soldAt < :rangeEnd');
    replacements.rangeStart = toSqlDateTime(sequelize, start);
    replacements.rangeEnd = toSqlDateTime(sequelize, endExclusive);
  }

  return { where, sql: clauses.join(' AND '), replacements };
};

const saleRevenueAndCount = async (Sale, where) => {
  const row = await Sale.findOne({
    attributes: [sumAs('total', 'revenue'), countAs('saleCount')],
    where,
    raw: true,
  });
  return {
    revenue: roundMoney(num(row?.revenue)),
    count: num(row?.saleCount),
  };
};

const ALERT_PRODUCT_ATTRIBUTES = [
  'id',
  'nameEn',
  'nameFa',
  'namePs',
  'barcode',
  'stockQuantity',
  'minStockThreshold',
  'unit',
];

const getInventoryAlerts = async (limit = 8) => {
  const { Product } = getModels();
  const lowStockWhere = {
    [Op.and]: [
      { isActive: true, stockQuantity: { [Op.gt]: 0 } },
      LOW_STOCK_SQL,
    ],
  };
  const outOfStockWhere = { isActive: true, stockQuantity: { [Op.lte]: 0 } };

  const [lowStockCount, outOfStockCount, lowStockProducts, outOfStockProducts] =
    await Promise.all([
      Product.count({ where: lowStockWhere }),
      Product.count({ where: outOfStockWhere }),
      Product.findAll({
        where: lowStockWhere,
        attributes: ALERT_PRODUCT_ATTRIBUTES,
        order: [
          ['stockQuantity', 'ASC'],
          ['id', 'ASC'],
        ],
        limit,
      }),
      Product.findAll({
        where: outOfStockWhere,
        attributes: ALERT_PRODUCT_ATTRIBUTES,
        order: [
          ['updatedAt', 'DESC'],
          ['id', 'DESC'],
        ],
        limit,
      }),
    ]);

  return {
    lowStockCount,
    outOfStockCount,
    lowStockProducts: toApi(lowStockProducts),
    outOfStockProducts: toApi(outOfStockProducts),
  };
};

const getSupplierOutstanding = async () => {
  const { Purchase } = getModels();
  // Only received purchases are real liabilities; drafts and cancelled are excluded
  const row = await Purchase.findOne({
    attributes: [
      sumAs('outstandingBalance', 'totalOutstanding'),
      countAs('purchaseCount'),
    ],
    where: { status: 'received', outstandingBalance: { [Op.gt]: 0 } },
    raw: true,
  });

  return {
    totalOutstanding: roundMoney(num(row?.totalOutstanding)),
    purchaseCount: num(row?.purchaseCount),
  };
};

const getCustomerOutstanding = async () => {
  const { Sale } = getModels();
  const row = await Sale.findOne({
    attributes: [
      sumAs('outstandingBalance', 'totalOutstanding'),
      countAs('saleCount'),
    ],
    where: {
      paymentMethod: 'credit',
      status: 'completed',
      outstandingBalance: { [Op.gt]: 0 },
    },
    raw: true,
  });

  return {
    totalOutstanding: roundMoney(num(row?.totalOutstanding)),
    saleCount: num(row?.saleCount),
  };
};

const RECENT_PURCHASE_ATTRIBUTES = [
  'id',
  'purchaseNumber',
  'purchaseDate',
  'total',
  'status',
  'paymentStatus',
  'outstandingBalance',
  'supplierName',
];

/**
 * GET /api/dashboard/summary
 */
const getSummary = asyncHandler(async (req, res) => {
  const { sequelize, Sale, Product, Purchase, Expense } = getModels();
  const now = new Date();
  const todayStart = startOfBusinessDay(now);
  const todayEnd = endOfBusinessDay(now);
  const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);

  const role = req.user.role;
  const canSeeSales = role === 'admin' || role === 'cashier';
  const canSeeInventory = role === 'admin' || role === 'stock_clerk';
  const canSeePurchases = role === 'admin' || role === 'stock_clerk';
  const canSeeExpenses = role === 'admin';

  const payload = {
    generatedAt: now.toISOString(),
    businessTimezone: BUSINESS_TIMEZONE,
    businessDate: formatBusinessDateKey(now),
    role,
    kpis: {},
    inventoryAlerts: null,
    recentSales: [],
    recentPurchases: [],
    recentExpenses: [],
    totalGrossProfit: {
      available: false,
      value: null,
      reason: 'Sales figures are not available for this role.',
    },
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
  };

  let todaySaleFilter = null;

  if (canSeeSales) {
    const scope = saleScopeForUser(req.user);
    const todayFilter = buildSaleFilter(sequelize, {
      start: todayStart,
      endExclusive: todayEnd,
      scope,
    });
    const yesterdayFilter = buildSaleFilter(sequelize, {
      start: yesterdayStart,
      endExclusive: todayStart,
      scope,
    });
    const recentFilter = buildSaleFilter(sequelize, { scope });
    todaySaleFilter = todayFilter;

    const [today, yesterday, recentSales] = await Promise.all([
      saleRevenueAndCount(Sale, todayFilter.where),
      saleRevenueAndCount(Sale, yesterdayFilter.where),
      Sale.findAll({
        where: recentFilter.where,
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
        limit: 5,
      }),
    ]);

    payload.kpis.todayRevenue = today.revenue;
    payload.kpis.todaySalesCount = today.count;
    payload.kpis.yesterdayRevenue = yesterday.revenue;
    payload.kpis.yesterdaySalesCount = yesterday.count;
    payload.recentSales = toApi(recentSales);

    const customerDebt = await getCustomerOutstanding();
    payload.kpis.customerOutstanding = customerDebt.totalOutstanding;
    payload.kpis.customerOutstandingSaleCount = customerDebt.saleCount;
  }

  if (canSeeInventory) {
    const alerts = await getInventoryAlerts(8);
    payload.kpis.lowStockCount = alerts.lowStockCount;
    payload.kpis.outOfStockCount = alerts.outOfStockCount;
    payload.inventoryAlerts = {
      lowStockProducts: alerts.lowStockProducts,
      outOfStockProducts: alerts.outOfStockProducts,
    };
  }

  // Active product count is safe for all authenticated roles (catalog visibility).
  payload.kpis.activeProductCount = await Product.count({
    where: { isActive: true },
  });

  if (canSeeExpenses) {
    const todayExpenseRow = await Expense.findOne({
      attributes: [sumAs('amount', 'expenseTotal'), countAs('expenseCount')],
      where: { expenseDate: { [Op.gte]: todayStart, [Op.lt]: todayEnd } },
      raw: true,
    });
    payload.kpis.todayExpensesTotal = roundMoney(num(todayExpenseRow?.expenseTotal));
    payload.kpis.todayExpensesCount = num(todayExpenseRow?.expenseCount);

    const recentExpenses = await Expense.findAll({
      attributes: [
        'id',
        'expenseNumber',
        'expenseDate',
        'category',
        'amount',
        'paymentMethod',
        'description',
      ],
      order: [
        ['expenseDate', 'DESC'],
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 5,
    });
    payload.recentExpenses = toApi(recentExpenses);
  }

  if (canSeePurchases) {
    const outstanding = await getSupplierOutstanding();
    payload.kpis.supplierOutstanding = outstanding.totalOutstanding;
    payload.kpis.supplierOutstandingPurchaseCount = outstanding.purchaseCount;

    const todayPurchasesRow = await Purchase.findOne({
      attributes: [sumAs('total', 'purchaseTotal'), countAs('purchaseCount')],
      where: {
        status: 'received',
        receivedAt: { [Op.gte]: todayStart, [Op.lt]: todayEnd },
      },
      raw: true,
    });
    payload.kpis.todayPurchasesTotal = roundMoney(num(todayPurchasesRow?.purchaseTotal));
    payload.kpis.todayPurchasesCount = num(todayPurchasesRow?.purchaseCount);

    const recentPurchases = await Purchase.findAll({
      where: { status: { [Op.ne]: 'cancelled' } },
      attributes: RECENT_PURCHASE_ATTRIBUTES,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 5,
    });
    payload.recentPurchases = toApi(recentPurchases);
  }

  if (canSeeSales && todaySaleFilter) {
    const allSalesFilter = buildSaleFilter(sequelize, {
      scope: saleScopeForUser(req.user),
    });
    const [cogs, allCogs, allSales] = await Promise.all([
      computeCogs(sequelize, todaySaleFilter),
      computeCogs(sequelize, allSalesFilter),
      saleRevenueAndCount(Sale, allSalesFilter.where),
    ]);
    const profit = profitFromRevenue(
      payload.kpis.todayRevenue || 0,
      cogs,
      canSeeExpenses ? payload.kpis.todayExpensesTotal ?? 0 : null
    );
    payload.grossProfit = profit.grossProfit;
    payload.netProfit = profit.netProfit;
    payload.totalGrossProfit = {
      available: true,
      value: roundMoney(allSales.revenue - allCogs),
    };
  }

  return sendSuccess(res, {
    message: 'Dashboard summary retrieved successfully',
    data: payload,
  });
});

/**
 * GET /api/dashboard/sales-trend?range=7d|30d
 */
const getSalesTrend = asyncHandler(async (req, res) => {
  const role = req.user.role;
  if (role !== 'admin' && role !== 'cashier') {
    throw new AppError('You do not have permission to view sales trends.', 403);
  }

  const { sequelize } = getModels();
  const days = parseRangeDays(req.query.range);
  const { start, endExclusive, keys } = getLastNBusinessDays(days);
  const scope = saleScopeForUser(req.user);
  const filter = buildSaleFilter(sequelize, { start, endExclusive, scope });

  const rows = await queryRows(
    sequelize,
    `SELECT DATE_FORMAT(s.soldAt, '${DAY_FORMAT}') AS dateKey,
            COALESCE(SUM(s.total), 0) AS revenue,
            COUNT(*) AS saleCount
     FROM sales s
     WHERE ${filter.sql}
     GROUP BY DATE_FORMAT(s.soldAt, '${DAY_FORMAT}')
     ORDER BY dateKey ASC`,
    filter.replacements
  );

  const byDay = new Map(rows.map((r) => [r.dateKey, r]));
  const series = keys.map((key) => ({
    date: key,
    revenue: roundMoney(num(byDay.get(key)?.revenue)),
    count: num(byDay.get(key)?.saleCount),
  }));

  return sendSuccess(res, {
    message: 'Sales trend retrieved successfully',
    data: {
      range: `${days}d`,
      businessTimezone: BUSINESS_TIMEZONE,
      series,
      grossProfitAvailable: false,
    },
  });
});

/**
 * GET /api/dashboard/top-products?range=7d|30d
 */
const getTopProducts = asyncHandler(async (req, res) => {
  const role = req.user.role;
  if (role !== 'admin' && role !== 'cashier') {
    throw new AppError('You do not have permission to view top products.', 403);
  }

  const { sequelize } = getModels();
  const days = parseRangeDays(req.query.range);
  const { start, endExclusive } = getLastNBusinessDays(days);
  const scope = saleScopeForUser(req.user);
  const filter = buildSaleFilter(sequelize, { start, endExclusive, scope });

  const rows = await queryRows(
    sequelize,
    `SELECT si.product_id AS productId,
            MAX(si.product_name_en) AS productName,
            SUM(si.quantity) AS quantitySold,
            ROUND(SUM(si.lineTotal), 2) AS revenue
     FROM sale_items si
     INNER JOIN sales s ON s.id = si.sale_id
     WHERE ${filter.sql}
     GROUP BY si.product_id
     ORDER BY quantitySold DESC, revenue DESC, si.product_id ASC
     LIMIT 5`,
    filter.replacements
  );

  const products = rows.map((r) => ({
    productId: idOrNull(r.productId),
    productName: r.productName,
    quantitySold: num(r.quantitySold),
    revenue: roundMoney(num(r.revenue)),
  }));

  return sendSuccess(res, {
    message: 'Top products retrieved successfully',
    data: {
      range: `${days}d`,
      products,
    },
  });
});

/**
 * GET /api/dashboard/sales-by-category?range=7d|30d
 * Joins sale line items → products → categories (Uncategorized when missing).
 */
const getSalesByCategory = asyncHandler(async (req, res) => {
  const role = req.user.role;
  if (role !== 'admin' && role !== 'cashier') {
    throw new AppError(
      'You do not have permission to view sales by category.',
      403
    );
  }

  const { sequelize } = getModels();
  const days = parseRangeDays(req.query.range);
  const { start, endExclusive } = getLastNBusinessDays(days);
  const scope = saleScopeForUser(req.user);
  const filter = buildSaleFilter(sequelize, { start, endExclusive, scope });

  const rawRows = await queryRows(
    sequelize,
    `SELECT p.category_id AS categoryId,
            MAX(COALESCE(c.name, 'Uncategorized')) AS categoryName,
            ROUND(SUM(si.lineTotal), 2) AS revenue,
            SUM(si.quantity) AS quantitySold
     FROM sale_items si
     INNER JOIN sales s ON s.id = si.sale_id
     LEFT JOIN products p ON p.id = si.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE ${filter.sql}
     GROUP BY p.category_id
     ORDER BY revenue DESC`,
    filter.replacements
  );

  const rows = rawRows.map((r) => ({
    categoryId: idOrNull(r.categoryId),
    categoryName: r.categoryName,
    revenue: roundMoney(num(r.revenue)),
    quantitySold: num(r.quantitySold),
  }));

  const totalRevenue = roundMoney(
    rows.reduce((sum, row) => sum + (row.revenue || 0), 0)
  );
  const categories = rows.map((row) => ({
    ...row,
    percentage:
      totalRevenue > 0
        ? Math.round(((row.revenue || 0) / totalRevenue) * 1000) / 10
        : 0,
  }));

  return sendSuccess(res, {
    message: 'Sales by category retrieved successfully',
    data: {
      range: `${days}d`,
      businessTimezone: BUSINESS_TIMEZONE,
      totalRevenue,
      categories,
    },
  });
});

/**
 * GET /api/dashboard/recent-activity
 * Convenience alias combining recent sales/purchases already in summary.
 */
const getRecentActivity = asyncHandler(async (req, res) => {
  const { Sale, Purchase } = getModels();
  const role = req.user.role;
  const result = { recentSales: [], recentPurchases: [] };

  if (role === 'admin' || role === 'cashier') {
    const scope = saleScopeForUser(req.user);
    const where = { status: 'completed', ...(scope || {}) };
    const sales = await Sale.findAll({
      where,
      attributes: [
        'id',
        'saleNumber',
        'soldAt',
        'total',
        'paymentMethod',
        'status',
        'cashierName',
      ],
      order: [
        ['soldAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 8,
    });
    result.recentSales = toApi(sales);
  }

  if (role === 'admin' || role === 'stock_clerk') {
    const purchases = await Purchase.findAll({
      where: { status: { [Op.ne]: 'cancelled' } },
      attributes: RECENT_PURCHASE_ATTRIBUTES,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 8,
    });
    result.recentPurchases = toApi(purchases);
  }

  return sendSuccess(res, {
    message: 'Recent activity retrieved successfully',
    data: result,
  });
});

module.exports = {
  getSummary,
  getSalesTrend,
  getTopProducts,
  getSalesByCategory,
  getRecentActivity,
};
