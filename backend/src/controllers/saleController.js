const { Op } = require('sequelize');
const { getModels } = require('../models');
const { PAYMENT_METHODS, DISCOUNT_TYPES } = require('../models/Sale');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const {
  assertValidObjectId,
  isValidObjectId,
  escapeLike,
} = require('../utils/validators');
const { roundMoney } = require('../utils/money');
const { deriveCreditStatus } = require('../utils/creditStatus');
const { toApi } = require('../utils/toApi');
const { applyStockChange } = require('../services/inventoryService');
const { writeAudit } = require('../services/auditService');

const POS_ROLES = ['admin', 'cashier'];
const REPAYMENT_METHODS = Object.freeze(['cash', 'card', 'other']);

const CUSTOMER_DETAIL_ATTRS = ['id', 'fullName', 'phone', 'outstandingBalance'];
const CUSTOMER_RECEIPT_ATTRS = ['id', 'fullName', 'phone'];

/**
 * Standard includes used whenever a full sale document is returned.
 */
const buildSaleIncludes = (customerAttributes = CUSTOMER_DETAIL_ATTRS) => {
  const { SaleItem, SalePayment, User, Customer } = getModels();
  return [
    { model: SaleItem, as: 'items', separate: true, order: [['id', 'ASC']] },
    {
      model: SalePayment,
      as: 'payments',
      separate: true,
      order: [
        ['paidAt', 'ASC'],
        ['id', 'ASC'],
      ],
    },
    {
      model: User,
      as: 'cashier',
      attributes: ['id', 'fullName', 'username'],
    },
    {
      model: Customer,
      as: 'customer',
      attributes: customerAttributes,
      required: false,
    },
  ];
};

const childrenToJson = (instance, key) => {
  const rows = instance.get(key);
  if (!Array.isArray(rows)) return undefined;
  return rows.map((row) => (typeof row.toJSON === 'function' ? row.toJSON() : row));
};

/**
 * Serialize a Sale instance (with includes) to the API shape.
 * Child models are serialized through their own toJSON so snapshots such as
 * productName {en,fa,ps} and recordedBy keep their legacy shape.
 */
const serializeSale = (sale) => {
  if (!sale) return sale;
  const json = sale.toJSON();
  const items = childrenToJson(sale, 'items');
  const payments = childrenToJson(sale, 'payments');
  if (items) json.items = items;
  if (payments) json.payments = payments;
  return toApi(json);
};

const loadSaleById = (id, { customerAttributes, transaction } = {}) => {
  const { Sale } = getModels();
  return Sale.findByPk(id, {
    include: buildSaleIncludes(customerAttributes),
    transaction,
  });
};

const loadSaleByIdempotencyKey = (idempotencyKey) => {
  const { Sale } = getModels();
  return Sale.findOne({
    where: { idempotencyKey },
    include: buildSaleIncludes(),
  });
};

/**
 * Generate SALE-YYYYMMDD-000001 style receipt numbers.
 */
const generateSaleNumber = async (transaction) => {
  const { Counter } = getModels();
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const dayKey = `sale-${y}${m}${d}`;
  const seq = await Counter.getNext(dayKey, transaction);
  return `SALE-${y}${m}${d}-${String(seq).padStart(6, '0')}`;
};

/**
 * Build authoritative sale lines from current product rows.
 */
const buildSaleLines = async (rawItems, transaction) => {
  const { Product } = getModels();

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError('Cart must contain at least one item.', 400);
  }

  // Merge duplicate product IDs from the client
  const qtyByProduct = new Map();
  for (const item of rawItems) {
    if (!item || !isValidObjectId(item.productId)) {
      throw new AppError('Each cart item needs a valid productId.', 400);
    }
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      throw new AppError('Each quantity must be a whole number of at least 1.', 400);
    }
    const key = String(item.productId).trim();
    qtyByProduct.set(key, (qtyByProduct.get(key) || 0) + qty);
  }

  const productIds = [...qtyByProduct.keys()];
  const products = await Product.findAll({
    where: { id: { [Op.in]: productIds } },
    transaction,
  });
  const productMap = new Map(products.map((p) => [String(p.id), p]));

  const lines = [];
  const issues = [];

  for (const [productId, quantity] of qtyByProduct.entries()) {
    const product = productMap.get(productId);
    if (!product) {
      issues.push(`Product ${productId} was not found.`);
      continue;
    }
    if (!product.isActive) {
      issues.push(`"${product.nameEn}" is inactive and cannot be sold.`);
      continue;
    }
    if (product.stockQuantity < quantity) {
      issues.push(
        `"${product.nameEn}" has only ${product.stockQuantity} in stock (requested ${quantity}).`
      );
      continue;
    }

    const unitPrice = roundMoney(product.sellingPrice);
    const unitCost = roundMoney(product.purchasePrice);
    const lineTotal = roundMoney(unitPrice * quantity);

    lines.push({
      productId: product.id,
      productName: product.nameEn,
      item: {
        productId: product.id,
        productNameEn: product.nameEn,
        productNameFa: product.nameFa || '',
        productNamePs: product.namePs || '',
        barcode: product.barcode || null,
        unit: product.unit,
        quantity,
        unitPrice,
        unitCost,
        lineTotal,
      },
      quantity,
    });
  }

  if (issues.length) {
    const error = new AppError(issues.join(' '), 409);
    error.details = { issues };
    throw error;
  }

  return lines;
};

