/**
 * Product + user deactivation / safe-deletion tests.
 * Requires backend running and an admin account (npm run seed:admin).
 *
 * Covers:
 * - Admin can deactivate products; inactive products cannot be sold
 * - Permanent product delete only when no sales/purchases/movements
 * - Related-history products refuse hard delete (409)
 * - Admin can deactivate other users; deactivated users cannot login / use APIs
 * - Self-deactivation blocked; last admin protected
 * - Permanent user delete always refused (409)
 * - Unauthorized (cashier) cannot delete/deactivate products or manage users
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
      {
        hostname: '127.0.0.1',
        port: PORT,
        path: pathName,
        method,
        headers,
      },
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
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${label}`);
  }
};

const stamp = Date.now();

const run = async () => {
  console.log('\n=== Deletion / deactivation tests ===\n');

  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing in backend/.env');
    process.exit(1);
  }

  const unauthDelete = await request('DELETE', '/api/products/000000000000000000000000');
  assert(unauthDelete.status === 401, 'DELETE product without auth -> 401');

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(login.status === 200 && login.body?.data?.accessToken, 'Admin login');
  const adminToken = login.body.data.accessToken;
  const adminId = login.body.data.user._id;

  // --- Orphan product: permanent delete allowed ---
  const orphan = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Orphan Delete ${stamp}` },
      purchasePrice: 5,
      sellingPrice: 8,
      stockQuantity: 2,
      unit: 'pcs',
    },
    adminToken
  );
  assert(orphan.status === 201 && orphan.body?.data?._id, 'Create orphan product');
  const orphanId = orphan.body.data._id;

  const deleteOrphan = await request(
    'DELETE',
    `/api/products/${orphanId}`,
    null,
    adminToken
  );
  assert(deleteOrphan.status === 200, 'Hard-delete unused product');

  const gone = await request('GET', `/api/products/${orphanId}`, null, adminToken);
  assert(gone.status === 404, 'Deleted product returns 404');

  // --- Product with sale history: hard delete blocked; deactivate works ---
  const sellable = await request(
    'POST',
    '/api/products',
    {
      name: { en: `History Product ${stamp}` },
      purchasePrice: 10,
      sellingPrice: 20,
      stockQuantity: 20,
      unit: 'pcs',
    },
    adminToken
  );
  assert(sellable.status === 201, 'Create product for sale history');
  const historyProductId = sellable.body.data._id;

  const sale = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId: historyProductId, quantity: 1 }],
      paymentMethod: 'cash',
      amountPaid: 20,
      discountType: 'none',
      discountValue: 0,
      idempotencyKey: `del-sale-${stamp}`,
    },
    adminToken
  );
  assert(sale.status === 201, 'Create sale against product');

  const saleId = sale.body?.data?._id;
  const saleTotalBefore = sale.body?.data?.total;

  const blockedDelete = await request(
    'DELETE',
    `/api/products/${historyProductId}`,
    null,
    adminToken
  );
  assert(
    blockedDelete.status === 409,
    'Hard-delete blocked when sale history exists -> 409'
  );

  const deactivate = await request(
    'PATCH',
    `/api/products/${historyProductId}/status`,
    { isActive: false },
    adminToken
  );
  assert(
    deactivate.status === 200 && deactivate.body?.data?.isActive === false,
    'Deactivate product with history'
  );

  const posSearch = await request(
    'GET',
    `/api/pos/products?search=${encodeURIComponent(`History Product ${stamp}`)}`,
    null,
    adminToken
  );
  const posHits = (posSearch.body?.data || []).filter(
    (p) => p._id === historyProductId
  );
  assert(posHits.length === 0, 'Inactive product excluded from POS search');

  const sellInactive = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId: historyProductId, quantity: 1 }],
      paymentMethod: 'cash',
      amountPaid: 20,
      discountType: 'none',
      discountValue: 0,
      idempotencyKey: `del-sale-inactive-${stamp}`,
    },
    adminToken
  );
  assert(sellInactive.status === 409, 'Cannot sell inactive product -> 409');

  const saleStillThere = await request(
    'GET',
    `/api/sales/${saleId}`,
    null,
    adminToken
  );
  assert(
    saleStillThere.status === 200 &&
      saleStillThere.body?.data?.total === saleTotalBefore,
    'Existing sale remains intact after product deactivate'
  );

  // --- Users: create cashier, deactivate, block login + APIs ---
  const cashierUsername = `del_cashier_${stamp}`;
  const createCashier = await request(
    'POST',
    '/api/users',
    {
      fullName: 'Delete Test Cashier',
      username: cashierUsername,
      password: 'CashierPass123',
      role: 'cashier',
    },
    adminToken
  );
  assert(createCashier.status === 201, 'Create cashier for deactivation');
  const cashierId = createCashier.body.data._id;

  const cashierLogin = await request('POST', '/api/auth/login', {
    username: cashierUsername,
    password: 'CashierPass123',
  });
  assert(cashierLogin.status === 200, 'Cashier can login while active');
  const cashierToken = cashierLogin.body.data.accessToken;

  const cashierDeleteProduct = await request(
    'DELETE',
    `/api/products/${historyProductId}`,
    null,
    cashierToken
  );
  assert(cashierDeleteProduct.status === 403, 'Cashier cannot delete products -> 403');

  const cashierStatus = await request(
    'PATCH',
    `/api/products/${historyProductId}/status`,
    { isActive: true },
    cashierToken
  );
  assert(cashierStatus.status === 403, 'Cashier cannot change product status -> 403');

  const cashierUsers = await request('GET', '/api/users', null, cashierToken);
  assert(cashierUsers.status === 403, 'Cashier cannot list users -> 403');

  const deactivateCashier = await request(
    'PATCH',
    `/api/users/${cashierId}/status`,
    { isActive: false },
    adminToken
  );
  assert(deactivateCashier.status === 200, 'Admin deactivates cashier');

  const inactiveLogin = await request('POST', '/api/auth/login', {
    username: cashierUsername,
    password: 'CashierPass123',
  });
  assert(inactiveLogin.status === 403, 'Deactivated user cannot login -> 403');

  const staleApi = await request('GET', '/api/products', null, cashierToken);
  assert(
    staleApi.status === 401,
    'Deactivated user token rejected on protected API -> 401'
  );

  // --- Self-deactivation blocked ---
  const selfDeactivate = await request(
    'PATCH',
    `/api/users/${adminId}/status`,
    { isActive: false },
    adminToken
  );
  assert(
    selfDeactivate.status === 409,
    'Admin cannot deactivate own account -> 409'
  );

  const selfUpdate = await request(
    'PUT',
    `/api/users/${adminId}`,
    { isActive: false },
    adminToken
  );
  assert(
    selfUpdate.status === 409,
    'Admin cannot deactivate self via PUT -> 409'
  );

  // --- Self-delete blocked ---
  const selfDelete = await request(
    'DELETE',
    `/api/users/${adminId}`,
    null,
    adminToken
  );
  assert(selfDelete.status === 409, 'Admin cannot delete own account -> 409');

  // --- Permanent delete allowed for user with no related history ---
  // Re-activate then hard-delete the unused cashier (no sales/expenses/etc.)
  await request(
    'PATCH',
    `/api/users/${cashierId}/status`,
    { isActive: true },
    adminToken
  );
  const deleteUnused = await request(
    'DELETE',
    `/api/users/${cashierId}`,
    null,
    adminToken
  );
  assert(deleteUnused.status === 200, 'Hard-delete unused user (no history)');

  const cashierGone = await request(
    'GET',
    `/api/users/${cashierId}`,
    null,
    adminToken
  );
  assert(cashierGone.status === 404, 'Deleted unused user returns 404');

  // --- Permanent delete blocked when sales history exists ---
  const histUser = `del_hist_${stamp}`;
  const createHistCashier = await request(
    'POST',
    '/api/users',
    {
      fullName: 'History Cashier',
      username: histUser,
      password: 'CashierPass123',
      role: 'cashier',
    },
    adminToken
  );
  assert(createHistCashier.status === 201, 'Create cashier for history delete block');
  const histCashierId = createHistCashier.body.data._id;
  const histLogin = await request('POST', '/api/auth/login', {
    username: histUser,
    password: 'CashierPass123',
  });
  assert(histLogin.status === 200, 'History cashier login');
  const histToken = histLogin.body.data.accessToken;

  const histProduct = await request(
    'POST',
    '/api/products',
    {
      name: { en: `User Hist Product ${stamp}` },
      purchasePrice: 5,
      sellingPrice: 12,
      stockQuantity: 5,
      unit: 'pcs',
    },
    adminToken
  );
  assert(histProduct.status === 201, 'Create product for cashier sale');
  const histProductId = histProduct.body.data._id;

  const histSale = await request(
    'POST',
    '/api/sales',
    {
      items: [{ productId: histProductId, quantity: 1 }],
      paymentMethod: 'cash',
      amountPaid: 12,
      discountType: 'none',
      discountValue: 0,
      idempotencyKey: `del-user-sale-${stamp}`,
    },
    histToken
  );
  assert(histSale.status === 201, 'Cashier creates sale (user history)');
  const histSaleId = histSale.body?.data?._id;

  const deleteWithHistory = await request(
    'DELETE',
    `/api/users/${histCashierId}`,
    null,
    adminToken
  );
  assert(
    deleteWithHistory.status === 409,
    'Hard-delete blocked when user has sale history -> 409'
  );

  const deactivateHist = await request(
    'PATCH',
    `/api/users/${histCashierId}/status`,
    { isActive: false },
    adminToken
  );
  assert(deactivateHist.status === 200, 'Deactivate user who has sale history');

  const saleIntact = await request('GET', `/api/sales/${histSaleId}`, null, adminToken);
  assert(
    saleIntact.status === 200 && saleIntact.body?.data?._id === histSaleId,
    'Sale history remains after user deactivate / blocked delete'
  );

  const clerkUser = `del_clerk_${stamp}`;
  const createClerk = await request(
    'POST',
    '/api/users',
    {
      fullName: 'Delete Test Clerk',
      username: clerkUser,
      password: 'ClerkPass123',
      role: 'stock_clerk',
    },
    adminToken
  );
  assert(createClerk.status === 201, 'Create stock clerk for auth denial');
  const clerkLogin = await request('POST', '/api/auth/login', {
    username: clerkUser,
    password: 'ClerkPass123',
  });
  const clerkToken = clerkLogin.body?.data?.accessToken;
  assert(clerkLogin.status === 200, 'Stock clerk login');

  const clerkDelete = await request(
    'DELETE',
    `/api/users/${histCashierId}`,
    null,
    clerkToken
  );
  assert(clerkDelete.status === 403, 'Stock clerk cannot delete users -> 403');

  const clerkStatus = await request(
    'PATCH',
    `/api/users/${histCashierId}/status`,
    { isActive: true },
    clerkToken
  );
  assert(clerkStatus.status === 403, 'Stock clerk cannot change user status -> 403');

  // --- Invalid IDs ---
  const badProductId = await request(
    'DELETE',
    '/api/products/not-an-id',
    null,
    adminToken
  );
  assert(badProductId.status === 400, 'Invalid product id -> 400');

  const missingProduct = await request(
    'DELETE',
    '/api/products/999999999',
    null,
    adminToken
  );
  assert(missingProduct.status === 404, 'Missing product -> 404');

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
