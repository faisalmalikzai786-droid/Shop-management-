/**
 * Customer credit / pay-later smoke tests.
 * Requires backend running + admin credentials in backend/.env
 *
 * Usage: node scripts/test-credit.js
 */
const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const PORT = process.env.PORT || 5000;
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

let passed = 0;
let failed = 0;

const request = (method, pathName, body, token, extraHeaders = {}) =>
  new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {
      'Content-Type': 'application/json',
      ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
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

const run = async () => {
  console.log(`Testing Customer Credit APIs at http://127.0.0.1:${PORT}\n`);

  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing in backend/.env');
    process.exit(1);
  }

  const health = await request('GET', '/api/health');
  assert(health.status === 200, 'Health still works');

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(login.status === 200, 'Admin login');
  const token = login.body?.data?.accessToken;

  const stamp = Date.now();
  const phone = `070${String(stamp).slice(-7)}`;

  // 1. Create customer
  const customerRes = await request(
    'POST',
    '/api/customers',
    {
      fullName: `Ahmad Credit ${stamp}`,
      phone,
      address: 'Kabul',
      notes: 'Credit test customer',
    },
    token
  );
  assert(customerRes.status === 201 && customerRes.body?.data?._id, 'Create a customer');
  const customerId = customerRes.body?.data?._id;

  const dup = await request(
    'POST',
    '/api/customers',
    { fullName: 'Duplicate Phone', phone },
    token
  );
  assert(dup.status === 409, 'Reject duplicate customer phone');

  // Product for credit + cash sales
  const product = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Alkozai Credit ${stamp}` },
      barcode: `CR${stamp}`,
      purchasePrice: 50,
      sellingPrice: 100,
      stockQuantity: 20,
      unit: 'pcs',
      minStockThreshold: 1,
    },
    token
  );
  assert(product.status === 201, 'Create stocked product for credit sale');
  const productId = product.body?.data?._id;

  // Anonymous credit rejected
  const anon = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 1 }],
      paymentMethod: 'credit',
      amountPaid: 0,
      idempotencyKey: `anon-credit-${stamp}`,
    },
    token
  );
  assert(anon.status === 400, 'Reject anonymous credit sale');

  // 2. Complete credit sale: 4 × 100 = 400, initial 100, outstanding 300
  const creditKey = `credit-sale-${stamp}`;
  const creditSale = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 4 }],
      paymentMethod: 'credit',
      amountPaid: 100,
      customerId,
      dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      idempotencyKey: creditKey,
    },
    token
  );
  assert(
    creditSale.status === 201 &&
      creditSale.body?.data?.total === 400 &&
      creditSale.body?.data?.amountPaid === 100 &&
      creditSale.body?.data?.outstandingBalance === 300 &&
      creditSale.body?.data?.paymentMethod === 'credit',
    'Complete a credit sale'
  );
  const saleId = creditSale.body?.data?._id;

  // 3. Verify stock deduction 20 -> 16
  const stockAfter = await request('GET', `/api/products/${productId}`, null, token);
  assert(
    stockAfter.status === 200 && stockAfter.body?.data?.stockQuantity === 16,
    'Verify stock deduction after credit sale'
  );

  // 4 & 5. Initial payment + outstanding on customer
  const customerAfter = await request('GET', `/api/customers/${customerId}`, null, token);
  assert(
    customerAfter.status === 200 &&
      customerAfter.body?.data?.totalCreditPurchases === 400 &&
      customerAfter.body?.data?.totalAmountPaid === 100 &&
      customerAfter.body?.data?.outstandingBalance === 300,
    'Verify initial payment and outstanding balance on customer'
  );

  // Idempotent credit sale retry
  const creditRetry = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 4 }],
      paymentMethod: 'credit',
      amountPaid: 100,
      customerId,
      idempotencyKey: creditKey,
    },
    token
  );
  assert(
    creditRetry.status === 200 && creditRetry.body?.data?._id === saleId,
    'Credit sale idempotent retry returns same sale'
  );
  const stockRetry = await request('GET', `/api/products/${productId}`, null, token);
  assert(
    stockRetry.body?.data?.stockQuantity === 16,
    'Credit retry did not deduct stock again'
  );

  // 6. Partial repayment 200 -> remaining 100
  const payKey = `repay-partial-${stamp}`;
  const partial = await request(
    'POST',
    `/api/sales/${saleId}/payments`,
    {
      amount: 200,
      method: 'cash',
      note: 'Partial repayment',
      idempotencyKey: payKey,
    },
    token
  );
  assert(
    partial.status === 201 &&
      partial.body?.data?.amountPaid === 300 &&
      partial.body?.data?.outstandingBalance === 100,
    'Record a partial repayment'
  );

  // 11. Duplicate repayment submission
  const dupPay = await request(
    'POST',
    `/api/sales/${saleId}/payments`,
    {
      amount: 200,
      method: 'cash',
      idempotencyKey: payKey,
    },
    token
  );
  assert(
    dupPay.status === 200 &&
      dupPay.body?.data?.outstandingBalance === 100 &&
      (dupPay.body?.data?.payments || []).filter((p) => p.idempotencyKey === payKey)
        .length === 1,
    'Verify duplicate repayment submissions are prevented'
  );

  // 9. Reject payment greater than balance
  const tooMuch = await request(
    'POST',
    `/api/sales/${saleId}/payments`,
    {
      amount: 150,
      method: 'cash',
      idempotencyKey: `repay-over-${stamp}`,
    },
    token
  );
  assert(tooMuch.status === 400, 'Reject payments greater than the balance');

  // 10. Reject invalid payment amounts
  const zeroPay = await request(
    'POST',
    `/api/sales/${saleId}/payments`,
    { amount: 0, method: 'cash', idempotencyKey: `repay-zero-${stamp}` },
    token
  );
  assert(zeroPay.status === 400, 'Reject zero payment amount');

  const negPay = await request(
    'POST',
    `/api/sales/${saleId}/payments`,
    { amount: -10, method: 'cash', idempotencyKey: `repay-neg-${stamp}` },
    token
  );
  assert(negPay.status === 400, 'Reject negative payment amount');

  // 7. Full repayment of remaining 100
  const full = await request(
    'POST',
    `/api/sales/${saleId}/payments`,
    {
      amount: 100,
      method: 'cash',
      note: 'Final payment',
      idempotencyKey: `repay-full-${stamp}`,
    },
    token
  );
  assert(
    full.status === 201 &&
      full.body?.data?.outstandingBalance === 0 &&
      full.body?.data?.creditStatus === 'paid',
    'Record a full repayment'
  );

  // 8. Customer balance zero
  const customerPaid = await request('GET', `/api/customers/${customerId}`, null, token);
  assert(
    customerPaid.status === 200 &&
      customerPaid.body?.data?.outstandingBalance === 0 &&
      customerPaid.body?.data?.totalAmountPaid === 400,
    'Verify customer balance becomes zero'
  );

  // 12. Customer credit report
  const report = await request(
    'GET',
    '/api/reports/customer-debt?preset=month',
    null,
    token
  );
  assert(
    report.status === 200 &&
      report.body?.data?.available === true &&
      Array.isArray(report.body?.data?.byCustomer),
    'Verify customer credit reports'
  );

  const summary = await request('GET', '/api/customers/credit-summary', null, token);
  assert(summary.status === 200 && summary.body?.data, 'Credit summary endpoint');

  const ledger = await request('GET', '/api/customers/credit-ledger', null, token);
  assert(
    ledger.status === 200 &&
      (ledger.body?.data || []).some((r) => r._id === customerId),
    'Credit ledger includes customer'
  );

  // 13. Permissions — stock clerk denied finance
  const clerkUser = `clerk_cr_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Credit Clerk',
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
  const clerkCustomers = await request('GET', '/api/customers', null, clerkToken);
  assert(clerkCustomers.status === 403, 'Stock clerk denied customer list');
  const clerkDebt = await request(
    'GET',
    '/api/reports/customer-debt?preset=month',
    null,
    clerkToken
  );
  assert(clerkDebt.status === 403, 'Stock clerk denied customer debt report');

  // 14. Existing cash sales still work
  const cashSale = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 1 }],
      paymentMethod: 'cash',
      amountPaid: 100,
      idempotencyKey: `cash-after-credit-${stamp}`,
    },
    token
  );
  assert(
    cashSale.status === 201 &&
      cashSale.body?.data?.paymentMethod === 'cash' &&
      cashSale.body?.data?.outstandingBalance === 0,
    'Verify existing cash sales still work'
  );
  const stockCash = await request('GET', `/api/products/${productId}`, null, token);
  assert(
    stockCash.body?.data?.stockQuantity === 15,
    'Cash sale deducted stock after credit flow (16 -> 15)'
  );

  // Dashboard KPI
  const dash = await request('GET', '/api/dashboard/summary', null, token);
  assert(
    dash.status === 200 &&
      typeof dash.body?.data?.kpis?.customerOutstanding === 'number',
    'Dashboard exposes customerOutstanding KPI'
  );

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
