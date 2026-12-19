const express = require('express');
const {
  getSuppliers,
  getSupplierById,
  createSupplier,
  updateSupplier,
  updateSupplierStatus,
} = require('../controllers/supplierController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Inventory staff and admins manage suppliers; cashiers do not
router.use(authenticate, authorize('admin', 'stock_clerk'));

router.get('/', getSuppliers);
router.get('/:id', getSupplierById);
router.post('/', createSupplier);
router.put('/:id', updateSupplier);
router.patch('/:id/status', updateSupplierStatus);

module.exports = router;