const calculateTotals = ({ lines, discountType, discountValue }) => {
  const subtotal = roundMoney(
    lines.reduce((sum, line) => sum + line.item.lineTotal, 0)
  );

  let type = discountType || 'none';
  if (!DISCOUNT_TYPES.includes(type)) {
    throw new AppError(
      `Discount type must be one of: ${DISCOUNT_TYPES.join(', ')}`,
      400
    );
  }

  let value = Number(discountValue || 0);
  if (!Number.isFinite(value) || value < 0) {
    throw new AppError('Discount value must be a non-negative number.', 400);
  }
  value = roundMoney(value);

  let discountAmount = 0;
  if (type === 'fixed') {
    if (value > subtotal) {
      throw new AppError('Fixed discount cannot exceed the subtotal.', 400);
    }
    discountAmount = value;
  } else if (type === 'percent') {
    if (value > 100) {
      throw new AppError('Percent discount cannot exceed 100%.', 400);
    }
    discountAmount = roundMoney((subtotal * value) / 100);
  } else {
    type = 'none';
    value = 0;
    discountAmount = 0;
  }

  const total = roundMoney(Math.max(0, subtotal - discountAmount));

  return { subtotal, discountType: type, discountValue: value, discountAmount, total };
};

const validatePayment = ({ paymentMethod, amountPaid, total }) => {
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw new AppError(
      `Payment method must be one of: ${PAYMENT_METHODS.join(', ')}`,
      400
    );
  }

  const paid = roundMoney(amountPaid);
  if (!Number.isFinite(paid) || paid < 0) {
    throw new AppError('Amount paid must be a valid non-negative number.', 400);
  }

  if (paymentMethod === 'credit') {
    if (paid > total) {
      throw new AppError(
        'Initial credit payment cannot exceed the sale total.',
        400
      );
    }
    return {
      amountPaid: paid,
      changeDue: 0,
      outstandingBalance: roundMoney(total - paid),
    };
  }

  if (paymentMethod === 'cash') {
    if (paid < total) {
      throw new AppError('Cash received is less than the amount due.', 400);
    }
    return {
      amountPaid: paid,
      changeDue: roundMoney(paid - total),
      outstandingBalance: 0,
    };
  }

  // Card / other: treat as paid in full unless a higher amount is sent
  if (paid < total) {
    throw new AppError('Amount paid is less than the amount due.', 400);
  }

  return {
    amountPaid: paid,
    changeDue: roundMoney(paid - total),
    outstandingBalance: 0,
  };
};

const parseOptionalDueDate = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('Invalid due date.', 400);
  }
  return date;
};

const isUniqueConstraintError = (error) =>
  error && error.name === 'SequelizeUniqueConstraintError';

/**
 * POST /api/sales
 * Body: { items, discountType, discountValue, paymentMethod, amountPaid, idempotencyKey,
 *         notes?, customerId?, dueDate? }
 * Credit / pay-later requires an active customer. Stock is always deducted immediately.
 * Sale rows, payments, stock changes and customer aggregates share one transaction.
 */
