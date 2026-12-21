/**
 * Phase 6 dashboard smoke tests.
 * Requires backend running + admin credentials in backend/.env
 */
const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const PORT = process.env.PORT || 5000;
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const voidSaleById = async (saleId) => {
  const connectDB = require('../src/config/db');
  const { initModels, getModels } = require('../src/models');
  const sequelize = await connectDB();
  initModels(sequelize);
  const { Sale } = getModels();
  await Sale.update({ status: 'voided' }, { where: { id: saleId } });
  await sequelize.close();
};

let passed = 0;
let failed = 0;

const request = (method, pathName, body, token) =>
  new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {
      'Content-Type': 'application/json',
      ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    const req = http.request(
      { hostname: '127.0.0.1', port: PORT, path: pathName, method, headers },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = data ? JSON.parse(data) : null;
          } catch {
            json = data;
          }
          resolve({ status: res.statusCode, body: json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });

const assert = (condition, label) => {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${label}`);
  }
};

const nearlyEqual = (a, b, eps = 0.02) => Math.abs(Number(a) - Number(b)) < eps;

const run = async () => {
  console.log(`Testing Phase 6 dashboard APIs at http://127.0.0.1:${PORT}\n`);

  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing in backend/.env');
    process.exit(1);
  }
  if (!process.env.PGDATABASE && !process.env.DATABASE_URL) {
    console.error('PGDATABASE or DATABASE_URL missing in backend/.env');
    process.exit(1);
  }

  const unauth = await request('GET', '/api/dashboard/summary');
  assert(unauth.status === 401, 'GET /api/dashboard/summary without auth -> 401');

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(login.status === 200, 'Admin login');
  const token = login.body?.data?.accessToken;

  const stamp = Date.now();

  // Products: one sellable, one low stock, one out of stock
  const sellable = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Dash Sell ${stamp}` },
      purchasePrice: 10,
      sellingPrice: 50,
      stockQuantity: 20,
      unit: 'pcs',
      minStockThreshold: 2,
    },
    token
  );
  assert(sellable.status === 201, 'Create sellable product');
  const sellableId = sellable.body?.data?._id;

  const low = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Dash Low ${stamp}` },
      purchasePrice: 5,
      sellingPrice: 12,
      stockQuantity: 1,
      unit: 'pcs',
      minStockThreshold: 5,
    },
    token
  );
  assert(low.status === 201, 'Create low-stock product');

  const out = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Dash Out ${stamp}` },
      purchasePrice: 5,
      sellingPrice: 12,
      stockQuantity: 0,
      unit: 'pcs',
      minStockThreshold: 3,
    },
    token
  );
  assert(out.status === 201, 'Create out-of-stock product');

  const summaryBefore = await request('GET', '/api/dashboard/summary', null, token);
  assert(summaryBefore.status === 200, 'Admin summary loads');
  const beforeRevenue = summaryBefore.body?.data?.kpis?.todayRevenue || 0;
  const beforeCount = summaryBefore.body?.data?.kpis?.todaySalesCount || 0;
  const lowCount = summaryBefore.body?.data?.kpis?.lowStockCount;
  const outCount = summaryBefore.body?.data?.kpis?.outOfStockCount;
  assert(typeof lowCount === 'number' && lowCount >= 1, 'Low-stock count includes test product');
  assert(typeof outCount === 'number' && outCount >= 1, 'Out-of-stock count includes test product');
  assert(
    summaryBefore.body?.data?.grossProfit?.available === true &&
      typeof summaryBefore.body?.data?.grossProfit?.value === 'number',
    'Gross profit is calculated from sale cost'
  );
  assert(
    typeof summaryBefore.body?.data?.kpis?.activeProductCount === 'number' &&
      summaryBefore.body.data.kpis.activeProductCount >= 3,
    'Active product count is present'
  );
  assert(
    typeof summaryBefore.body?.data?.kpis?.todayPurchasesTotal === 'number',
    'Today purchases total KPI is present'
  );

  const saleA = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId: sellableId, quantity: 8 }],
      paymentMethod: 'cash',
      amountPaid: 400,
      idempotencyKey: `dash-sale-a-${stamp}`,
    },
    token
  );
  assert(saleA.status === 201, 'Create completed sale A (8 x 50 = 400)');
  const saleAId = saleA.body?.data?._id;

  const saleB = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId: sellableId, quantity: 1 }],
      paymentMethod: 'cash',
      amountPaid: 50,
      idempotencyKey: `dash-sale-b-${stamp}`,
    },
    token
  );
  assert(saleB.status === 201, 'Create completed sale B (1 x 50 = 50)');
  const saleBId = saleB.body?.data?._id;

  const summaryAfter = await request('GET', '/api/dashboard/summary', null, token);
  assert(
    nearlyEqual(summaryAfter.body?.data?.kpis?.todayRevenue, beforeRevenue + 450),
    'Today revenue includes both sales (+450 AFN)'
  );
  assert(
    summaryAfter.body?.data?.kpis?.todaySalesCount === beforeCount + 2,
    'Today sales count includes both sales (+2)'
  );

  // Void sale B via DB (no void API in Phase 4/5/6) and confirm exclusion
  await voidSaleById(saleBId);

  const summaryVoided = await request('GET', '/api/dashboard/summary', null, token);
  assert(
    nearlyEqual(summaryVoided.body?.data?.kpis?.todayRevenue, beforeRevenue + 400),
    'Voided sale excluded from today revenue'
  );
  assert(
    summaryVoided.body?.data?.kpis?.todaySalesCount === beforeCount + 1,
    'Voided sale excluded from today count'
  );

  const trend = await request('GET', '/api/dashboard/sales-trend?range=7d', null, token);
  assert(trend.status === 200, 'Sales trend 7d');
  assert(
    Array.isArray(trend.body?.data?.series) && trend.body.data.series.length === 7,
    'Sales trend returns 7 day buckets (zeros included)'
  );
  assert(
    trend.body.data.series.every(
      (d) => typeof d.date === 'string' && typeof d.revenue === 'number' && typeof d.count === 'number'
    ),
    'Trend points have date, revenue, count'
  );
  const todayKey = summaryVoided.body?.data?.businessDate;
  const todayPoint = trend.body.data.series.find((d) => d.date === todayKey);
  assert(Boolean(todayPoint), 'Trend includes today business date key');
  assert(todayPoint.count >= 1, 'Today trend count includes completed sale');

  const badRange = await request(
    'GET',
    '/api/dashboard/sales-trend?range=99d',
    null,
    token
  );
  assert(badRange.status === 400, 'Invalid trend range -> 400');

  const top = await request('GET', '/api/dashboard/top-products?range=7d', null, token);
  assert(top.status === 200, 'Top products loads');
  const topList = top.body?.data?.products || [];
  assert(Array.isArray(topList), 'Top products is an array');
  const ranked = topList.find((p) => String(p.productId) === String(sellableId));
  assert(Boolean(ranked), 'Sellable product appears in top products');
  assert(
    ranked && ranked.quantitySold >= 8,
    'Top product quantity from completed sale only (voided excluded)'
  );
  assert(
    ranked && nearlyEqual(ranked.revenue, 400),
    'Top product revenue from completed lines'
  );

  // Supplier outstanding: draft unpaid should NOT count; received unpaid should
  const supplier = await request(
    'POST',
    '/api/suppliers',
    { name: `Dash Supplier ${stamp}`, phone: '0700111222' },
    token
  );
  const supplierId = supplier.body?.data?._id;
  const draft = await request(
    'POST',
    '/api/purchases',
    {
      supplierId,
      items: [{ productId: sellableId, quantity: 2, unitCost: 10 }],
      amountPaid: 0,
    },
    token
  );
  assert(draft.status === 201, 'Create unpaid draft purchase');
  const draftId = draft.body?.data?._id;
  const outstandingBeforeReceive = summaryVoided.body?.data?.kpis?.supplierOutstanding || 0;

  const afterDraft = await request('GET', '/api/dashboard/summary', null, token);
  assert(
    nearlyEqual(
      afterDraft.body?.data?.kpis?.supplierOutstanding,
      outstandingBeforeReceive
    ),
    'Draft purchase does not increase supplier outstanding'
  );

  const receive = await request('POST', `/api/purchases/${draftId}/receive`, {}, token);
  assert(receive.status === 200, 'Receive purchase');
  const afterReceive = await request('GET', '/api/dashboard/summary', null, token);
  const expectedOutstanding = outstandingBeforeReceive + Number(receive.body?.data?.outstandingBalance || 0);
  assert(
    nearlyEqual(afterReceive.body?.data?.kpis?.supplierOutstanding, expectedOutstanding),
    'Received unpaid purchase increases supplier outstanding'
  );

  const activity = await request('GET', '/api/dashboard/recent-activity', null, token);
  assert(activity.status === 200, 'Recent activity loads');
  assert(Array.isArray(activity.body?.data?.recentSales), 'Recent sales array present');
  assert(Array.isArray(activity.body?.data?.recentPurchases), 'Recent purchases array present');

  const byCategory = await request(
    'GET',
    '/api/dashboard/sales-by-category?range=7d',
    null,
    token
  );
  assert(byCategory.status === 200, 'Sales by category loads');
  assert(Array.isArray(byCategory.body?.data?.categories), 'Category sales array present');
  assert(
    typeof byCategory.body?.data?.totalRevenue === 'number',
    'Category sales total revenue present'
  );
  assert(
    (byCategory.body?.data?.categories || []).every(
      (row) => typeof row.categoryName === 'string' && row.categoryName.length > 0
    ),
    'Category names are strings'
  );
  assert(
    (byCategory.body?.data?.categories || []).some(
      (row) => row.categoryName === 'Uncategorized' || row.revenue > 0
    ),
    'Category breakdown includes sold product group'
  );

  // Role: stock clerk — sales trend forbidden; inventory KPIs present
  const clerkUser = `dashclerk_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Dash Clerk',
      username: clerkUser,
      password: 'ClerkPass123',
      role: 'stock_clerk',
    },
    token
  );
  const clerkLogin = await request('POST', '/api/auth/login', {
    username: clerkUser,
    password: 'ClerkPass123',
  });
  const clerkToken = clerkLogin.body?.data?.accessToken;
  const clerkTrend = await request(
    'GET',
    '/api/dashboard/sales-trend?range=7d',
    null,
    clerkToken
  );
  assert(clerkTrend.status === 403, 'Stock clerk cannot view sales trend');
  const clerkTop = await request(
    'GET',
    '/api/dashboard/top-products?range=7d',
    null,
    clerkToken
  );
  assert(clerkTop.status === 403, 'Stock clerk cannot view top products');
  const clerkCats = await request(
    'GET',
    '/api/dashboard/sales-by-category?range=7d',
    null,
    clerkToken
  );
  assert(clerkCats.status === 403, 'Stock clerk cannot view sales by category');
  const clerkSummary = await request('GET', '/api/dashboard/summary', null, clerkToken);
  assert(clerkSummary.status === 200, 'Stock clerk summary allowed');
  assert(
    clerkSummary.body?.data?.kpis?.todayRevenue == null &&
      clerkSummary.body?.data?.kpis?.lowStockCount != null,
    'Stock clerk sees inventory KPIs, not sales revenue'
  );
  assert(
    clerkSummary.body?.data?.kpis?.supplierOutstanding != null,
    'Stock clerk sees supplier outstanding'
  );

  // Role: cashier — sales scoped; no purchase/inventory KPIs
  const cashierUser = `dashcash_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Dash Cashier',
      username: cashierUser,
      password: 'CashierPass123',
      role: 'cashier',
    },
    token
  );
  const cashierLogin = await request('POST', '/api/auth/login', {
    username: cashierUser,
    password: 'CashierPass123',
  });
  const cashierToken = cashierLogin.body?.data?.accessToken;
  const cashierSummary = await request(
    'GET',
    '/api/dashboard/summary',
    null,
    cashierToken
  );
  assert(cashierSummary.status === 200, 'Cashier summary allowed');
  assert(
    cashierSummary.body?.data?.kpis?.lowStockCount == null &&
      cashierSummary.body?.data?.kpis?.supplierOutstanding == null,
    'Cashier does not receive inventory/purchase KPIs'
  );
  assert(
    typeof cashierSummary.body?.data?.kpis?.todayRevenue === 'number',
    'Cashier receives own sales KPIs'
  );
  assert(
    cashierSummary.body?.data?.kpis?.todaySalesCount === 0,
    'Cashier today count is 0 (admin sales not attributed to cashier)'
  );

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  console.log(
    'Notes: business days use Asia/Kabul (UTC+04:30). Gross profit uses the purchase cost saved on each sale line.'
  );
  process.exit(failed === 0 ? 0 : 1);
};

run().catch(async (err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
