const { getSequelize } = require('../config/db');

/**
 * GET /api/health
 * Confirms the API is running and reports PostgreSQL connection state.
 */
const getHealth = async (req, res) => {
  let isDbConnected = false;
  let dbName = process.env.PGDATABASE || null;

  try {
    const sequelize = getSequelize();
    await sequelize.authenticate();
    isDbConnected = true;
    dbName = sequelize.getDatabaseName() || dbName;
  } catch {
    isDbConnected = false;
  }

  res.status(isDbConnected ? 200 : 503).json({
    success: isDbConnected,
    message: isDbConnected
      ? 'API is healthy and database is connected'
      : 'API is running but database is not connected',
    data: {
      service: 'shop-management-api',
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
      currency: 'AFN',
      database: {
        status: isDbConnected ? 'connected' : 'disconnected',
        name: dbName,
      },
    },
  });
};

module.exports = {
  getHealth,
};
