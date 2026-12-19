const express = require('express');
const {
  getCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  updateCategoryStatus,
} = require('../controllers/categoryController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// All category routes require authentication
router.use(authenticate);

// Any authenticated role may view categories
router.get('/', getCategories);
router.get('/:id', getCategoryById);

// Only administrators may create/update/activate categories
router.post('/', authorize('admin'), createCategory);
router.put('/:id', authorize('admin'), updateCategory);
router.patch('/:id/status', authorize('admin'), updateCategoryStatus);

module.exports = router;
