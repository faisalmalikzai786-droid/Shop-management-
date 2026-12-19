/**
 * Phase 2 API smoke tests (updated for Phase 3 auth).
 * Requires the backend to be running and an admin account.
 * Usage: node scripts/test-phase2.js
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
  console.log(`Testing Phase 2 APIs (with auth) at http://127.0.0.1:${PORT}\n`);

  if (!ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD missing in backend/.env');
    process.exit(1);
  }

  const health = await request('GET', '/api/health');
  assert(health.status === 200 && health.body?.success === true, 'GET /api/health');

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(login.status === 200 && login.body?.data?.accessToken, 'Admin login for product tests');
  const token = login.body?.data?.accessToken;

  const invalidId = await request('GET', '/api/products/not-an-id', null, token);
  assert(invalidId.status === 400, 'GET /api/products/:id invalid ObjectId -> 400');

  const missingName = await request('POST', '/api/categories', { description: 'x' }, token);
  assert(missingName.status === 400, 'POST /api/categories without name -> 400');

  const stamp = Date.now();
  const cat = await request(
    'POST',
    '/api/categories',
    {
      name: `Test Cat ${stamp}`,
      description: 'Phase 2 test',
    },
    token
  );
  assert(cat.status === 201 && cat.body?.data?._id, 'POST /api/categories create');
  const categoryId = cat.body.data._id;

  const dupCat = await request(
    'POST',
    '/api/categories',
    {
      name: `test cat ${stamp}`,
    },
    token
  );
  assert(dupCat.status === 409, 'POST /api/categories duplicate name -> 409');

  const badProduct = await request(
    'POST',
    '/api/products',
    {
      sellingPrice: 10,
    },
    token
  );
  assert(badProduct.status === 400, 'POST /api/products missing required fields -> 400');

  const barcode = `BC${stamp}`;
  const product = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Test Product ${stamp}`, fa: 'آزمایش', ps: 'ازموینه' },
      barcode,
      category: categoryId,
      unit: 'pcs',
      purchasePrice: 50,
      sellingPrice: 75.5,
      stockQuantity: 5,
      minStockThreshold: 10,
    },
    token
  );
  assert(product.status === 201 && product.body?.data?._id, 'POST /api/products create');
  const productId = product.body?.data?._id;

  const dupBarcode = await request(
    'POST',
    '/api/products',
    {
      name: { en: `Other ${stamp}` },
      barcode,
      purchasePrice: 1,
      sellingPrice: 2,
      stockQuantity: 0,
    },
    token
  );
  assert(dupBarcode.status === 409, 'POST /api/products duplicate barcode -> 409');

  const noBarcodeA = await request(
    'POST',
    '/api/products',
    {
      name: { en: `No barcode A ${stamp}` },
      barcode: '',
      purchasePrice: 1,
      sellingPrice: 2,
      stockQuantity: 1,
    },
    token
  );
  const noBarcodeB = await request(
    'POST',
    '/api/products',
    {
      name: { en: `No barcode B ${stamp}` },
      purchasePrice: 1,
      sellingPrice: 2,
      stockQuantity: 1,
    },
    token
  );
  assert(
    noBarcodeA.status === 201 && noBarcodeB.status === 201,
    'Multiple products without barcode allowed'
  );

  const searchName = await request(
    'GET',
    `/api/products?search=${encodeURIComponent(`Test Product ${stamp}`)}`,
    null,
    token
  );
  assert(
    searchName.status === 200 &&
      (searchName.body?.data || []).some((p) => p._id === productId),
    'GET /api/products search by name'
  );

  const searchBarcode = await request(
    'GET',
    `/api/products?search=${encodeURIComponent(barcode)}`,
    null,
    token
  );
  assert(
    searchBarcode.status === 200 &&
      (searchBarcode.body?.data || []).some((p) => p.barcode === barcode),
    'GET /api/products search by barcode'
  );

  const filterCat = await request(
    'GET',
    `/api/products?category=${categoryId}&isActive=true`,
    null,
    token
  );
  assert(filterCat.status === 200, 'GET /api/products filter category + active');

  const getOne = await request('GET', `/api/products/${productId}`, null, token);
  assert(getOne.status === 200 && getOne.body?.data?.name?.en, 'GET /api/products/:id');

  const updated = await request(
    'PUT',
    `/api/products/${productId}`,
    {
      name: { en: `Updated ${stamp}`, fa: '', ps: '' },
      purchasePrice: 60,
      sellingPrice: 90,
      category: categoryId,
      unit: 'box',
      minStockThreshold: 3,
    },
    token
  );
  assert(
    updated.status === 200 &&
      updated.body?.data?.name?.en === `Updated ${stamp}` &&
      updated.body?.data?.stockQuantity === 5,
    'PUT /api/products/:id (stock unchanged)'
  );

  const deactivateCatBlocked = await request(
    'PATCH',
    `/api/categories/${categoryId}/status`,
    { isActive: false },
    token
  );
  assert(
    deactivateCatBlocked.status === 409,
    'PATCH category inactive blocked while active products exist'
  );

  const deactivateProduct = await request(
    'PATCH',
    `/api/products/${productId}/status`,
    { isActive: false },
    token
  );
  assert(
    deactivateProduct.status === 200 && deactivateProduct.body?.data?.isActive === false,
    'PATCH /api/products/:id/status deactivate'
  );

  const deactivateCat = await request(
    'PATCH',
    `/api/categories/${categoryId}/status`,
    { isActive: false },
    token
  );
  assert(
    deactivateCat.status === 200 && deactivateCat.body?.data?.isActive === false,
    'PATCH /api/categories/:id/status deactivate after products inactive'
  );

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Test runner error:', err.message);
  console.error('Is the backend running?');
  process.exit(1);
});
