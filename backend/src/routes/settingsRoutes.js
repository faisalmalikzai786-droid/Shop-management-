const express = require('express');
const {
  getDataResetStatus,
  resetAllData,
} = require('../controllers/settingsController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Settings / destructive operations — admin only (enforced here, not only in UI)
router.use(authenticate, authorize('admin'));

router.get('/reset-status', getDataResetStatus);
router.post('/reset-all-data', resetAllData);

module.exports = router;
