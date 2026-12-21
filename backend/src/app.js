const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const healthRoutes = require('./routes/healthRoutes');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const productRoutes = require('./routes/productRoutes');
const posRoutes = require('./routes/posRoutes');
const saleRoutes = require('./routes/saleRoutes');
const customerRoutes = require('./routes/customerRoutes');
const supplierRoutes = require('./routes/supplierRoutes');
const purchaseRoutes = require('./routes/purchaseRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const reportsRoutes = require('./routes/reportsRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const historyRoutes = require('./routes/historyRoutes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

/**
 * Create and configure the Express application.
 * Customer credit / pay-later sits alongside sales and reports.
 */
const createApp = () => {
  const app = express();
  app.set('trust proxy', 1);

  const clientOrigin =
    process.env.CLIENT_ORIGIN ||
    process.env.RENDER_EXTERNAL_URL ||
    'http://localhost:5173';

  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  const frontendDist = path.join(__dirname, '..', '..', 'frontend', 'dist');
  const hasFrontendBuild = fs.existsSync(frontendDist);

  if (!hasFrontendBuild) {
    app.get('/', (req, res) => {
      res.json({
        success: true,
        message: 'Supermarket Management System API',
        phase: 8,
        health: '/api/health',
        endpoints: {
          health: '/api/health',
          auth: '/api/auth',
          users: '/api/users',
          products: '/api/products',
          categories: '/api/categories',
          pos: '/api/pos',
          sales: '/api/sales',
          customers: '/api/customers',
          suppliers: '/api/suppliers',
          purchases: '/api/purchases',
          inventory: '/api/inventory',
          dashboard: '/api/dashboard',
          expenses: '/api/expenses',
          reports: '/api/reports',
          settings: '/api/settings',
          history: '/api/history',
        },
      });
    });
  }

  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/pos', posRoutes);
  app.use('/api/sales', saleRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/suppliers', supplierRoutes);
  app.use('/api/purchases', purchaseRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/history', historyRoutes);

  if (hasFrontendBuild) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
};

module.exports = createApp;
