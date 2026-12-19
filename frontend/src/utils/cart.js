/**
 * Client-side provisional cart math (display only).
 * The server recalculates totals from database prices at checkout.
 */

export const roundMoney = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round((number + Number.EPSILON) * 100) / 100;
};

export const calcLineTotal = (unitPrice, quantity) =>
  roundMoney(Number(unitPrice) * Number(quantity));

export const calcCartTotals = ({
  items,
  discountType = 'none',
  discountValue = 0,
}) => {
  const subtotal = roundMoney(
    items.reduce(
      (sum, item) => sum + calcLineTotal(item.unitPrice, item.quantity),
      0
    )
  );

  let discountAmount = 0;
  const value = roundMoney(discountValue);

  if (discountType === 'fixed') {
    discountAmount = Math.min(value, subtotal);
  } else if (discountType === 'percent') {
    discountAmount = roundMoney((subtotal * Math.min(value, 100)) / 100);
  }

  const total = roundMoney(Math.max(0, subtotal - discountAmount));

  return { subtotal, discountAmount, total };
};

export const createIdempotencyKey = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `sale-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};
