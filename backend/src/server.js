const loadEnv = require('./config/env');
const connectDB = require('./config/db');
const createApp = require('./app');
const { initModels } = require('./models');
const { ensureSaleItemUnitCost } = require('./utils/profit');
const { ensureInitialAdmin } = require('./services/initialAdmin');

loadEnv();

const startServer = async () => {
  try {
    const sequelize = await connectDB();
    initModels(sequelize);

    // Create missing tables only. Avoid sync({ alter: true }) — it breaks
    // Avoid sync({ alter: true }) on restart.
    await sequelize.sync();
    await ensureSaleItemUnitCost(sequelize);
    console.log('PostgreSQL schema ready');

    const adminSeed = await ensureInitialAdmin();
    if (adminSeed.created) {
      console.log(`Initial administrator created: ${adminSeed.username}`);
    }

    const app = createApp();
    const port = Number(process.env.PORT) || 5000;

    app.listen(port, () => {
      console.log(`Server running on http://localhost:${port}`);
      console.log(`Health check: http://localhost:${port}/api/health`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

startServer();
