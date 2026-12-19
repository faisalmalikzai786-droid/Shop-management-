const express = require('express');
const {
  getExpenseCategories,
  getExpenseSummary,
  getExpenses,
  getExpenseById,
  createExpense,
  updateExpense,
  deleteExpense,
} = require('../controllers/expenseController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Operating expenses are admin-only (least privilege: cashiers/stock clerks excluded)
router.use(authenticate, authorize('admin'));

router.get('/categories', getExpenseCategories);
router.get('/summary', getExpenseSummary);
router.get('/', getExpenses);
router.post('/', createExpense);
router.get('/:id', getExpenseById);
router.put('/:id', updateExpense);
router.delete('/:id', deleteExpense);

module.exports = router;
