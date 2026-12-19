const express = require('express');
const {
  getPurchases,
  getPurchaseById,
  createPurchase,
  updatePurchase,
  receivePurchase,
  cancelPurchase,
  addPurchasePayment,
} = require('../controllers/purchaseController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate, authorize('admin', 'stock_clerk'));

router.get('/', getPurchases);
router.post('/', createPurchase);
router.get('/:id', getPurchaseById);
router.put('/:id', updatePurchase);
router.post('/:id/receive', receivePurchase);
router.post('/:id/cancel', cancelPurchase);
router.post('/:id/payments', addPurchasePayment);

module.exports = router;
