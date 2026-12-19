const { Sequelize } = require('sequelize');

let sequelize;

/**
 * Build and authenticate a Sequelize MySQL connection from MYSQL_* env vars.
 */
const connectDB = async () => {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT) || 3306;
  const database = process.env.MYSQL_DATABASE;
  const username = process.env.MYSQL_USER;
  const password = process.env.MYSQL_PASSWORD ?? '';

  if (!database || !username) {
    throw new Error(
      'MYSQL_DATABASE and MYSQL_USER are required. Copy backend/.env.example to backend/.env and configure MySQL.'
    );
  }

  sequelize = new Sequelize(database, username, password, {
    host,
    port,
    dialect: 'mysql',
    logging: process.env.MYSQL_LOGGING === 'true' ? console.log : false,
    define: {
      underscored: false,
      freezeTableName: true,
    },
    timezone: '+04:30',
    dialectOptions: {
      charset: 'utf8mb4',
      dateStrings: false,
      typeCast: true,
    },
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
  });

  await sequelize.authenticate();
  console.log(`MySQL connected: ${host}:${port}/${database}`);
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
