/**
 * Copy the current MySQL shop database into PostgreSQL.
 * MySQL is read only. Existing PostgreSQL rows are replaced.
 *
 * Usage (from backend/, PostgreSQL must already be running):
 *   node scripts/migrateMysqlToPostgres.js
 */
const mysql = require('mysql2/promise');
const loadEnv = require('../src/config/env');
const connectDB = require('../src/config/db');
const { initModels } = require('../src/models');
const { ensureSaleItemUnitCost } = require('../src/utils/profit');

loadEnv();

const TABLES = [
  'users',
  'categories',
  'suppliers',
  'customers',
  'products',
  'counters',
  'app_meta',
  'sales',
  'sale_items',
  'sale_payments',
  'purchases',
  'purchase_items',
  'purchase_payments',
  'expenses',
  'inventory_movements',
  'audit_logs',
];

const quoteIdent = (name) => `"${String(name).replace(/"/g, '""')}"`;

const pad = (value) => String(value).padStart(2, '0');

const formatKabulTimestamp = (value) => {
  if (value == null) return null;
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}+04:30`;
  }
  const text = String(value).trim();
  if (!text) return null;
  return `${text.replace('T', ' ').slice(0, 19)}+04:30`;
};

const convertValue = (value, pgType) => {
  if (value == null) return null;
  if (pgType === 'boolean') return Boolean(Number(value));
  if (pgType === 'timestamp with time zone' || pgType === 'timestamp without time zone') {
    return formatKabulTimestamp(value);
  }
  if (pgType === 'json' || pgType === 'jsonb') {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed ? trimmed : null;
    }
    return JSON.stringify(value);
  }
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return value;
};

const run = async () => {
  const mysqlConn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT) || 3306,
    user: process.env.MYSQL_MIGRATE_USER || 'root',
    password: process.env.MYSQL_MIGRATE_PASSWORD ?? '',
    database: process.env.MYSQL_DATABASE || 'shop_management',
    dateStrings: true,
    timezone: '+04:30',
  });

  const sequelize = await connectDB();
  initModels(sequelize);
  await sequelize.sync();
  await ensureSaleItemUnitCost(sequelize);

  const summary = [];

  for (const table of TABLES) {
    const [pgColumns] = await sequelize.query(
      `SELECT column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = :table
       ORDER BY ordinal_position`,
      { replacements: { table } }
    );

    const [mysqlColumns] = await mysqlConn.query(
      `SELECT column_name AS columnName
       FROM information_schema.columns
       WHERE table_schema = ? AND table_name = ?`,
      [process.env.MYSQL_DATABASE || 'shop_management', table]
    );
    const mysqlNames = new Set(mysqlColumns.map((col) => col.columnName));
    const columns = pgColumns.filter((col) => mysqlNames.has(col.column_name));

    if (!columns.length) {
      throw new Error(`No shared columns found for ${table}`);
    }

    const [rows] = await mysqlConn.query(`SELECT * FROM \`${table}\``);
    await sequelize.query(`TRUNCATE TABLE ${quoteIdent(table)} RESTART IDENTITY CASCADE`);

    for (const row of rows) {
      const values = columns.map((col) => convertValue(row[col.column_name], col.data_type));
      const placeholders = columns
        .map((col, index) => {
          const cast =
            col.data_type === 'json' || col.data_type === 'jsonb'
              ? `$${index + 1}::json`
              : `$${index + 1}`;
          return cast;
        })
        .join(', ');
      const sql = `INSERT INTO ${quoteIdent(table)} (${columns
        .map((col) => quoteIdent(col.column_name))
        .join(', ')}) VALUES (${placeholders})`;
      await sequelize.query(sql, { bind: values });
    }

    if (columns.some((col) => col.column_name === 'id')) {
      await sequelize.query(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${quoteIdent(table)}), 1), (SELECT COUNT(*) > 0 FROM ${quoteIdent(table)}))`
      );
    }

    summary.push({ table, rows: rows.length });
  }

  await mysqlConn.end();
  await sequelize.close();
  console.log(JSON.stringify(summary, null, 2));
};

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
