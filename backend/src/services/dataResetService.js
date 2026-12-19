const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { getModels } = require('../models');
const AppError = require('../utils/AppError');
const { toApi } = require('../utils/toApi');

/** Exact phrase the client must send; validated server-side. */
const CONFIRMATION_PHRASE = 'RESET ALL DATA';

/**
 * Build a reset target that resolves its Sequelize model lazily (models are
 * only available after connectDB()), while still exposing `.model` like before.
 */
const target = (key, modelName, label) =>
  Object.freeze({
    key,
    modelName,
    label,
    get model() {
      return getModels()[modelName];
    },
  });

/**
 * Business tables cleared by Reset All Data.
 * Order matters for foreign keys: child tables are deleted before parents.
 * (FK checks are also disabled for the duration of the delete transaction.)
 * User and AppMeta are intentionally NOT listed — they are preserved.
 */
const RESET_TARGETS = Object.freeze([
  target('inventoryMovements', 'InventoryMovement', 'Inventory movements / adjustments'),
  target('salePayments', 'SalePayment', 'Sale payments / customer repayments'),
  target('saleItems', 'SaleItem', 'Sale line items'),
  target('sales', 'Sale', 'Sales / receipts'),
  target('purchasePayments', 'PurchasePayment', 'Purchase payments / supplier payments'),
  target('purchaseItems', 'PurchaseItem', 'Purchase line items'),
  target('purchases', 'Purchase', 'Purchases'),
  target('expenses', 'Expense', 'Expenses'),
  target('products', 'Product', 'Products'),
  target('categories', 'Category', 'Categories'),
  target('suppliers', 'Supplier', 'Suppliers'),
  target('customers', 'Customer', 'Customers / credit accounts'),
  target('counters', 'Counter', 'Document number counters'),
]);

const PRESERVED = Object.freeze([
  'User accounts (including the requesting admin)',
  'Role definitions (code-level: admin, cashier, stock_clerk)',
  'Authentication secrets and JWT configuration (.env)',
  'AppMeta system metadata (resetEpoch updated, not wiped)',
  'Audit logs (append-only history retained for accountability)',
  'Backup archives written under the backups directory',
]);

let resetInProgress = false;

const isTruthyEnv = (value) =>
  typeof value === 'string' && ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());

const getBackupRoot = () => {
  const configured = process.env.DATA_RESET_BACKUP_DIR;
  if (configured && configured.trim()) {
    return path.isAbsolute(configured)
      ? configured.trim()
      : path.join(__dirname, '..', '..', configured.trim());
  }
  return path.join(__dirname, '..', '..', 'backups');
};

const tableNameOf = (model) => {
  const table = model.getTableName();
  return typeof table === 'string' ? table : table.tableName;
};

/**
 * Name of the connected MySQL database (falls back to MYSQL_DATABASE).
 */
const getDatabaseName = () => {
  try {
    const { sequelize } = getModels();
    const name = sequelize.getDatabaseName();
    if (name) return name;
  } catch {
    // Not connected yet — fall through to env.
  }
  const fromEnv = process.env.MYSQL_DATABASE;
  return fromEnv && fromEnv.trim() ? fromEnv.trim() : null;
};

/**
 * Environment + database identity checks.
 * Never resets in production unless explicitly allowed.
 */
const assertResetEnvironmentAllowed = () => {
  if (!isTruthyEnv(process.env.ALLOW_DATA_RESET)) {
    throw new AppError(
      'Reset All Data is disabled. Set ALLOW_DATA_RESET=true in the server environment to enable it for this deployment.',
      403
    );
  }

  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();
  if (nodeEnv === 'production' && !isTruthyEnv(process.env.ALLOW_PRODUCTION_DATA_RESET)) {
    throw new AppError(
      'Reset All Data is refused in production. Set ALLOW_PRODUCTION_DATA_RESET=true only if you intentionally accept the risk.',
      403
    );
  }

  const dbName = getDatabaseName();
  if (!dbName) {
    throw new AppError('Database is not connected; reset aborted.', 503);
  }

  const allowedRaw = process.env.DATA_RESET_ALLOWED_DB_NAMES;
  if (allowedRaw && allowedRaw.trim()) {
    const allowed = allowedRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!allowed.includes(dbName)) {
      throw new AppError(
        `Reset All Data refused: database "${dbName}" is not in DATA_RESET_ALLOWED_DB_NAMES.`,
        403
      );
    }
  } else if (nodeEnv === 'production') {
    throw new AppError(
      'Reset All Data refused in production without DATA_RESET_ALLOWED_DB_NAMES. Set an explicit allow-list matching this shop database.',
      403
    );
  }

  return { dbName, nodeEnv };
};

