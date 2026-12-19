const express = require('express');
const {
  createSale,
  getSales,
  getSaleById,
  getSaleReceipt,
  addSalePayment,
} = require('../controllers/saleController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate, authorize('admin', 'cashier'));

router.get('/', getSales);
router.post('/', createSale);
router.post('/:id/payments', addSalePayment);
router.get('/:id', getSaleById);
router.get('/:id/receipt', getSaleReceipt);

module.exports = router;
