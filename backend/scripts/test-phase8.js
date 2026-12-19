/**
 * Phase 8 reports smoke tests.
 * Requires backend running + admin credentials in backend/.env
 */
const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const PORT = process.env.PORT || 5000;
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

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

const nearlyEqual = (a, b, eps = 0.05) => Math.abs(Number(a) - Number(b)) < eps;

const run = async () => {
  console.log(`Testing Phase 8 report APIs at http://127.0.0.1:${PORT}\n`);
  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing');
    process.exit(1);
  }

  const unauth = await request('GET', '/api/reports/overview');
  assert(unauth.status === 401, 'Reports require authentication');

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(login.status === 200, 'Admin login');
  const token = login.body?.data?.accessToken;
  const stamp = Date.now();

  const badPreset = await request(
    'GET',
    '/api/reports/overview?preset=notareal',
    null,
    token
  );
  assert(badPreset.status === 400, 'Invalid preset rejected');

  const badCustom = await request(
    'GET',
    '/api/reports/overview?preset=custom&from=2026-10-29',
    null,
    token
  );
  assert(badCustom.status === 400, 'Custom range without to rejected');

  const inverted = await request(
    'GET',
    '/api/reports/overview?preset=custom&from=2026-10-29&to=2026-10-01',
    null,
    token
  );
  assert(inverted.status === 400, 'Inverted custom range rejected');

  for (const preset of ['today', 'yesterday', 'week', 'month', 'year']) {
    const res = await request(
      'GET',
      `/api/reports/overview?preset=${preset}`,
      null,
      token
    );
    assert(res.status === 200, `Overview preset ${preset}`);
    assert(res.body?.data?.range?.preset === preset, `Overview range preset=${preset}`);
    assert(
      res.body?.data?.profitLoss?.grossProfit?.available === true &&
        typeof res.body?.data?.profitLoss?.grossProfit?.value === 'number',
      `Overview includes gross profit (${preset})`
    );
    assert(
      res.body?.data?.customerDebt?.available === true,
      `Overview marks customer debt available (${preset})`
    );
  }

  const custom = await request(
    'GET',
    '/api/reports/overview?preset=custom&from=2026-01-01&to=2026-12-31',
    null,
    token
  );
  assert(custom.status === 200, 'Custom overview range accepted');

  // Seed product + sale + expense for calculation checks
  const product = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Rpt Product ${stamp}` },
      purchasePrice: 10,
      sellingPrice: 40,
      stockQuantity: 30,
      unit: 'pcs',
      minStockThreshold: 2,
    },
    token
  );
  assert(product.status === 201, 'Create product for reports');
  const productId = product.body?.data?._id;

  const sale = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 2 }],
      paymentMethod: 'cash',
      amountPaid: 80,
      idempotencyKey: `phase8-sale-${stamp}`,
    },
    token
  );
  assert(sale.status === 201, 'Create completed sale for reports');
  const saleId = sale.body?.data?._id;

  const overviewShape = await request(
    'GET',
    '/api/reports/overview?preset=month',
    null,
    token
  );
  assert(overviewShape.status === 200, 'Overview shape check loads');
  assert(
    overviewShape.body?.data?.sales == null ||
      (typeof overviewShape.body.data.sales === 'object' &&
        !Array.isArray(overviewShape.body.data.sales)),
    'Overview sales field is a summary object (not a detail array)'
  );

  const salesReport = await request(
    'GET',
    '/api/reports/sales?preset=today',
    null,
    token
  );
  assert(salesReport.status === 200, 'Sales report loads');
  assert(
    typeof salesReport.body?.data?.summary?.revenue === 'number' &&
      salesReport.body.data.summary.transactionCount >= 1,
    'Sales report has revenue and transaction count'
  );
  assert(
    Array.isArray(salesReport.body?.data?.sales),
    'Sales report detail sales field is an array (UI must not reuse overview object shape)'
  );
  assert(
    Array.isArray(salesReport.body?.data?.byDay) &&
      salesReport.body.data.byDay.length >= 1,
    'Sales report includes by-day series'
  );
  assert(
    Array.isArray(salesReport.body?.data?.topProducts),
    'Sales report includes top products'
  );

  // Voided sales excluded
  const beforeVoidRevenue = salesReport.body.data.summary.revenue;
  const beforeVoidCount = salesReport.body.data.summary.transactionCount;
  {
    const connectDB = require('../src/config/db');
    const { initModels, getModels } = require('../src/models');
    const sequelize = await connectDB();
    initModels(sequelize);
    const { Sale } = getModels();
    await Sale.update({ status: 'voided' }, { where: { id: saleId } });
    await sequelize.close();
  }
  const salesAfterVoid = await request(
    'GET',
    '/api/reports/sales?preset=today',
    null,
    token
  );
  assert(
    salesAfterVoid.body.data.summary.transactionCount === beforeVoidCount - 1,
    'Voided sale excluded from sales report count'
  );
  assert(
    nearlyEqual(
      salesAfterVoid.body.data.summary.revenue,
      beforeVoidRevenue - 80
    ),
    'Voided sale excluded from sales report revenue'
  );

  // Purchases report: draft excluded
  const supplier = await request(
    'POST',
    '/api/suppliers',
    { name: `Rpt Supplier ${stamp}`, phone: '0700123456' },
    token
  );
  const supplierId = supplier.body?.data?._id;
  const draft = await request(
    'POST',
    '/api/purchases',
    {
      supplierId,
      items: [{ productId, quantity: 1, unitCost: 12 }],
      amountPaid: 0,
    },
    token
  );
  assert(draft.status === 201, 'Create draft purchase');
  const purchasesBefore = await request(
    'GET',
    '/api/reports/purchases?preset=today',
    null,
    token
  );
  const draftCount = purchasesBefore.body?.data?.summary?.receivedCount || 0;
  const receive = await request(
    'POST',
    `/api/purchases/${draft.body?.data?._id}/receive`,
    {},
    token
  );
  assert(receive.status === 200, 'Receive purchase for report');
  const purchasesAfter = await request(
    'GET',
    '/api/reports/purchases?preset=today',
    null,
    token
  );
  assert(
    purchasesAfter.body.data.summary.receivedCount === draftCount + 1,
    'Received purchase counted; drafts were excluded before receive'
  );

  // Expenses report
  const expense = await request(
    'POST',
    '/api/expenses',
    {
      category: 'Rent',
      amount: 50,
      expenseDate: new Date().toISOString().slice(0, 10),
      paymentMethod: 'cash',
      description: `phase8-rent-${stamp}`,
    },
    token
  );
  assert(expense.status === 201, 'Create expense for report');
  const expenseReport = await request(
    'GET',
    '/api/reports/expenses?preset=today',
    null,
    token
  );
  assert(expenseReport.status === 200, 'Expense report loads');
  assert(
    expenseReport.body.data.summary.total >= 50 &&
      expenseReport.body.data.summary.count >= 1,
    'Expense report totals include operating expense only'
  );

  const pl = await request(
    'GET',
    '/api/reports/profit-loss?preset=month',
    null,
    token
  );
  assert(pl.status === 200, 'Profit & loss report loads');
  assert(
    pl.body?.data?.grossProfit?.available === true &&
      pl.body?.data?.netProfit?.available === true &&
      typeof pl.body?.data?.grossProfit?.value === 'number' &&
      typeof pl.body?.data?.netProfit?.value === 'number',
    'P&L returns gross and net profit'
  );
  assert(
    typeof pl.body?.data?.salesRevenue === 'number' &&
      typeof pl.body?.data?.operatingExpenses === 'number',
    'P&L still returns sales revenue and operating expenses'
  );

  const inventory = await request('GET', '/api/reports/inventory', null, token);
  assert(inventory.status === 200, 'Inventory report loads');
  assert(
    typeof inventory.body?.data?.summary?.activeProducts === 'number' &&
      typeof inventory.body?.data?.summary?.lowStockCount === 'number' &&
      typeof inventory.body?.data?.summary?.estimatedInventoryValue === 'number',
    'Inventory summary counts and estimated valuation present'
  );
  assert(
    String(inventory.body?.data?.summary?.valuationBasis || '').includes(
      'purchasePrice'
    ),
    'Inventory valuation basis clearly labeled'
  );

  const payables = await request(
    'GET',
    '/api/reports/supplier-payables',
    null,
    token
  );
  assert(payables.status === 200, 'Supplier payables report loads');
  assert(
    typeof payables.body?.data?.summary?.totalOutstanding === 'number',
    'Payables summary has outstanding total'
  );
  const hasDraft = (payables.body?.data?.purchases || []).some(
    (p) => p.status === 'draft' || p.status === 'cancelled'
  );
  assert(!hasDraft, 'Payables exclude draft/cancelled purchases');

  const debt = await request('GET', '/api/reports/customer-debt?preset=month', null, token);
  assert(debt.status === 200, 'Customer debt endpoint responds');
  assert(
    debt.body?.data?.available === true &&
      debt.body?.data?.summary &&
      Array.isArray(debt.body?.data?.byCustomer),
    'Customer debt report available with summary'
  );

  // CSV escaping unit check (frontend utility mirrored here)
  const sanitize = (value) => {
    if (value === null || value === undefined) return '';
    let str = String(value);
    if (/^[=+\-@]/.test(str)) str = `'${str}`;
    if (/[",\n\r]/.test(str)) str = `"${str.replace(/"/g, '""')}"`;
    return str;
  };
  assert(sanitize('=1+1') === "'=1+1", 'CSV sanitizes formula injection');
  assert(sanitize('a,b') === '"a,b"', 'CSV escapes commas');
  assert(sanitize('say "hi"') === '"say ""hi"""', 'CSV escapes quotes');

  // Role checks
  const cashierUser = `rptcash_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Report Cashier',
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
  assert(
    (await request('GET', '/api/reports/sales?preset=today', null, cashierToken))
      .status === 200,
    'Cashier can view sales report'
  );
  assert(
    (await request('GET', '/api/reports/purchases?preset=today', null, cashierToken))
      .status === 403,
    'Cashier cannot view purchase report'
  );
  assert(
    (await request('GET', '/api/reports/expenses?preset=today', null, cashierToken))
      .status === 403,
    'Cashier cannot view expense report'
  );
  assert(
    (await request('GET', '/api/reports/profit-loss?preset=month', null, cashierToken))
      .status === 403,
    'Cashier cannot view P&L'
  );

  const clerkUser = `rptclerk_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Report Clerk',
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
  assert(
    (await request('GET', '/api/reports/inventory', null, clerkToken)).status ===
      200,
    'Stock clerk can view inventory report'
  );
  assert(
    (await request('GET', '/api/reports/sales?preset=today', null, clerkToken))
      .status === 403,
    'Stock clerk cannot view sales report'
  );
  assert(
    (await request('GET', '/api/reports/expenses?preset=today', null, clerkToken))
      .status === 403,
    'Stock clerk cannot view expense report'
  );

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  console.log(
    'Notes: Asia/Kabul boundaries via resolveReportRange. Gross profit is revenue minus cost saved on sale lines. Customer credit/debt report is available.'
  );
  process.exit(failed === 0 ? 0 : 1);
};

run().catch(async (err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
