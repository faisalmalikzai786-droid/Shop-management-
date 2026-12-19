const express = require('express');
const {
  getCustomers,
  getCreditSummary,
  getCreditLedger,
  getCustomerById,
  createCustomer,
  updateCustomer,
  updateCustomerStatus,
  recordCustomerPayment,
} = require('../controllers/customerController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Customer credit is a financial concern — admin and cashiers only
router.use(authenticate, authorize('admin', 'cashier'));

router.get('/credit-summary', getCreditSummary);
router.get('/credit-ledger', getCreditLedger);
router.get('/', getCustomers);
router.post('/', createCustomer);
router.get('/:id', getCustomerById);
router.post('/:id/payments', recordCustomerPayment);
router.put('/:id', updateCustomer);
router.patch('/:id/status', updateCustomerStatus);

module.exports = router;
