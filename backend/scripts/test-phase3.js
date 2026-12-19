/**
 * Phase 3 auth + authorization smoke tests.
 * Requires backend running and an admin account (npm run seed:admin).
 *
 * Env (optional overrides):
 *   ADMIN_USERNAME, ADMIN_PASSWORD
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
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${label}`);
  }
};

const run = async () => {
  console.log(`Testing Phase 3 APIs at http://127.0.0.1:${PORT}\n`);

  if (!ADMIN_PASSWORD) {
    console.error(
      'ADMIN_PASSWORD is not set in backend/.env. Seed an admin first, then re-run.'
    );
    process.exit(1);
  }

  const health = await request('GET', '/api/health');
  assert(health.status === 200 && health.body?.success === true, 'GET /api/health still public');

  const noAuthProducts = await request('GET', '/api/products');
  assert(noAuthProducts.status === 401, 'GET /api/products without auth -> 401');

  const noAuthUsers = await request('GET', '/api/users');
  assert(noAuthUsers.status === 401, 'GET /api/users without auth -> 401');

  const badLogin = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: 'definitely-wrong-password',
  });
  assert(
    badLogin.status === 401 &&
      badLogin.body?.message === 'Invalid username or password.',
    'Login with wrong password -> 401 (generic message)'
  );

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(
    login.status === 200 && login.body?.data?.accessToken && login.body?.data?.user?.role === 'admin',
    'Admin login success'
  );
  const adminToken = login.body?.data?.accessToken;

  const me = await request('GET', '/api/auth/me', null, adminToken);
  assert(me.status === 200 && me.body?.data?.username === ADMIN_USERNAME, 'GET /api/auth/me');

  const users = await request('GET', '/api/users', null, adminToken);
  assert(users.status === 200 && Array.isArray(users.body?.data), 'Admin can list users');

  const stamp = Date.now();
  const cashierUsername = `cashier_${stamp}`;
  const createCashier = await request(
    'POST',
    '/api/users',
    {
      fullName: 'Test Cashier',
      username: cashierUsername,
      password: 'CashierPass123',
      role: 'cashier',
    },
    adminToken
  );
  assert(createCashier.status === 201 && createCashier.body?.data?.role === 'cashier', 'Admin creates cashier');
  const cashierId = createCashier.body?.data?._id;

  const dupUser = await request(
    'POST',
    '/api/users',
    {
      fullName: 'Dup',
      username: cashierUsername,
      password: 'CashierPass123',
      role: 'cashier',
    },
    adminToken
  );
  assert(dupUser.status === 409, 'Duplicate username -> 409');

  const cashierLogin = await request('POST', '/api/auth/login', {
    username: cashierUsername,
    password: 'CashierPass123',
  });
  assert(cashierLogin.status === 200, 'Cashier login success');
  const cashierToken = cashierLogin.body?.data?.accessToken;

  const cashierUsers = await request('GET', '/api/users', null, cashierToken);
  assert(cashierUsers.status === 403, 'Cashier cannot list users -> 403');

  const cashierCreateProduct = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Cashier Product ${stamp}` },
      purchasePrice: 1,
      sellingPrice: 2,
      stockQuantity: 1,
    },
    cashierToken
  );
  assert(cashierCreateProduct.status === 403, 'Cashier cannot create product -> 403');

  const cashierListProducts = await request('GET', '/api/products', null, cashierToken);
  assert(cashierListProducts.status === 200, 'Cashier can view products');

  const adminProduct = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Admin Product ${stamp}` },
      purchasePrice: 10,
      sellingPrice: 15,
      stockQuantity: 3,
      unit: 'pcs',
    },
    adminToken
  );
  assert(adminProduct.status === 201, 'Admin can create product after auth');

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
  assert(inactiveLogin.status === 403, 'Inactive user cannot login -> 403');

  const logout = await request('POST', '/api/auth/logout', null, adminToken);
  assert(logout.status === 200, 'POST /api/auth/logout');

  // Last-admin protection: attempt to deactivate the only admin should fail if sole admin
  const adminUserId = login.body?.data?.user?._id;
  const deactivateAdmin = await request(
    'PATCH',
    `/api/users/${adminUserId}/status`,
    { isActive: false },
    adminToken
  );
  assert(
    deactivateAdmin.status === 409,
    'Cannot deactivate last active admin -> 409'
  );

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
