const express = require('express');
const {
  getOverviewReport,
  getSalesReport,
  getPurchasesReport,
  getExpensesReport,
  getProfitLossReport,
  getInventoryReport,
  getSupplierPayablesReport,
  getCustomerDebtReport,
} = require('../controllers/reportsController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Authenticate all report routes; controllers enforce role-specific access
router.use(authenticate);

router.get('/overview', getOverviewReport);
router.get('/sales', getSalesReport);
router.get('/purchases', getPurchasesReport);
router.get('/expenses', getExpensesReport);
router.get('/profit-loss', getProfitLossReport);
router.get('/inventory', getInventoryReport);
router.get('/supplier-payables', getSupplierPayablesReport);
router.get('/customer-debt', getCustomerDebtReport);

module.exports = router;
