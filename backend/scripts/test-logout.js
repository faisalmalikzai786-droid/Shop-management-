/**
 * Logout behavior smoke tests (all roles).
 * Does not mutate shop business data beyond temporary staff accounts.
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
  console.log('\n=== Logout tests ===\n');

  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing in backend/.env');
    process.exit(1);
  }

  const unauthMe = await request('GET', '/api/auth/me');
  assert(unauthMe.status === 401, 'GET /api/auth/me without session -> 401');

  const adminLogin = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(adminLogin.status === 200, 'Admin login');
  const adminToken = adminLogin.body?.data?.accessToken;

  const adminLogout = await request('POST', '/api/auth/logout', null, adminToken);
  assert(adminLogout.status === 200, 'Admin logout succeeds');

  const meWithoutToken = await request('GET', '/api/auth/me');
  assert(meWithoutToken.status === 401, 'After logout, unauthenticated /me -> 401');

  const adminRelogin = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(adminRelogin.status === 200, 'Admin can log in again after logout');
  const adminToken2 = adminRelogin.body?.data?.accessToken;

  const cashierUser = `logout_c_${stamp}`;
  const createCashier = await request(
    'POST',
    '/api/users',
    {
      fullName: 'Logout Cashier',
      username: cashierUser,
      password: 'CashierPass123',
      role: 'cashier',
    },
    adminToken2
  );
  assert(createCashier.status === 201, 'Create cashier for logout test');

  const cashierLogin = await request('POST', '/api/auth/login', {
    username: cashierUser,
    password: 'CashierPass123',
  });
  assert(cashierLogin.status === 200, 'Cashier login');
  const cashierToken = cashierLogin.body?.data?.accessToken;

  const cashierLogout = await request(
    'POST',
    '/api/auth/logout',
    null,
    cashierToken
  );
  assert(cashierLogout.status === 200, 'Cashier logout succeeds');

  const cashierRelogin = await request('POST', '/api/auth/login', {
    username: cashierUser,
    password: 'CashierPass123',
  });
  assert(cashierRelogin.status === 200, 'Cashier can log in again after logout');

  const clerkUser = `logout_k_${stamp}`;
  const createClerk = await request(
    'POST',
    '/api/users',
    {
      fullName: 'Logout Clerk',
      username: clerkUser,
      password: 'ClerkPass123',
      role: 'stock_clerk',
    },
    adminToken2
  );
  assert(createClerk.status === 201, 'Create stock clerk for logout test');

  const clerkLogin = await request('POST', '/api/auth/login', {
    username: clerkUser,
    password: 'ClerkPass123',
  });
  assert(clerkLogin.status === 200, 'Stock clerk login');
  const clerkToken = clerkLogin.body?.data?.accessToken;

  const clerkLogout = await request('POST', '/api/auth/logout', null, clerkToken);
  assert(clerkLogout.status === 200, 'Stock clerk logout succeeds');

  const clerkRelogin = await request('POST', '/api/auth/login', {
    username: clerkUser,
    password: 'ClerkPass123',
  });
  assert(clerkRelogin.status === 200, 'Stock clerk can log in again after logout');

  // Cleanup: deactivate throwaway accounts (do not hard-delete if history appears later)
  await request(
    'PATCH',
    `/api/users/${createCashier.body.data._id}/status`,
    { isActive: false },
    adminToken2
  );
  await request(
    'PATCH',
    `/api/users/${createClerk.body.data._id}/status`,
    { isActive: false },
    adminToken2
  );

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
