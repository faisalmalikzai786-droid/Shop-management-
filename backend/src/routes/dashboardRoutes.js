const express = require('express');
const {
  getSummary,
  getSalesTrend,
  getTopProducts,
  getSalesByCategory,
  getRecentActivity,
} = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// All authenticated roles may hit the dashboard; controllers shape data by role
router.use(authenticate);

router.get('/summary', getSummary);
router.get('/sales-trend', getSalesTrend);
router.get('/top-products', getTopProducts);
router.get('/sales-by-category', getSalesByCategory);
router.get('/recent-activity', getRecentActivity);

module.exports = router;
