const { Sequelize } = require('sequelize');

let sequelize;

const wantsSsl = (connectionUrl) => {
  if (process.env.PGSSL === 'true') return true;
  if (!connectionUrl) return false;
  if (/localhost|127\.0\.0\.1/i.test(connectionUrl)) return false;
  return true;
};

const commonOptions = (connectionUrl) => {
  const options = {
    dialect: 'postgres',
    logging:
      process.env.PG_LOGGING === 'true' || process.env.MYSQL_LOGGING === 'true'
        ? console.log
        : false,
    define: {
      underscored: false,
      freezeTableName: true,
    },
    timezone: '+04:30',
    dialectOptions: {},
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
    hooks: {
      afterConnect: async (connection) => {
        await connection.query("SET TIME ZONE 'Asia/Kabul'");
      },
    },
  };

  if (wantsSsl(connectionUrl)) {
    options.dialectOptions.ssl = {
      require: true,
      rejectUnauthorized: false,
    };
  }

  return options;
};

/**
 * Connect to PostgreSQL.
 * Render provides DATABASE_URL. Local setups can use PGHOST, PGPORT,
 * PGUSER, PGPASSWORD, and PGDATABASE.
 */
const connectDB = async () => {
  const connectionUrl = process.env.DATABASE_URL;
  let label = '';

  if (connectionUrl) {
    sequelize = new Sequelize(connectionUrl, commonOptions(connectionUrl));
    label = 'DATABASE_URL';
  } else {
    const host = process.env.PGHOST || '127.0.0.1';
    const port = Number(process.env.PGPORT) || 5432;
    const database = process.env.PGDATABASE;
    const username = process.env.PGUSER;
    const password = process.env.PGPASSWORD ?? '';

    if (!database || !username) {
      throw new Error(
        'PGDATABASE and PGUSER are required unless DATABASE_URL is set. Copy backend/.env.example to backend/.env and configure PostgreSQL.'
      );
    }

    sequelize = new Sequelize(database, username, password, {
      host,
      port,
      ...commonOptions(''),
    });
    label = `${host}:${port}/${database}`;
  }

  await sequelize.authenticate();
  console.log(`PostgreSQL connected: ${label}`);
  return sequelize;
};

const getSequelize = () => {
  if (!sequelize) {
    throw new Error('Database not connected. Call connectDB() first.');
  }
  return sequelize;
};

module.exports = connectDB;
module.exports.getSequelize = getSequelize;
