const express = require('express');
const { searchPosProducts } = require('../controllers/posController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Cashiers and admins use POS; stock clerks do not sell
router.use(authenticate, authorize('admin', 'cashier'));

router.get('/products', searchPosProducts);

module.exports = router;
