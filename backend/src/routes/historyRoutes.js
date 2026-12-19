const express = require('express');
const {
  getHistorySummary,
  getAuditLogs,
  getAuditLogById,
  getTransactions,
  getHistoryMeta,
  exportAuditLogs,
} = require('../controllers/historyController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// History & audit logs — administrators only (append-only; no mutate routes)
router.use(authenticate, authorize('admin'));

router.get('/summary', getHistorySummary);
router.get('/meta', getHistoryMeta);
router.get('/transactions', getTransactions);
router.get('/audit', getAuditLogs);
router.get('/audit/:id', getAuditLogById);
router.get('/export', exportAuditLogs);

module.exports = router;
