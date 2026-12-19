/**
 * Phase 4 POS / sales smoke tests.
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
  console.log(`Testing Phase 4 APIs at http://127.0.0.1:${PORT}\n`);

  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing in backend/.env');
    process.exit(1);
  }

  const health = await request('GET', '/api/health');
  assert(health.status === 200, 'Health still works');

  const noAuth = await request('POST', '/api/sales', { items: [] });
  assert(noAuth.status === 401, 'POST /api/sales without auth -> 401');

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(login.status === 200, 'Admin login');
  const token = login.body?.data?.accessToken;

  const stamp = Date.now();
  const barcode = `POS${stamp}`;
  const product = await request(
    'POST',
    '/api/products',
    {
      name: { en: `POS Test ${stamp}` },
      barcode,
      purchasePrice: 40,
      sellingPrice: 100,
      stockQuantity: 10,
      unit: 'pcs',
      minStockThreshold: 1,
    },
    token
  );
  assert(product.status === 201, 'Create stocked product for POS');
  const productId = product.body?.data?._id;

  const search = await request(
    'GET',
    `/api/pos/products?search=${encodeURIComponent(`POS Test ${stamp}`)}`,
    null,
    token
  );
  assert(
    search.status === 200 &&
      (search.body?.data || []).some((p) => p._id === productId),
    'POS product search by name'
  );

  const byBarcode = await request(
    'GET',
    `/api/pos/products?barcode=${encodeURIComponent(barcode)}`,
    null,
    token
  );
  assert(
    byBarcode.status === 200 && byBarcode.body?.data?.[0]?._id === productId,
    'POS product lookup by barcode'
  );

  const unknown = await request(
    'GET',
    `/api/pos/products?barcode=UNKNOWN-${stamp}`,
    null,
    token
  );
  assert(
    unknown.status === 200 && (unknown.body?.data || []).length === 0,
    'Unknown barcode returns empty list'
  );

  const shortCash = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 2 }],
      paymentMethod: 'cash',
      amountPaid: 50,
      discountType: 'none',
      discountValue: 0,
      idempotencyKey: `short-cash-${stamp}`,
    },
    token
  );
  assert(shortCash.status === 400, 'Reject insufficient cash');

  const overStock = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 999 }],
      paymentMethod: 'cash',
      amountPaid: 99900,
      idempotencyKey: `over-stock-${stamp}`,
    },
    token
  );
  assert(overStock.status === 409, 'Reject insufficient stock');

  const idemKey = `sale-ok-${stamp}`;
  const sale = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 2 }],
      paymentMethod: 'cash',
      amountPaid: 250,
      discountType: 'fixed',
      discountValue: 20,
      idempotencyKey: idemKey,
    },
    token
  );
  assert(
    sale.status === 201 &&
      sale.body?.data?.total === 180 &&
      sale.body?.data?.changeDue === 70,
    'Complete sale with discount and change'
  );
  const saleId = sale.body?.data?._id;

  const stockAfter = await request('GET', `/api/products/${productId}`, null, token);
  assert(
    stockAfter.status === 200 && stockAfter.body?.data?.stockQuantity === 8,
    'Stock decreased by sold quantity (10 -> 8)'
  );

  const retry = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 2 }],
      paymentMethod: 'cash',
      amountPaid: 250,
      discountType: 'fixed',
      discountValue: 20,
      idempotencyKey: idemKey,
    },
    token
  );
  assert(
    retry.status === 200 &&
      retry.body?.data?._id === saleId &&
      retry.body?.data?.saleNumber === sale.body?.data?.saleNumber,
    'Idempotent retry returns same sale (no duplicate)'
  );

  const stockAfterRetry = await request(
    'GET',
    `/api/products/${productId}`,
    null,
    token
  );
  assert(
    stockAfterRetry.body?.data?.stockQuantity === 8,
    'Retry did not deduct stock again'
  );

  const history = await request('GET', '/api/sales?search=' + sale.body.data.saleNumber, null, token);
  assert(
    history.status === 200 &&
      (history.body?.data || []).some((s) => s._id === saleId),
    'Sales history includes the sale'
  );

  const detail = await request('GET', `/api/sales/${saleId}`, null, token);
  assert(detail.status === 200 && detail.body?.data?.items?.length === 1, 'Sale detail');

  const receipt = await request('GET', `/api/sales/${saleId}/receipt`, null, token);
  assert(
    receipt.status === 200 && receipt.body?.data?.sale?.saleNumber,
    'Receipt payload'
  );

  // Cashier cannot access other cashiers' sales: create cashier and verify 403 on admin sale
  const cashierUser = `poscash_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'POS Cashier',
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
  const forbidden = await request('GET', `/api/sales/${saleId}`, null, cashierToken);
  assert(forbidden.status === 403, 'Cashier cannot view another cashier/admin sale');

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  console.log(
    'Note: MongoDB is standalone (no replica set). Checkout uses atomic per-product stock updates with rollback, not multi-document transactions.'
  );
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