const createSale = asyncHandler(async (req, res) => {
  const { Sale, SaleItem, SalePayment, Customer, sequelize } = getModels();

  const idempotencyKey =
    (typeof req.body.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
    (typeof req.headers['idempotency-key'] === 'string' &&
      req.headers['idempotency-key'].trim()) ||
    '';

  if (!idempotencyKey || idempotencyKey.length < 8) {
    throw new AppError(
      'A unique idempotencyKey (min 8 characters) is required to prevent duplicate sales.',
      400
    );
  }

  const existing = await loadSaleByIdempotencyKey(idempotencyKey);
  if (existing) {
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Sale already recorded for this idempotency key',
      data: serializeSale(existing),
    });
  }

  const paymentMethod = req.body.paymentMethod;

  // Cheap input validation before opening a transaction
  if (paymentMethod === 'credit') {
    if (!req.body.customerId || !isValidObjectId(req.body.customerId)) {
      throw new AppError(
        'Credit / pay-later sales require selecting an existing customer.',
        400
      );
    }
  }
  const dueDate =
    paymentMethod === 'credit' ? parseOptionalDueDate(req.body.dueDate) : null;

  let saleId;
  try {
    saleId = await sequelize.transaction(async (transaction) => {
      let customer = null;
      if (paymentMethod === 'credit') {
        customer = await Customer.findByPk(String(req.body.customerId).trim(), {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!customer) {
          throw new AppError('Customer not found.', 404);
        }
        if (!customer.isActive) {
          throw new AppError('Cannot sell on credit to an inactive customer.', 409);
        }
      }

      const lines = await buildSaleLines(req.body.items, transaction);
      const totals = calculateTotals({
        lines,
        discountType: req.body.discountType,
        discountValue: req.body.discountValue,
      });
      const payment = validatePayment({
        paymentMethod,
        amountPaid: req.body.amountPaid,
        total: totals.total,
      });

      const soldAt = new Date();

      const creditStatus =
        paymentMethod === 'credit'
          ? deriveCreditStatus({
              total: totals.total,
              amountPaid: payment.amountPaid,
              outstandingBalance: payment.outstandingBalance,
              dueDate,
            })
          : null;

      const saleNumber = await generateSaleNumber(transaction);

      const sale = await Sale.create(
        {
          saleNumber,
          idempotencyKey,
          itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
          subtotal: totals.subtotal,
          discountType: totals.discountType,
          discountValue: totals.discountValue,
          discountAmount: totals.discountAmount,
          total: totals.total,
          paymentMethod,
          amountPaid: payment.amountPaid,
          changeDue: payment.changeDue,
          outstandingBalance: payment.outstandingBalance,
          creditStatus,
          dueDate,
          customerId: customer ? customer.id : null,
          customerName: customer ? customer.fullName : '',
          customerPhone: customer ? customer.phone : '',
          status: 'completed',
          cashierId: req.user.id,
          cashierName: req.user.fullName,
          notes:
            typeof req.body.notes === 'string'
              ? req.body.notes.trim().slice(0, 500)
              : '',
          soldAt,
        },
        { transaction }
      );

      await SaleItem.bulkCreate(
        lines.map((line) => ({ ...line.item, saleId: sale.id })),
        { transaction }
      );

      if (paymentMethod === 'credit' && payment.amountPaid > 0) {
        await SalePayment.bulkCreate(
          [
            {
              saleId: sale.id,
              amount: payment.amountPaid,
              method: 'cash',
              note: 'Initial payment at sale',
              idempotencyKey: `sale-initial:${idempotencyKey}`,
              recordedById: req.user.id,
              recordedByName: req.user.fullName,
              paidAt: soldAt,
            },
          ],
          { transaction }
        );
      }

      // Deduct stock + write inventory movements inside the same transaction.
      // Any failure rolls back the sale, items, payments and earlier stock changes.
      for (const line of lines) {
        await applyStockChange({
          productId: line.productId,
          quantityChange: -line.quantity,
          type: 'sale',
          operationKey: `sale:${sale.id}:${line.productId}`,
          reason: `POS sale ${sale.saleNumber}`,
          saleId: sale.id,
          user: req.user,
          requireActive: true,
          transaction,
        });
      }

      if (customer) {
        const updates = {
          totalCreditPurchases: roundMoney(
            customer.totalCreditPurchases + totals.total
          ),
          totalAmountPaid: roundMoney(
            customer.totalAmountPaid + payment.amountPaid
          ),
          outstandingBalance: roundMoney(
            customer.outstandingBalance + payment.outstandingBalance
          ),
        };
        if (payment.amountPaid > 0) {
          updates.lastPaymentAt = soldAt;
        }
        await customer.update(updates, { transaction });
      }

      return sale.id;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      // Concurrent request with the same idempotency key won the race
      const raced = await loadSaleByIdempotencyKey(idempotencyKey);
      if (raced) {
        return sendSuccess(res, {
          statusCode: 200,
          message: 'Sale already recorded for this idempotency key',
          data: serializeSale(raced),
        });
      }
    }
    throw error;
  }

  const populated = await loadSaleById(saleId);

  await writeAudit({
    req,
    action: 'CREATE',
    module: 'sales',
    recordId: populated?.id ?? saleId,
    recordRef: populated?.saleNumber,
    description: `Created ${paymentMethod} sale ${populated?.saleNumber || saleId}`,
    newValues: {
      saleNumber: populated?.saleNumber,
      total: populated?.total,
      paymentMethod: populated?.paymentMethod,
      status: populated?.status,
      customerName: populated?.customerName,
      outstandingBalance: populated?.outstandingBalance,
    },
  });

  return sendSuccess(res, {
    statusCode: 201,
    message:
      paymentMethod === 'credit'
        ? 'Credit sale completed successfully'
        : 'Sale completed successfully',
    data: serializeSale(populated),
  });
});

/**
 * GET /api/sales
 * Admin: all sales. Cashier: own sales only.
 */
const getSales = asyncHandler(async (req, res) => {
  const { Sale } = getModels();

  const where = { status: { [Op.ne]: 'voided' } };

  if (req.user.role === 'cashier') {
    where.cashierId = req.user.id;
  } else if (req.user.role !== 'admin') {
    throw new AppError('You do not have permission to view sales history.', 403);
  }

  if (req.query.paymentMethod) {
    if (!PAYMENT_METHODS.includes(req.query.paymentMethod)) {
      throw new AppError('Invalid payment method filter.', 400);
    }
    where.paymentMethod = req.query.paymentMethod;
  }

  if (req.query.status) {
    where.status = String(req.query.status);
  }

  if (req.query.search && String(req.query.search).trim()) {
    const term = escapeLike(String(req.query.search).trim());
    where.saleNumber = { [Op.iLike]: `%${term}%` };
  }

  if (req.query.from || req.query.to) {
    const soldAt = {};
    if (req.query.from) {
      const from = new Date(req.query.from);
      if (Number.isNaN(from.getTime())) {
        throw new AppError('Invalid from date.', 400);
      }
      soldAt[Op.gte] = from;
    }
    if (req.query.to) {
      const to = new Date(req.query.to);
      if (Number.isNaN(to.getTime())) {
        throw new AppError('Invalid to date.', 400);
      }
      // Inclusive end of day if date-only
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) {
        to.setHours(23, 59, 59, 999);
      }
      soldAt[Op.lte] = to;
    }
    where.soldAt = soldAt;
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const [sales, total] = await Promise.all([
    Sale.findAll({
      where,
      include: buildSaleIncludes().filter((inc) => inc.as !== 'customer'),
      order: [
        ['soldAt', 'DESC'],
        ['id', 'DESC'],
      ],
      offset,
      limit,
    }),
    Sale.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Sales retrieved successfully',
    data: sales.map(serializeSale),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

const assertCanViewSale = (req, sale) => {
  if (req.user.role === 'admin') return;
  // Any cashier may view credit sales (debt collection is shop-wide)
  if (req.user.role === 'cashier' && sale.paymentMethod === 'credit') return;
  if (
    req.user.role === 'cashier' &&
    String(sale.cashierId) === String(req.user.id)
  ) {
    return;
  }
  throw new AppError('You do not have permission to view this sale.', 403);
};

/**
 * GET /api/sales/:id
 */
const getSaleById = asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, 'sale ID');

  const sale = await loadSaleById(req.params.id);

  if (!sale) {
    throw new AppError('Sale not found', 404);
  }

  assertCanViewSale(req, sale);

  return sendSuccess(res, {
    message: 'Sale retrieved successfully',
    data: serializeSale(sale),
  });
});

/**
 * GET /api/sales/:id/receipt
 */
const getSaleReceipt = asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, 'sale ID');

  const sale = await loadSaleById(req.params.id, {
    customerAttributes: CUSTOMER_RECEIPT_ATTRS,
  });

  if (!sale) {
    throw new AppError('Sale not found', 404);
  }

  assertCanViewSale(req, sale);

  const businessName =
    process.env.BUSINESS_NAME || 'Supermarket Management System';

  return sendSuccess(res, {
    message: 'Receipt retrieved successfully',
    data: {
      businessName,
      currency: 'AFN',
      thankYouMessage: 'Thank you for shopping with us!',
      sale: serializeSale(sale),
    },
  });
});

