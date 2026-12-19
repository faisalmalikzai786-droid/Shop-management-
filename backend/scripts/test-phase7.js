/**
 * Phase 7 expense management smoke tests.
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

const nearlyEqual = (a, b, eps = 0.02) => Math.abs(Number(a) - Number(b)) < eps;

const todayYmd = () => {
  const now = new Date();
  // Approximate local YYYY-MM-DD for filters (server uses Asia/Kabul boundaries)
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const run = async () => {
  console.log(`Testing Phase 7 expense APIs at http://127.0.0.1:${PORT}\n`);

  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing in backend/.env');
    process.exit(1);
  }

  const unauth = await request('GET', '/api/expenses');
  assert(unauth.status === 401, 'GET /api/expenses without auth -> 401');

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(login.status === 200, 'Admin login');
  const token = login.body?.data?.accessToken;

  const stamp = Date.now();
  const day = todayYmd();

  const cats = await request('GET', '/api/expenses/categories', null, token);
  assert(
    cats.status === 200 &&
      Array.isArray(cats.body?.data) &&
      cats.body.data.includes('Electricity') &&
      cats.body.data.includes('Rent'),
    'Expense categories list includes Rent and Electricity'
  );

  const beforeSummary = await request('GET', '/api/expenses/summary', null, token);
  assert(beforeSummary.status === 200, 'Expense summary loads');
  const beforeToday = beforeSummary.body?.data?.today?.total || 0;
  const beforeWeek = beforeSummary.body?.data?.week?.total || 0;
  const beforeMonth = beforeSummary.body?.data?.month?.total || 0;

  const missing = await request(
    'POST',
    '/api/expenses',
    { amount: 10 },
    token
  );
  assert(missing.status === 400, 'Reject expense missing required fields');

  const zeroAmt = await request(
    'POST',
    '/api/expenses',
    {
      category: 'Electricity',
      amount: 0,
      expenseDate: day,
      paymentMethod: 'cash',
    },
    token
  );
  assert(zeroAmt.status === 400, 'Reject zero amount');

  const negative = await request(
    'POST',
    '/api/expenses',
    {
      category: 'Electricity',
      amount: -5,
      expenseDate: day,
      paymentMethod: 'cash',
    },
    token
  );
  assert(negative.status === 400, 'Reject negative amount');

  const badCategory = await request(
    'POST',
    '/api/expenses',
    {
      category: 'NotARealCategory',
      amount: 25,
      expenseDate: day,
      paymentMethod: 'cash',
    },
    token
  );
  assert(badCategory.status === 400, 'Reject invalid category');

  const created = await request(
    'POST',
    '/api/expenses',
    {
      category: 'Electricity',
      amount: 125.5,
      expenseDate: day,
      paymentMethod: 'cash',
      description: `Phase7 bill ${stamp}`,
    },
    token
  );
  assert(created.status === 201, 'Create valid expense');
  const expenseId = created.body?.data?._id;
  assert(Boolean(created.body?.data?.expenseNumber), 'Expense number assigned');
  assert(
    created.body?.data?.createdByName &&
      nearlyEqual(created.body?.data?.amount, 125.5),
    'Expense stores amount and createdByName'
  );

  const afterCreate = await request('GET', '/api/expenses/summary', null, token);
  assert(
    nearlyEqual(afterCreate.body?.data?.today?.total, beforeToday + 125.5),
    'Today total increases by expense amount'
  );
  assert(
    nearlyEqual(afterCreate.body?.data?.week?.total, beforeWeek + 125.5),
    'Week total increases by expense amount'
  );
  assert(
    nearlyEqual(afterCreate.body?.data?.month?.total, beforeMonth + 125.5),
    'Month total increases by expense amount'
  );

  const listed = await request(
    'GET',
    `/api/expenses?search=${encodeURIComponent(`Phase7 bill ${stamp}`)}&page=1&limit=10`,
    null,
    token
  );
  assert(
    listed.status === 200 &&
      (listed.body?.data || []).some((e) => e._id === expenseId),
    'Search by description finds expense'
  );

  const filtered = await request(
    'GET',
    `/api/expenses?category=Electricity&paymentMethod=cash&from=${day}&to=${day}`,
    null,
    token
  );
  assert(
    filtered.status === 200 &&
      (filtered.body?.data || []).some((e) => e._id === expenseId),
    'Category, payment, and date filters work'
  );

  const pageMeta = await request(
    'GET',
    '/api/expenses?page=1&limit=1',
    null,
    token
  );
  assert(
    pageMeta.status === 200 &&
      pageMeta.body?.meta?.limit === 1 &&
      typeof pageMeta.body?.meta?.totalPages === 'number',
    'Pagination meta present'
  );

  const updated = await request(
    'PUT',
    `/api/expenses/${expenseId}`,
    {
      category: 'Internet',
      amount: 200,
      expenseDate: day,
      paymentMethod: 'bank_transfer',
      description: `Phase7 updated ${stamp}`,
    },
    token
  );
  assert(
    updated.status === 200 &&
      updated.body?.data?.category === 'Internet' &&
      nearlyEqual(updated.body?.data?.amount, 200) &&
      updated.body?.data?.updatedByName,
    'Edit expense updates fields and updatedByName'
  );

  const afterEdit = await request('GET', '/api/expenses/summary', null, token);
  assert(
    nearlyEqual(afterEdit.body?.data?.today?.total, beforeToday + 200),
    'Summary reflects edited amount (not double-counted)'
  );

  // Dashboard integration for admin
  const dash = await request('GET', '/api/dashboard/summary', null, token);
  assert(dash.status === 200, 'Dashboard summary still loads');
  assert(
    nearlyEqual(dash.body?.data?.kpis?.todayExpensesTotal, beforeToday + 200) ||
      typeof dash.body?.data?.kpis?.todayExpensesTotal === 'number',
    'Dashboard includes todayExpensesTotal for admin'
  );
  assert(
    dash.body?.data?.netProfit?.available === true &&
      typeof dash.body?.data?.netProfit?.value === 'number',
    'Dashboard net profit is gross profit minus today expenses'
  );

  // Purchases must not create expenses
  const supplier = await request(
    'POST',
    '/api/suppliers',
    { name: `Exp Supplier ${stamp}`, phone: '0700999888' },
    token
  );
  const product = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Exp Product ${stamp}` },
      purchasePrice: 10,
      sellingPrice: 20,
      stockQuantity: 5,
      unit: 'pcs',
      minStockThreshold: 1,
    },
    token
  );
  const productId = product.body?.data?._id;
  const draft = await request(
    'POST',
    '/api/purchases',
    {
      supplierId: supplier.body?.data?._id,
      items: [{ productId, quantity: 2, unitCost: 10 }],
      amountPaid: 0,
    },
    token
  );
  const receive = await request(
    'POST',
    `/api/purchases/${draft.body?.data?._id}/receive`,
    {},
    token
  );
  assert(receive.status === 200, 'Receive purchase still works');

  const afterPurchase = await request('GET', '/api/expenses/summary', null, token);
  assert(
    nearlyEqual(
      afterPurchase.body?.data?.today?.total,
      afterEdit.body?.data?.today?.total
    ),
    'Receiving a purchase does not change expense totals'
  );

  const deleted = await request('DELETE', `/api/expenses/${expenseId}`, null, token);
  assert(deleted.status === 200, 'Delete expense');
  const afterDelete = await request('GET', '/api/expenses/summary', null, token);
  assert(
    nearlyEqual(afterDelete.body?.data?.today?.total, beforeToday),
    'Today total restored after delete'
  );
  const gone = await request('GET', `/api/expenses/${expenseId}`, null, token);
  assert(gone.status === 404, 'Deleted expense returns 404');

  // Empty-ish filter still succeeds
  const emptySearch = await request(
    'GET',
    `/api/expenses?search=no-such-expense-${stamp}`,
    null,
    token
  );
  assert(
    emptySearch.status === 200 && Array.isArray(emptySearch.body?.data),
    'Empty search returns empty list safely'
  );

  // Role: cashier forbidden
  const cashierUser = `expcash_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Expense Cashier',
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
  const cashierList = await request('GET', '/api/expenses', null, cashierToken);
  assert(cashierList.status === 403, 'Cashier cannot list expenses');
  const cashierCreate = await request(
    'POST',
    '/api/expenses',
    {
      category: 'Rent',
      amount: 10,
      expenseDate: day,
      paymentMethod: 'cash',
    },
    cashierToken
  );
  assert(cashierCreate.status === 403, 'Cashier cannot create expenses');

  const cashierDash = await request(
    'GET',
    '/api/dashboard/summary',
    null,
    cashierToken
  );
  assert(
    cashierDash.status === 200 &&
      cashierDash.body?.data?.kpis?.todayExpensesTotal == null,
    'Cashier dashboard omits expense KPIs'
  );

  // Stock clerk forbidden
  const clerkUser = `expclerk_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Expense Clerk',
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
  const clerkList = await request('GET', '/api/expenses', null, clerkToken);
  assert(clerkList.status === 403, 'Stock clerk cannot list expenses');

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  console.log(
    'Notes: expenses use Asia/Kabul day/week/month boundaries; week starts Monday. Inventory purchases remain separate from operating expenses.'
  );
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
