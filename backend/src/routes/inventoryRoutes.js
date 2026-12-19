const express = require('express');
const {
  getInventory,
  getMovements,
  createAdjustment,
} = require('../controllers/inventoryController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// View inventory: admin + stock_clerk
router.get('/', authenticate, authorize('admin', 'stock_clerk'), getInventory);
router.get(
  '/movements',
  authenticate,
  authorize('admin', 'stock_clerk'),
  getMovements
);

// Adjustments: admin + stock_clerk only (never cashiers)
router.post(
  '/adjustments',
  authenticate,
  authorize('admin', 'stock_clerk'),
  createAdjustment
);

module.exports = router;
