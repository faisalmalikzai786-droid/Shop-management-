const { roundMoney } = require('./money');

const CREDIT_STATUSES = Object.freeze([
  'unpaid',
  'partial',
  'paid',
  'overdue',
]);

/**
 * Derive credit payment status for a single credit sale.
 * Overdue wins when there is still a balance and dueDate is before todayStart.
 */
const deriveCreditStatus = ({ total, amountPaid, outstandingBalance, dueDate, now = new Date() }) => {
  const due = roundMoney(total);
  const paid = roundMoney(amountPaid);
  const outstanding =
    outstandingBalance !== undefined && outstandingBalance !== null
      ? roundMoney(outstandingBalance)
      : roundMoney(Math.max(0, due - paid));

  if (outstanding <= 0.001) {
    return 'paid';
  }

  const isOverdue =
    dueDate &&
    !Number.isNaN(new Date(dueDate).getTime()) &&
    new Date(dueDate).getTime() < now.getTime();

  if (isOverdue) {
    return 'overdue';
  }

  if (paid <= 0.001) {
    return 'unpaid';
  }

  return 'partial';
};

module.exports = {
  CREDIT_STATUSES,
  deriveCreditStatus,
};