/**
 * Beginner-safe local setup hints (no secrets). Shown when reset is disabled.
 */
const buildLocalSetupHints = ({ nodeEnv, dbName, enabled }) => {
  const envFilePath = 'backend/.env';
  const startCommand = 'npm run dev';
  if (enabled) {
    return {
      envFilePath,
      startCommand,
      steps: [
        'Reset is enabled for this server process.',
        'Restart is not required again unless you change backend/.env.',
        'You must still type RESET ALL DATA and re-enter your admin password. The server re-checks everything.',
      ],
    };
  }

  return {
    envFilePath,
    startCommand,
    steps: [
      `Open the file ${envFilePath} in a text editor (same folder as backend/package.json).`,
      'Add or change only this line (leave other variables untouched): ALLOW_DATA_RESET=true',
      'Keep these production locks as-is for local work: ALLOW_PRODUCTION_DATA_RESET=false',
      dbName
        ? `Optional but recommended for safety: DATA_RESET_ALLOWED_DB_NAMES=${dbName}`
        : 'Optional: DATA_RESET_ALLOWED_DB_NAMES=<your-mysql-database-name>',
      `Save the file, then in a terminal run: cd backend && ${startCommand}`,
      'Reload Settings in the browser. The Danger Zone button unlocks only after the server restarts with the new value.',
      `Current NODE_ENV reported by the API: ${nodeEnv}. Production resets stay refused unless a separate production authorization flag is set.`,
    ],
  };
};

const getResetStatus = () => {
  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();
  const databaseName = getDatabaseName();
  const base = {
    confirmationPhrase: CONFIRMATION_PHRASE,
    databaseName,
    nodeEnv,
    productionResetAllowed: isTruthyEnv(process.env.ALLOW_PRODUCTION_DATA_RESET),
    deleted: RESET_TARGETS.map((t) => ({
      key: t.key,
      label: t.label,
      collection: tableNameOf(t.model),
    })),
    preserved: [...PRESERVED],
    note: 'A verified local backup is required before deletion. Deletion is not reversible without restoring that backup. Frontend checks never bypass server authorization, password, phrase, backup, or environment guards.',
  };

  try {
    assertResetEnvironmentAllowed();
    return {
      ...base,
      enabled: true,
      reason: null,
      localSetup: buildLocalSetupHints({
        nodeEnv,
        dbName: databaseName,
        enabled: true,
      }),
    };
  } catch (err) {
    return {
      ...base,
      enabled: false,
      reason: err.message || 'Reset is not available.',
      localSetup: buildLocalSetupHints({
        nodeEnv,
        dbName: databaseName,
        enabled: false,
      }),
    };
  }
};

/**
 * Write a restorable JSON backup of every target table, then verify
 * files exist and row counts match.
 *
 * Rows are dumped as raw column values (lean-like, no model toJSON reshaping)
 * and passed through toApi so primary keys appear as `_id` like API payloads.
 * Foreign keys (saleId, productId, customerId, ...) are kept as-is so the
 * dump can be re-imported.
 */
const createAndVerifyBackup = async ({ adminUser, dbName }) => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(getBackupRoot(), `reset-${stamp}`);

  await fsp.mkdir(backupDir, { recursive: true });

  const collectionStats = [];

  for (const t of RESET_TARGETS) {
    const rows = toApi(await t.model.findAll({ raw: true }));
    const fileName = `${t.key}.json`;
    const filePath = path.join(backupDir, fileName);
    await fsp.writeFile(filePath, JSON.stringify(rows, null, 2), 'utf8');

    const stat = await fsp.stat(filePath);
    if (!stat.isFile() || stat.size < 2) {
      throw new AppError(
        `Backup verification failed for ${t.key}: empty or missing file.`,
        500
      );
    }

    let parsed;
    try {
      parsed = JSON.parse(await fsp.readFile(filePath, 'utf8'));
    } catch {
      throw new AppError(
        `Backup verification failed for ${t.key}: file is not valid JSON.`,
        500
      );
    }

    if (!Array.isArray(parsed) || parsed.length !== rows.length) {
      throw new AppError(
        `Backup verification failed for ${t.key}: document count mismatch.`,
        500
      );
    }

    collectionStats.push({
      key: t.key,
      label: t.label,
      collection: tableNameOf(t.model),
      documents: rows.length,
      file: fileName,
      bytes: stat.size,
    });
  }

  const restoreSteps = [
    '1. Stop the API server.',
    '2. Optionally empty the target business tables listed in manifest.json (delete child tables first, or run SET FOREIGN_KEY_CHECKS=0 while restoring).',
    `3. For each *.json file in this folder, insert the rows into the matching MySQL table on database "${dbName}" (map "_id" back to the "id" column; restore parents before children: categories, suppliers, customers, products, sales, sale_items, sale_payments, purchases, purchase_items, purchase_payments, expenses, inventory_movements, counters).`,
    '4. Do not overwrite the users table unless you intentionally restored user backups separately (users are not included here).',
    '5. Restart the API and log in with a preserved admin account.',
    '6. Verify products, sales, purchases, inventory, and expenses as needed.',
  ];

  const manifest = {
    createdAt: new Date().toISOString(),
    databaseName: dbName,
    triggeredBy: {
      userId: String(adminUser._id ?? adminUser.id),
      username: adminUser.username,
      fullName: adminUser.fullName,
    },
    confirmationPhrase: CONFIRMATION_PHRASE,
    collections: collectionStats,
    preserved: [...PRESERVED],
    restoreSteps,
    warning:
      'This backup was verified at write time. Deletion after this point is not reversible without restoring these files.',
  };

  const manifestPath = path.join(backupDir, 'manifest.json');
  await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  await fsp.writeFile(
    path.join(backupDir, 'RESTORE.txt'),
    restoreSteps.join('\n') + '\n',
    'utf8'
  );

  if (!fs.existsSync(manifestPath)) {
    throw new AppError('Backup verification failed: manifest.json missing.', 500);
  }

  return {
    backupDir,
    relativeBackupDir: path.relative(path.join(__dirname, '..', '..'), backupDir),
    manifest,
  };
};

