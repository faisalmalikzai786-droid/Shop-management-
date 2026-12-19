/**
 * Phase 5 suppliers / purchases / inventory smoke tests.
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

const run = async () => {
  console.log(`Testing Phase 5 APIs at http://127.0.0.1:${PORT}\n`);
  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing');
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
  const supplier = await request(
    'POST',
    '/api/suppliers',
    {
      name: `Supplier ${stamp}`,
      phone: '0700000000',
      contactPerson: 'Ahmad',
    },
    token
  );
  assert(supplier.status === 201, 'Create supplier');
  const supplierId = supplier.body?.data?._id;

  const dupSupplier = await request(
    'POST',
    '/api/suppliers',
    { name: `supplier ${stamp}` },
    token
  );
  assert(dupSupplier.status === 409, 'Duplicate supplier name -> 409');

  const product = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Inv Product ${stamp}` },
      purchasePrice: 20,
      sellingPrice: 35,
      stockQuantity: 5,
      unit: 'pcs',
      minStockThreshold: 2,
    },
    token
  );
  assert(product.status === 201, 'Create product for purchase');
  const productId = product.body?.data?._id;

  const draft = await request(
    'POST',
    '/api/purchases',
    {
      supplierId,
      items: [{ productId, quantity: 4, unitCost: 22 }],
      discountAmount: 0,
      amountPaid: 0,
      notes: 'Phase 5 test',
    },
    token
  );
  assert(draft.status === 201 && draft.body?.data?.status === 'draft', 'Create purchase draft');
  const purchaseId = draft.body?.data?._id;

  const stockAfterDraft = await request('GET', `/api/products/${productId}`, null, token);
  assert(
    stockAfterDraft.body?.data?.stockQuantity === 5,
    'Draft does not increase stock'
  );

  const receive = await request('POST', `/api/purchases/${purchaseId}/receive`, {}, token);
  assert(receive.status === 200 && receive.body?.data?.status === 'received', 'Receive purchase');

  const stockAfterReceive = await request('GET', `/api/products/${productId}`, null, token);
  assert(
    stockAfterReceive.body?.data?.stockQuantity === 9,
    'Receive increases stock (5 + 4 = 9)'
  );

  const receiveAgain = await request(
    'POST',
    `/api/purchases/${purchaseId}/receive`,
    {},
    token
  );
  assert(receiveAgain.status === 409, 'Cannot receive twice');

  const stockStill = await request('GET', `/api/products/${productId}`, null, token);
  assert(stockStill.body?.data?.stockQuantity === 9, 'Double receive did not change stock');

  const payment = await request(
    'POST',
    `/api/purchases/${purchaseId}/payments`,
    { amount: 50, note: 'Partial' },
    token
  );
  assert(
    payment.status === 200 && payment.body?.data?.paymentStatus === 'partial',
    'Record partial purchase payment'
  );

  const overpay = await request(
    'POST',
    `/api/purchases/${purchaseId}/payments`,
    { amount: 9999 },
    token
  );
  assert(overpay.status === 400, 'Reject payment exceeding outstanding');

  const draft2 = await request(
    'POST',
    '/api/purchases',
    {
      supplierId,
      items: [{ productId, quantity: 1, unitCost: 10 }],
    },
    token
  );
  const draft2Id = draft2.body?.data?._id;
  const cancel = await request('POST', `/api/purchases/${draft2Id}/cancel`, {}, token);
  assert(cancel.status === 200 && cancel.body?.data?.status === 'cancelled', 'Cancel draft');
  const stockAfterCancel = await request('GET', `/api/products/${productId}`, null, token);
  assert(
    stockAfterCancel.body?.data?.stockQuantity === 9,
    'Cancel draft leaves stock unchanged'
  );

  const editReceived = await request(
    'PUT',
    `/api/purchases/${purchaseId}`,
    { notes: 'nope' },
    token
  );
  assert(editReceived.status === 409, 'Cannot edit received purchase');

  const adjDownBad = await request(
    'POST',
    '/api/inventory/adjustments',
    {
      productId,
      direction: 'decrease',
      quantity: 999,
      reason: 'damaged',
      idempotencyKey: `adj-bad-${stamp}`,
    },
    token
  );
  assert(adjDownBad.status === 409, 'Reject adjustment that would go negative');

  const adj = await request(
    'POST',
    '/api/inventory/adjustments',
    {
      productId,
      direction: 'decrease',
      quantity: 1,
      reason: 'damaged',
      note: 'broken pack',
      idempotencyKey: `adj-ok-${stamp}`,
    },
    token
  );
  assert(adj.status === 201, 'Stock adjustment decrease');

  const stockAfterAdj = await request('GET', `/api/products/${productId}`, null, token);
  assert(stockAfterAdj.body?.data?.stockQuantity === 8, 'Adjustment decreased stock 9 -> 8');

  const movements = await request(
    'GET',
    `/api/inventory/movements?productId=${productId}`,
    null,
    token
  );
  assert(
    movements.status === 200 &&
      (movements.body?.data || []).some((m) => m.type === 'purchase_receipt') &&
      (movements.body?.data || []).some((m) => m.type === 'adjustment_decrease'),
    'Movements include purchase receipt and adjustment'
  );

  // POS sale still works and creates sale movement
  const sale = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId, quantity: 1 }],
      paymentMethod: 'cash',
      amountPaid: 35,
      idempotencyKey: `phase5-sale-${stamp}`,
    },
    token
  );
  assert(sale.status === 201, 'POS sale still completes');
  const afterSale = await request('GET', `/api/products/${productId}`, null, token);
  assert(afterSale.body?.data?.stockQuantity === 7, 'POS sale deducts stock 8 -> 7');

  const saleMoves = await request(
    'GET',
    `/api/inventory/movements?productId=${productId}&type=sale`,
    null,
    token
  );
  assert(
    saleMoves.status === 200 && (saleMoves.body?.data || []).length >= 1,
    'Sale creates inventory movement'
  );

  // Cashier forbidden on purchases
  const cashierUser = `invcash_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Inv Cashier',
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
  const cashierPurchases = await request('GET', '/api/purchases', null, cashierToken);
  assert(cashierPurchases.status === 403, 'Cashier cannot list purchases');
  const cashierAdj = await request(
    'POST',
    '/api/inventory/adjustments',
    {
      productId,
      direction: 'increase',
      quantity: 1,
      reason: 'other',
      idempotencyKey: `cashier-adj-${stamp}`,
    },
    cashierToken
  );
  assert(cashierAdj.status === 403, 'Cashier cannot adjust stock');

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  console.log(
    'Note: MongoDB standalone — purchase receive/sale stock uses atomic per-line updates + rollback, not multi-document transactions.'
  );
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
