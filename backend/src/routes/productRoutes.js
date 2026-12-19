const express = require('express');
const {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  updateProductStatus,
  deleteProduct,
} = require('../controllers/productController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// All product routes require authentication
router.use(authenticate);

// Any authenticated role may view products
router.get('/', getProducts);
router.get('/:id', getProductById);

// Only administrators may create/update/activate/delete products
router.post('/', authorize('admin'), createProduct);
router.put('/:id', authorize('admin'), updateProduct);
router.patch('/:id/status', authorize('admin'), updateProductStatus);
router.delete('/:id', authorize('admin'), deleteProduct);

module.exports = router;
