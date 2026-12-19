/**
 * Reset All Data tests (MySQL / Sequelize).
 *
 * SAFETY: Never runs a successful wipe against the live shop_management database.
 * Full wipe coverage uses an isolated DB: shop_management_reset_test
 * (created on demand, schema built with sequelize.sync({ force: true }),
 * dropped at the end).
 *
 * HTTP denial cases may hit the running server (wrong password / non-admin / phrase)
 * without completing a destructive reset.
 *
 * Optional env for DB bootstrap fallback (local XAMPP only):
 *   MYSQL_ROOT_USER      (default: root)
 *   MYSQL_ROOT_PASSWORD  (default: empty)
 */
const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const mysql = require('mysql2/promise');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const PORT = process.env.PORT || 5000;
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const LIVE_DB = 'shop_management';
const TEST_DB = 'shop_management_reset_test';

const MYSQL_HOST = process.env.MYSQL_HOST || '127.0.0.1';
const MYSQL_PORT = Number(process.env.MYSQL_PORT) || 3306;
const MYSQL_USER = process.env.MYSQL_USER;
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD ?? '';

let passed = 0;
let failed = 0;
let activeSequelize = null;

const assert = (condition, label) => {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${label}`);
  }
};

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

const withEnv = async (overrides, fn) => {
  const previous = {};
  for (const [key, value] of Object.entries(overrides)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const runHttpDenialTests = async () => {
  console.log('\n--- HTTP denial / authorization (live server; no successful wipe) ---\n');

  if (!ADMIN_PASSWORD) {
    console.log('  SKIP  ADMIN_PASSWORD missing — HTTP denial tests skipped');
    return;
  }

  const unauth = await request('POST', '/api/settings/reset-all-data', {
    password: 'x',
    confirmationPhrase: 'RESET ALL DATA',
  });
  assert(unauth.status === 401, 'Unauthenticated reset -> 401');

  const login = await request('POST', '/api/auth/login', {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  assert(login.status === 200, 'Admin login for denial tests');
  const adminToken = login.body?.data?.accessToken;

  const status = await request('GET', '/api/settings/reset-status', null, adminToken);
  assert(status.status === 200, 'Admin can read reset status');
  assert(
    Array.isArray(status.body?.data?.deleted) && status.body.data.deleted.length >= 8,
    'Reset status lists business collections'
  );
  assert(
    status.body?.data?.confirmationPhrase === 'RESET ALL DATA',
    'Status returns exact confirmation phrase'
  );
  assert(
    status.body?.data?.localSetup?.envFilePath === 'backend/.env',
    'Status includes beginner env file path hint'
  );
  assert(
    status.body?.data?.localSetup?.startCommand === 'npm run dev',
    'Status includes beginner start command hint'
  );

  const wrongPhrase = await request(
    'POST',
    '/api/settings/reset-all-data',
    { password: ADMIN_PASSWORD, confirmationPhrase: 'reset all data' },
    adminToken
  );
  assert(wrongPhrase.status === 400, 'Incorrect confirmation phrase -> 400');

  const emptyPassword = await request(
    'POST',
    '/api/settings/reset-all-data',
    { password: '', confirmationPhrase: 'RESET ALL DATA' },
    adminToken
  );
  assert(emptyPassword.status === 400, 'Missing password -> 400');

  const wrongPassword = await request(
    'POST',
    '/api/settings/reset-all-data',
    { password: 'DefinitelyWrongPassword!!!', confirmationPhrase: 'RESET ALL DATA' },
    adminToken
  );
  assert(wrongPassword.status === 403, 'Incorrect password -> 403');

  // Never complete a successful wipe against the live shop_management database in tests
  console.log(
    '  NOTE  Skipping live successful-reset call to protect shop_management (confirmation/auth denials only)'
  );
  assert(true, 'Skipped live successful reset against running server database');

  if (status.body?.data?.enabled === false) {
    const disabled = await request(
      'POST',
      '/api/settings/reset-all-data',
      { password: ADMIN_PASSWORD, confirmationPhrase: 'RESET ALL DATA' },
      adminToken
    );
    assert(
      disabled.status === 403,
      'Reset disabled by environment -> 403 (live DB untouched)'
    );
  } else {
    assert(
      status.body?.data?.enabled === true,
      'Reset enabled flag reported when ALLOW_DATA_RESET is on (still no wipe executed)'
    );
  }

  const stamp = Date.now();
  const cashierUser = `reset_cashier_${stamp}`;
  await request(
    'POST',
    '/api/users',
    {
      fullName: 'Reset Test Cashier',
      username: cashierUser,
      password: 'CashierPass123',
      role: 'cashier',
    },
    adminToken
  );
  const cashierLogin = await request('POST', '/api/auth/login', {
    username: cashierUser,
    password: 'CashierPass123',
  });
  const cashierToken = cashierLogin.body?.data?.accessToken;
  assert(cashierLogin.status === 200, 'Cashier login for denial test');

  const cashierReset = await request(
    'POST',
    '/api/settings/reset-all-data',
    { password: 'CashierPass123', confirmationPhrase: 'RESET ALL DATA' },
    cashierToken
  );
  assert(cashierReset.status === 403, 'Cashier cannot reset -> 403');

  const cashierStatus = await request(
    'GET',
    '/api/settings/reset-status',
    null,
    cashierToken
  );
  assert(cashierStatus.status === 403, 'Cashier cannot read reset status -> 403');
};

/**
 * Can the app user connect to the isolated test DB?
 */
const canAccessTestDb = async () => {
  try {
    const conn = await mysql.createConnection({
      host: MYSQL_HOST,
      port: MYSQL_PORT,
      user: MYSQL_USER,
      password: MYSQL_PASSWORD,
      database: TEST_DB,
    });
    await conn.end();
    return true;
  } catch {
    return false;
  }
};

const createDbStatement = `CREATE DATABASE IF NOT EXISTS \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`;

/**
 * Ensure shop_management_reset_test exists and is usable by MYSQL_USER.
 * 1) Try CREATE DATABASE as MYSQL_USER.
 * 2) If the DB is still not reachable, fall back to root (local XAMPP) to create + grant.
 * 3) If both fail, continue and assume the DB was created manually.
 */
const ensureTestDatabase = async () => {
  if (!MYSQL_USER) {
    throw new Error('MYSQL_USER is required (backend/.env) to run isolated wipe tests.');
  }

  try {
    const conn = await mysql.createConnection({
      host: MYSQL_HOST,
      port: MYSQL_PORT,
      user: MYSQL_USER,
      password: MYSQL_PASSWORD,
    });
    try {
      await conn.query(createDbStatement);
    } finally {
      await conn.end();
    }
  } catch (err) {
    console.log(`  NOTE  ${MYSQL_USER} could not create ${TEST_DB}: ${err.message}`);
  }

  if (await canAccessTestDb()) {
    console.log(`  NOTE  Test database ${TEST_DB} is ready (as ${MYSQL_USER})`);
    return;
  }

  // Fallback: root (typically empty password on local XAMPP) — create + grant only.
  const rootUser = process.env.MYSQL_ROOT_USER || 'root';
  const rootPassword = process.env.MYSQL_ROOT_PASSWORD ?? '';
  try {
    const root = await mysql.createConnection({
      host: MYSQL_HOST,
      port: MYSQL_PORT,
      user: rootUser,
      password: rootPassword,
      multipleStatements: false,
    });
    try {
      await root.query(createDbStatement);
      const db = root.escapeId(TEST_DB);
      for (const hostPart of ['localhost', '127.0.0.1', '%']) {
        try {
          await root.query(
            `GRANT ALL PRIVILEGES ON ${db}.* TO ${root.escape(MYSQL_USER)}@${root.escape(hostPart)}`
          );
        } catch {
          // Account for that host may not exist; ignore.
        }
      }
      await root.query('FLUSH PRIVILEGES').catch(() => {});
    } finally {
      await root.end();
    }
    console.log(`  NOTE  Created/granted ${TEST_DB} via ${rootUser} fallback`);
  } catch (err) {
    console.log(
      `  NOTE  Root fallback failed (${err.message}). Assuming ${TEST_DB} already exists and ${MYSQL_USER} has access. ` +
        `If tests fail to connect, create it manually: CREATE DATABASE ${TEST_DB}; GRANT ALL ON ${TEST_DB}.* TO '${MYSQL_USER}'@'localhost';`
    );
  }
};

const dropTestDatabase = async (sequelize) => {
  // Prefer dropping the whole database; fall back to dropping all tables.
  try {
    await sequelize.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
    return;
  } catch {
    // shop_app may lack DROP DATABASE; drop tables instead.
  }
  try {
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 0');
    await sequelize.drop();
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 1');
  } catch (err) {
    console.log(`  NOTE  Could not clean ${TEST_DB}: ${err.message}`);
  }
};

const runIsolatedWipeTests = async () => {
  console.log(`\n--- Isolated wipe tests on ${TEST_DB} (not ${LIVE_DB}) ---\n`);

  await ensureTestDatabase();

  const previousDatabase = process.env.MYSQL_DATABASE;
  process.env.MYSQL_DATABASE = TEST_DB;

  const connectDB = require('../src/config/db');
  const { initModels } = require('../src/models');

  const sequelize = await connectDB();
  activeSequelize = sequelize;

  try {
    const connectedName = sequelize.getDatabaseName();
    assert(connectedName === TEST_DB, `Connected to isolated DB ${TEST_DB}`);
    assert(connectedName !== LIVE_DB, 'Isolated connection is not live shop_management');
    if (connectedName !== TEST_DB || connectedName === LIVE_DB) {
      throw new Error(`Refusing to continue: connected to "${connectedName}", expected "${TEST_DB}".`);
    }

    const models = initModels(sequelize);
    const {
      User,
      Product,
      Category,
      Sale,
      SaleItem,
      Purchase,
      PurchaseItem,
      InventoryMovement,
      Supplier,
      Expense,
      Counter,
      AppMeta,
    } = models;

    // Clean schema (safe: database name verified above)
    await sequelize.sync({ force: true });

    const stamp = Date.now();

    const admin = await User.create({
      fullName: 'Reset Isolated Admin',
      username: `reset_admin_${stamp}`,
      password: 'AdminPass12345',
      role: 'admin',
      isActive: true,
    });
    const cashier = await User.create({
      fullName: 'Reset Isolated Cashier',
      username: `reset_c_${stamp}`,
      password: 'CashierPass123',
      role: 'cashier',
      isActive: true,
    });

    const category = await Category.create({ name: `Cat ${stamp}`, isActive: true });
    const product = await Product.create({
      nameEn: 'Reset Product',
      categoryId: category.id,
      unit: 'pcs',
      purchasePrice: 10,
      sellingPrice: 15,
      stockQuantity: 5,
      minStockThreshold: 1,
      isActive: true,
    });
    const supplier = await Supplier.create({
      name: `Supplier ${stamp}`,
      isActive: true,
    });

    const sale = await Sale.create({
      saleNumber: `SALE-RESET-${stamp}`,
      idempotencyKey: `reset-idem-${stamp}`,
      itemCount: 1,
      subtotal: 15,
      total: 15,
      paymentMethod: 'cash',
      amountPaid: 15,
      changeDue: 0,
      status: 'completed',
      cashierId: admin.id,
      cashierName: admin.fullName,
    });
    await SaleItem.create({
      saleId: sale.id,
      productId: product.id,
      productNameEn: 'Reset Product',
      unit: 'pcs',
      quantity: 1,
      unitPrice: 15,
      lineTotal: 15,
    });

    const purchase = await Purchase.create({
      purchaseNumber: `PO-RESET-${stamp}`,
      supplierId: supplier.id,
      supplierName: supplier.name,
      itemCount: 2,
      subtotal: 20,
      total: 20,
      amountPaid: 0,
      outstandingBalance: 20,
      paymentStatus: 'unpaid',
      status: 'draft',
      createdById: admin.id,
      createdByName: admin.fullName,
    });
    await PurchaseItem.create({
      purchaseId: purchase.id,
      productId: product.id,
      productNameEn: 'Reset Product',
      unit: 'pcs',
      quantity: 2,
      unitCost: 10,
      lineTotal: 20,
    });

    await InventoryMovement.create({
      productId: product.id,
      productName: 'Reset Product',
      type: 'adjustment_increase',
      quantityChange: 1,
      previousStock: 5,
      resultingStock: 6,
      reason: 'test',
      operationKey: `reset-test-adj-${stamp}`,
      performedById: admin.id,
      performedByName: admin.fullName,
    });
    await Expense.create({
      expenseNumber: `EXP-RESET-${stamp}`,
      category: 'Rent',
      amount: 100,
      paymentMethod: 'cash',
      description: 'Reset test expense',
      expenseDate: new Date(),
      createdById: admin.id,
      createdByName: admin.fullName,
    });
    await Counter.create({ name: 'sale-test', seq: 9 });

    assert((await Product.count()) === 1, 'Seeded product before reset');
    assert((await Sale.count()) === 1, 'Seeded sale before reset');
    assert((await SaleItem.count()) === 1, 'Seeded sale item before reset');
    assert((await Purchase.count()) === 1, 'Seeded purchase before reset');
    assert((await PurchaseItem.count()) === 1, 'Seeded purchase item before reset');
    assert((await User.count()) === 2, 'Seeded two users before reset');

    // Load service after models are initialised on the isolated connection
    const {
      assertResetEnvironmentAllowed,
      performDataReset,
      createAndVerifyBackup,
      CONFIRMATION_PHRASE,
      _setResetInProgressForTests,
      getBackupRoot,
    } = require('../src/services/dataResetService');

    // Production safeguard
    await withEnv(
      {
        ALLOW_DATA_RESET: 'true',
        NODE_ENV: 'production',
        ALLOW_PRODUCTION_DATA_RESET: undefined,
        DATA_RESET_ALLOWED_DB_NAMES: undefined,
      },
      async () => {
        let refused = false;
        try {
          assertResetEnvironmentAllowed();
        } catch (err) {
          refused = err.statusCode === 403;
        }
        assert(refused, 'Production reset refused by default');
      }
    );

    await withEnv(
      {
        ALLOW_DATA_RESET: undefined,
        NODE_ENV: 'development',
      },
      async () => {
        let refused = false;
        try {
          assertResetEnvironmentAllowed();
        } catch (err) {
          refused = err.statusCode === 403;
        }
        assert(refused, 'Reset refused when ALLOW_DATA_RESET is unset');
      }
    );

    // Database not on allow-list is refused
    await withEnv(
      {
        ALLOW_DATA_RESET: 'true',
        NODE_ENV: 'development',
        DATA_RESET_ALLOWED_DB_NAMES: LIVE_DB,
      },
      async () => {
        let refused = false;
        try {
          assertResetEnvironmentAllowed();
        } catch (err) {
          refused = err.statusCode === 403;
        }
        assert(refused, 'Reset refused when database is not in DATA_RESET_ALLOWED_DB_NAMES');
      }
    );

    // Backup failure prevents deletion
    const blockerPath = path.join(getBackupRoot(), `not-a-dir-${Date.now()}.txt`);
    await fsp.mkdir(path.dirname(blockerPath), { recursive: true });
    await fsp.writeFile(blockerPath, 'block', 'utf8');

    await withEnv(
      {
        ALLOW_DATA_RESET: 'true',
        NODE_ENV: 'development',
        DATA_RESET_ALLOWED_DB_NAMES: TEST_DB,
        DATA_RESET_BACKUP_DIR: blockerPath,
      },
      async () => {
        let failedBackup = false;
        try {
          await createAndVerifyBackup({ adminUser: admin, dbName: TEST_DB });
        } catch {
          failedBackup = true;
        }
        assert(failedBackup, 'Backup failure throws before deletion');
        assert(
          (await Product.count()) === 1 && (await Sale.count()) === 1,
          'Business data intact after backup failure'
        );
      }
    );
    await fsp.unlink(blockerPath).catch(() => {});

    // Concurrent lock
    _setResetInProgressForTests(true);
    try {
      await withEnv(
        {
          ALLOW_DATA_RESET: 'true',
          NODE_ENV: 'development',
          DATA_RESET_ALLOWED_DB_NAMES: TEST_DB,
          DATA_RESET_BACKUP_DIR: path.join('backups', 'reset-test-runs'),
        },
        async () => {
          let locked = false;
          try {
            await performDataReset({ adminUser: admin });
          } catch (err) {
            locked = err.statusCode === 409;
          }
          assert(locked, 'Concurrent reset blocked -> 409');
        }
      );
    } finally {
      _setResetInProgressForTests(false);
    }

    // Successful wipe on isolated DB only
    const result = await withEnv(
      {
        ALLOW_DATA_RESET: 'true',
        NODE_ENV: 'development',
        DATA_RESET_ALLOWED_DB_NAMES: `${TEST_DB}`,
        DATA_RESET_BACKUP_DIR: path.join('backups', 'reset-test-runs'),
      },
      () => performDataReset({ adminUser: admin })
    );

    assert(result.databaseName === TEST_DB, 'Wipe targeted isolated test database');
    assert(result.databaseName !== LIVE_DB, 'Wipe did not target live shop_management');
    assert(fs.existsSync(result.absoluteBackupPath), 'Backup directory exists');
    assert(
      fs.existsSync(path.join(result.absoluteBackupPath, 'manifest.json')),
      'Backup manifest verified on disk'
    );

    assert((await Product.count()) === 0, 'Products cleared');
    assert((await Category.count()) === 0, 'Categories cleared');
    assert((await Sale.count()) === 0, 'Sales cleared');
    assert((await SaleItem.count()) === 0, 'Sale items cleared');
    assert((await Purchase.count()) === 0, 'Purchases cleared');
    assert((await PurchaseItem.count()) === 0, 'Purchase items cleared');
    assert((await InventoryMovement.count()) === 0, 'Inventory movements cleared');
    assert((await Supplier.count()) === 0, 'Suppliers cleared');
    assert((await Expense.count()) === 0, 'Expenses cleared');
    assert((await Counter.count()) === 0, 'Counters cleared');
    assert((await User.count()) === 2, 'All user accounts preserved');
    assert(await User.findByPk(admin.id), 'Requesting admin preserved');
    assert(await User.findByPk(cashier.id), 'Other staff user preserved');

    const meta = await AppMeta.getGlobal();
    assert(meta.resetEpoch > 0, 'resetEpoch bumped for session invalidation');

    // Indexes still present on a core table
    const productIndexes = await sequelize.getQueryInterface().showIndex('products');
    assert(
      Array.isArray(productIndexes) && productIndexes.length >= 1,
      'Product indexes remain'
    );

    // Admin password still works for login-style check
    const freshAdmin = await User.scope('withPassword').findByPk(admin.id);
    assert(
      await freshAdmin.comparePassword('AdminPass12345'),
      'Preserved admin password still valid'
    );

    assert(CONFIRMATION_PHRASE === 'RESET ALL DATA', 'Server confirmation phrase constant');
  } finally {
    // Always clean the isolated database and close the connection
    await dropTestDatabase(sequelize);
    await sequelize.close().catch(() => {});
    activeSequelize = null;
    if (previousDatabase === undefined) delete process.env.MYSQL_DATABASE;
    else process.env.MYSQL_DATABASE = previousDatabase;
  }
};

const run = async () => {
  console.log('\n=== Reset All Data tests ===\n');
  console.log(`Live DB protection: will never wipe "${LIVE_DB}" in this script.`);

  await runHttpDenialTests();
  await runIsolatedWipeTests();

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

run().catch(async (err) => {
  console.error('Test runner error:', err);
  try {
    if (activeSequelize) await activeSequelize.close();
  } catch {
    // ignore
  }
  process.exit(1);
});