/**
 * Delete all rows from every business table inside one transaction, child
 * tables first, with FK checks disabled on that connection for the duration.
 * `afterDelete(transaction)` runs in the same transaction (used for AppMeta).
 */
const clearBusinessCollections = async ({ afterDelete } = {}) => {
  const { sequelize } = getModels();
  const deleted = [];

  await sequelize.transaction(async (transaction) => {
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 0', { transaction });
    try {
      for (const t of RESET_TARGETS) {
        const deletedCount = await t.model.destroy({
          where: {},
          truncate: false,
          transaction,
        });
        deleted.push({
          key: t.key,
          label: t.label,
          collection: tableNameOf(t.model),
          deletedCount: deletedCount || 0,
        });
      }
    } finally {
      // Always restore on this connection before it returns to the pool.
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 1', { transaction });
    }

    if (afterDelete) {
      await afterDelete(transaction);
    }
  });

  return deleted;
};

/**
 * Full reset pipeline: env checks → backup → verify → delete → bump resetEpoch.
 * Does not run on module load or login.
 */
const performDataReset = async ({ adminUser }) => {
  if (resetInProgress) {
    throw new AppError(
      'A reset is already in progress. Wait for it to finish before trying again.',
      409
    );
  }

  resetInProgress = true;

  try {
    const { dbName } = assertResetEnvironmentAllowed();
    const { AppMeta } = getModels();

    const backup = await createAndVerifyBackup({ adminUser, dbName });

    const resetEpoch = Math.floor(Date.now() / 1000);

    let deleted;
    try {
      // Business tables are cleared and AppMeta is updated atomically: if
      // anything fails the transaction rolls back and no data is lost.
      deleted = await clearBusinessCollections({
        afterDelete: async (transaction) => {
          const meta = await AppMeta.getGlobal(transaction);
          meta.resetEpoch = resetEpoch;
          meta.lastResetAt = new Date();
          meta.lastResetById = adminUser.id ?? adminUser._id ?? null;
          meta.lastBackupPath = backup.relativeBackupDir;
          await meta.save({ transaction });
        },
      });
    } catch (err) {
      throw new AppError(
        `Reset failed while deleting data after backup was written to "${backup.relativeBackupDir}". ` +
          `Changes were rolled back and the backup is intact. Underlying error: ${err.message}`,
        500
      );
    }

    return {
      databaseName: dbName,
      backupPath: backup.relativeBackupDir,
      absoluteBackupPath: backup.backupDir,
      deleted,
      preserved: [...PRESERVED],
      resetEpoch,
      message:
        'Business data was cleared after a verified backup. Deletion is only recoverable by restoring that backup.',
    };
  } finally {
    resetInProgress = false;
  }
};

/** Test helper — do not use from HTTP handlers. */
const _setResetInProgressForTests = (value) => {
  resetInProgress = Boolean(value);
};

module.exports = {
  CONFIRMATION_PHRASE,
  RESET_TARGETS,
  PRESERVED,
  assertResetEnvironmentAllowed,
  getResetStatus,
  createAndVerifyBackup,
  clearBusinessCollections,
  performDataReset,
  getBackupRoot,
  getDatabaseName,
  _setResetInProgressForTests,
};