/**
 * POST /api/sales/:id/payments
 * Record a credit repayment (full or partial). Idempotent via idempotencyKey.
 */
const addSalePayment = asyncHandler(async (req, res) => {
  const { Sale, SalePayment, Customer, sequelize } = getModels();

  assertValidObjectId(req.params.id, 'sale ID');

  const amount = roundMoney(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError('Payment amount must be greater than zero.', 400);
  }

  const method =
    typeof req.body.method === 'string' ? req.body.method.trim() : 'cash';
  if (!REPAYMENT_METHODS.includes(method)) {
    throw new AppError(
      `Payment method must be one of: ${REPAYMENT_METHODS.join(', ')}`,
      400
    );
  }

  const idempotencyKey =
    (typeof req.body.idempotencyKey === 'string' &&
      req.body.idempotencyKey.trim()) ||
    (typeof req.headers['idempotency-key'] === 'string' &&
      req.headers['idempotency-key'].trim()) ||
    '';

  if (!idempotencyKey || idempotencyKey.length < 8) {
    throw new AppError(
      'A unique idempotencyKey (min 8 characters) is required to prevent duplicate payments.',
      400
    );
  }

  let replayed = false;
  try {
    replayed = await sequelize.transaction(async (transaction) => {
      // Row lock serializes concurrent repayments on the same sale
      const sale = await Sale.findByPk(req.params.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!sale) throw new AppError('Sale not found', 404);
      if (sale.status !== 'completed') {
        throw new AppError('Cannot record payment on a non-completed sale.', 409);
      }
      if (sale.paymentMethod !== 'credit') {
        throw new AppError('Repayments are only allowed on credit sales.', 400);
      }

      const existingPayment = await SalePayment.findOne({
        where: { saleId: sale.id, idempotencyKey },
        transaction,
      });
      if (existingPayment) {
        return true;
      }

      const outstanding = roundMoney(sale.outstandingBalance);
      if (outstanding <= 0.001) {
        throw new AppError('This credit sale is already fully paid.', 409);
      }
      if (amount > outstanding + 0.001) {
        throw new AppError(
          `Payment exceeds outstanding balance of ${outstanding} AFN.`,
          400
        );
      }

      const paidAt = new Date();
      await SalePayment.create(
        {
          saleId: sale.id,
          amount,
          method,
          note:
            typeof req.body.note === 'string'
              ? req.body.note.trim().slice(0, 300)
              : '',
          idempotencyKey,
          recordedById: req.user.id,
          recordedByName: req.user.fullName,
          paidAt,
        },
        { transaction }
      );

      const newAmountPaid = roundMoney(sale.amountPaid + amount);
      const newOutstanding = roundMoney(sale.total - newAmountPaid);
      const creditStatus = deriveCreditStatus({
        total: sale.total,
        amountPaid: newAmountPaid,
        outstandingBalance: newOutstanding,
        dueDate: sale.dueDate,
        now: paidAt,
      });

      await sale.update(
        {
          amountPaid: newAmountPaid,
          outstandingBalance: newOutstanding,
          creditStatus,
        },
        { transaction }
      );

      if (sale.customerId) {
        const customer = await Customer.findByPk(sale.customerId, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (customer) {
          await customer.update(
            {
              totalAmountPaid: roundMoney(customer.totalAmountPaid + amount),
              outstandingBalance: roundMoney(
                Math.max(0, customer.outstandingBalance - amount)
              ),
              lastPaymentAt: paidAt,
            },
            { transaction }
          );
        }
      }

      return false;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      replayed = true;
    } else {
      throw error;
    }
  }

  const populated = await loadSaleById(req.params.id);

  if (replayed) {
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Payment already recorded for this idempotency key',
      data: serializeSale(populated),
    });
  }

  await writeAudit({
    req,
    action: 'PAY',
    module: 'customers',
    recordId: populated?.id ?? req.params.id,
    recordRef: populated?.saleNumber,
    description: `Credit repayment of ${amount} AFN on sale ${
      populated?.saleNumber || req.params.id
    }`,
    newValues: {
      amount,
      method,
      amountPaid: populated?.amountPaid,
      outstandingBalance: populated?.outstandingBalance,
      creditStatus: populated?.creditStatus,
    },
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Credit repayment recorded successfully',
    data: serializeSale(populated),
  });
});

module.exports = {
  createSale,
  getSales,
  getSaleById,
  getSaleReceipt,
  addSalePayment,
  POS_ROLES,
};
