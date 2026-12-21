const { Op } = require('sequelize');
const { getModels } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const {
  assertValidObjectId,
  isValidObjectId,
  escapeLike,
} = require('../utils/validators');
const { roundMoney } = require('../utils/money');
const { toApi } = require('../utils/toApi');
const { applyStockChange } = require('../services/inventoryService');
const { writeAudit } = require('../services/auditService');

const generatePurchaseNumber = async (transaction) => {
  const { Counter } = getModels();
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = await Counter.getNext(`purchase-${y}${m}${d}`, transaction);
  return `PO-${y}${m}${d}-${String(seq).padStart(6, '0')}`;
};

const derivePaymentStatus = (total, amountPaid) => {
  const paid = roundMoney(amountPaid);
  const due = roundMoney(total);
  if (paid <= 0) return 'unpaid';
  if (paid + 0.001 >= due) return 'paid';
  return 'partial';
};

/**
 * Includes for a full purchase document. `supplierAttributes` null => no supplier
 * join (supplier is then returned as its ID string, like an unpopulated ref).
 */
const buildPurchaseIncludes = (supplierAttributes = null) => {
  const { PurchaseItem, PurchasePayment, Supplier } = getModels();
  const includes = [
    { model: PurchaseItem, as: 'items', separate: true, order: [['id', 'ASC']] },
    {
      model: PurchasePayment,
      as: 'payments',
      separate: true,
      order: [
        ['paidAt', 'ASC'],
        ['id', 'ASC'],
      ],
    },
  ];
  if (supplierAttributes) {
    includes.push({
      model: Supplier,
      as: 'supplier',
      attributes: supplierAttributes,
      required: false,
    });
  }
  return includes;
};

const childrenToJson = (instance, key) => {
  const rows = instance.get(key);
  if (!Array.isArray(rows)) return undefined;
  return rows.map((row) => (typeof row.toJSON === 'function' ? row.toJSON() : row));
};

/**
 * Serialize a Purchase instance (with includes) to the API shape. Children go
 * through their own toJSON so productName {en,fa,ps} / recordedBy stay intact.
 */
const serializePurchase = (purchase) => {
  if (!purchase) return purchase;
  const json = purchase.toJSON();
  const items = childrenToJson(purchase, 'items');
  const payments = childrenToJson(purchase, 'payments');
  if (items) json.items = items;
  if (payments) json.payments = payments;
  return toApi(json);
};

const loadPurchase = (id, { supplierAttributes = null, transaction } = {}) => {
  const { Purchase } = getModels();
  return Purchase.findByPk(id, {
    include: buildPurchaseIncludes(supplierAttributes),
    transaction,
  });
};

const buildPurchaseItems = async (rawItems, transaction) => {
  const { Product } = getModels();

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError('Purchase must include at least one item.', 400);
  }

  // Batch-load products referenced by structurally valid lines
  const candidateIds = [
    ...new Set(
      rawItems
        .filter((raw) => raw && isValidObjectId(raw.productId))
        .map((raw) => String(raw.productId).trim())
    ),
  ];
  const products = candidateIds.length
    ? await Product.findAll({
        where: { id: { [Op.in]: candidateIds } },
        transaction,
      })
    : [];
  const productMap = new Map(products.map((p) => [String(p.id), p]));

  const lines = [];
  for (const raw of rawItems) {
    if (!raw || !isValidObjectId(raw.productId)) {
      throw new AppError('Each item needs a valid productId.', 400);
    }
    const quantity = Number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new AppError('Each quantity must be a whole number of at least 1.', 400);
    }
    const unitCost = roundMoney(raw.unitCost);
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      throw new AppError('Each unit cost must be a non-negative number.', 400);
    }

    const product = productMap.get(String(raw.productId).trim());
    if (!product) {
      throw new AppError(`Product ${raw.productId} was not found.`, 404);
    }
    if (!product.isActive) {
      throw new AppError(`"${product.nameEn}" is inactive and cannot be purchased.`, 409);
    }

    lines.push({
      productId: product.id,
      productNameEn: product.nameEn,
      productNameFa: product.nameFa || '',
      productNamePs: product.namePs || '',
      barcode: product.barcode || null,
      unit: product.unit,
      quantity,
      unitCost,
      lineTotal: roundMoney(unitCost * quantity),
    });
  }

  return lines;
};

const computePurchaseTotals = (items, discountAmountInput = 0) => {
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const discountAmount = roundMoney(discountAmountInput || 0);
  if (discountAmount < 0) {
    throw new AppError('Discount cannot be negative.', 400);
  }
  if (discountAmount > subtotal) {
    throw new AppError('Discount cannot exceed the subtotal.', 400);
  }
  const total = roundMoney(Math.max(0, subtotal - discountAmount));
  return { subtotal, discountAmount, total };
};

const sumQuantity = (items) =>
  items.reduce((sum, item) => sum + Number(item.quantity), 0);

const getPurchases = asyncHandler(async (req, res) => {
  const { Purchase } = getModels();
  const where = {};

  if (req.query.status) {
    where.status = String(req.query.status);
  }
  if (req.query.paymentStatus) {
    where.paymentStatus = String(req.query.paymentStatus);
  }
  if (req.query.supplier) {
    assertValidObjectId(req.query.supplier, 'supplier ID');
    where.supplierId = String(req.query.supplier).trim();
  }
  if (req.query.search && String(req.query.search).trim()) {
    const term = escapeLike(String(req.query.search).trim());
    where.purchaseNumber = { [Op.iLike]: `%${term}%` };
  }
  if (req.query.from || req.query.to) {
    const purchaseDate = {};
    if (req.query.from) {
      const from = new Date(req.query.from);
      if (Number.isNaN(from.getTime())) throw new AppError('Invalid from date.', 400);
      purchaseDate[Op.gte] = from;
    }
    if (req.query.to) {
      const to = new Date(req.query.to);
      if (Number.isNaN(to.getTime())) throw new AppError('Invalid to date.', 400);
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) {
        to.setHours(23, 59, 59, 999);
      }
      purchaseDate[Op.lte] = to;
    }
    where.purchaseDate = purchaseDate;
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const [purchases, total] = await Promise.all([
    Purchase.findAll({
      where,
      include: buildPurchaseIncludes(['id', 'name', 'phone', 'isActive']),
      order: [
        ['purchaseDate', 'DESC'],
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      offset,
      limit,
    }),
    Purchase.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Purchases retrieved successfully',
    data: purchases.map(serializePurchase),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

const getPurchaseById = asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, 'purchase ID');
  const purchase = await loadPurchase(req.params.id, {
    supplierAttributes: ['id', 'name', 'phone', 'email', 'address', 'isActive'],
  });
  if (!purchase) throw new AppError('Purchase not found', 404);

  return sendSuccess(res, {
    message: 'Purchase retrieved successfully',
    data: serializePurchase(purchase),
  });
});

const createPurchase = asyncHandler(async (req, res) => {
  const { Purchase, PurchaseItem, PurchasePayment, Supplier, sequelize } =
    getModels();

  assertValidObjectId(req.body.supplierId, 'supplier ID');

  const purchaseId = await sequelize.transaction(async (transaction) => {
    const supplier = await Supplier.findByPk(String(req.body.supplierId).trim(), {
      transaction,
    });
    if (!supplier) throw new AppError('Supplier not found', 404);
    if (!supplier.isActive) {
      throw new AppError('Cannot create a purchase for an inactive supplier.', 409);
    }

    const items = await buildPurchaseItems(req.body.items, transaction);
    const totals = computePurchaseTotals(items, req.body.discountAmount);

    let purchaseDate = new Date();
    if (req.body.purchaseDate) {
      purchaseDate = new Date(req.body.purchaseDate);
      if (Number.isNaN(purchaseDate.getTime())) {
        throw new AppError('Invalid purchase date.', 400);
      }
    }

    const initialPaid = roundMoney(req.body.amountPaid || 0);
    if (initialPaid < 0 || initialPaid > totals.total) {
      throw new AppError(
        'Initial amount paid must be between 0 and the purchase total.',
        400
      );
    }

    const purchaseNumber = await generatePurchaseNumber(transaction);
    const purchase = await Purchase.create(
      {
        purchaseNumber,
        supplierId: supplier.id,
        supplierName: supplier.name,
        purchaseDate,
        itemCount: sumQuantity(items),
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        total: totals.total,
        amountPaid: initialPaid,
        outstandingBalance: roundMoney(totals.total - initialPaid),
        paymentStatus: derivePaymentStatus(totals.total, initialPaid),
        status: 'draft',
        notes: typeof req.body.notes === 'string' ? req.body.notes.trim() : '',
        createdById: req.user.id,
        createdByName: req.user.fullName,
      },
      { transaction }
    );

    await PurchaseItem.bulkCreate(
      items.map((item) => ({ ...item, purchaseId: purchase.id })),
      { transaction }
    );

    if (initialPaid > 0) {
      await PurchasePayment.create(
        {
          purchaseId: purchase.id,
          amount: initialPaid,
          note: 'Initial payment recorded with purchase draft',
          recordedById: req.user.id,
          recordedByName: req.user.fullName,
          paidAt: new Date(),
        },
        { transaction }
      );
    }

    return purchase.id;
  });

  const purchase = await loadPurchase(purchaseId);

  await writeAudit({
    req,
    action: 'CREATE',
    module: 'purchases',
    recordId: purchase?.id ?? purchaseId,
    recordRef: purchase?.purchaseNumber,
    description: `Created purchase draft ${purchase?.purchaseNumber || purchaseId}`,
    newValues: {
      purchaseNumber: purchase?.purchaseNumber,
      supplierName: purchase?.supplierName,
      total: purchase?.total,
      status: purchase?.status,
    },
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Purchase draft created successfully (stock not changed yet)',
    data: serializePurchase(purchase),
  });
});

const updatePurchase = asyncHandler(async (req, res) => {
  const { Purchase, PurchaseItem, Supplier, sequelize } = getModels();

  assertValidObjectId(req.params.id, 'purchase ID');

  await sequelize.transaction(async (transaction) => {
    const purchase = await Purchase.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!purchase) throw new AppError('Purchase not found', 404);
    if (purchase.status !== 'draft') {
      throw new AppError('Only draft purchases can be edited.', 409);
    }

    const updates = {};

    if (req.body.supplierId) {
      assertValidObjectId(req.body.supplierId, 'supplier ID');
      const supplier = await Supplier.findByPk(String(req.body.supplierId).trim(), {
        transaction,
      });
      if (!supplier) throw new AppError('Supplier not found', 404);
      if (!supplier.isActive) {
        throw new AppError('Cannot assign an inactive supplier.', 409);
      }
      updates.supplierId = supplier.id;
      updates.supplierName = supplier.name;
    }

    let newItems = null;
    let total = purchase.total;

    if (req.body.items) {
      newItems = await buildPurchaseItems(req.body.items, transaction);
      const totals = computePurchaseTotals(
        newItems,
        req.body.discountAmount ?? purchase.discountAmount
      );
      updates.itemCount = sumQuantity(newItems);
      updates.subtotal = totals.subtotal;
      updates.discountAmount = totals.discountAmount;
      updates.total = totals.total;
      total = totals.total;
    } else if (req.body.discountAmount !== undefined) {
      const currentItems = await PurchaseItem.findAll({
        where: { purchaseId: purchase.id },
        transaction,
      });
      const totals = computePurchaseTotals(
        currentItems.map((item) => ({ lineTotal: item.lineTotal })),
        req.body.discountAmount
      );
      updates.subtotal = totals.subtotal;
      updates.discountAmount = totals.discountAmount;
      updates.total = totals.total;
      total = totals.total;
    }

    if (req.body.purchaseDate) {
      const purchaseDate = new Date(req.body.purchaseDate);
      if (Number.isNaN(purchaseDate.getTime())) {
        throw new AppError('Invalid purchase date.', 400);
      }
      updates.purchaseDate = purchaseDate;
    }

    if (req.body.notes !== undefined) {
      updates.notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';
    }

    // Keep payment fields consistent after total changes
    if (purchase.amountPaid > total) {
      throw new AppError(
        'Amount already paid exceeds the new purchase total. Adjust payments before saving.',
        409
      );
    }
    updates.outstandingBalance = roundMoney(total - purchase.amountPaid);
    updates.paymentStatus = derivePaymentStatus(total, purchase.amountPaid);

    if (newItems) {
      await PurchaseItem.destroy({
        where: { purchaseId: purchase.id },
        transaction,
      });
      await PurchaseItem.bulkCreate(
        newItems.map((item) => ({ ...item, purchaseId: purchase.id })),
        { transaction }
      );
    }

    await purchase.update(updates, { transaction });
  });

  const purchase = await loadPurchase(req.params.id);

  await writeAudit({
    req,
    action: 'UPDATE',
    module: 'purchases',
    recordId: purchase?.id ?? req.params.id,
    recordRef: purchase?.purchaseNumber,
    description: `Updated purchase draft ${purchase?.purchaseNumber || req.params.id}`,
    newValues: {
      purchaseNumber: purchase?.purchaseNumber,
      total: purchase?.total,
      status: purchase?.status,
      itemCount: purchase?.itemCount,
    },
  });

  return sendSuccess(res, {
    message: 'Purchase draft updated successfully',
    data: serializePurchase(purchase),
  });
});

/**
 * Receive purchase: increase stock + inventory movements.
 * Atomic status flip draft -> received (UPDATE ... WHERE status='draft') prevents
 * double receive; everything runs in one transaction so a failure rolls back both
 * the status flip and any stock already applied.
 */
const receivePurchase = asyncHandler(async (req, res) => {
  const { Purchase, PurchaseItem, sequelize } = getModels();

  assertValidObjectId(req.params.id, 'purchase ID');

  await sequelize.transaction(async (transaction) => {
    const [affected] = await Purchase.update(
      {
        status: 'received',
        receivedAt: new Date(),
        receivedById: req.user.id,
        receivedByName: req.user.fullName,
      },
      {
        where: { id: req.params.id, status: 'draft' },
        transaction,
      }
    );

    if (!affected) {
      const current = await Purchase.findByPk(req.params.id, { transaction });
      if (!current) throw new AppError('Purchase not found', 404);
      if (current.status === 'received') {
        throw new AppError(
          'This purchase was already received. Stock was not changed again.',
          409
        );
      }
      if (current.status === 'cancelled') {
        throw new AppError('Cannot receive a cancelled purchase.', 409);
      }
      throw new AppError('Purchase is not eligible to be received.', 409);
    }

    const locked = await Purchase.findByPk(req.params.id, { transaction });
    const items = await PurchaseItem.findAll({
      where: { purchaseId: locked.id },
      order: [['id', 'ASC']],
      transaction,
    });

    // One stock change per product (operationKey is unique per purchase+product)
    const qtyByProduct = new Map();
    for (const item of items) {
      const key = String(item.productId);
      qtyByProduct.set(key, (qtyByProduct.get(key) || 0) + item.quantity);
    }

    for (const [productId, quantity] of qtyByProduct.entries()) {
      await applyStockChange({
        productId,
        quantityChange: quantity,
        type: 'purchase_receipt',
        operationKey: `purchase:${locked.id}:${productId}`,
        reason: `Purchase ${locked.purchaseNumber} received`,
        purchaseId: locked.id,
        user: req.user,
        requireActive: true,
        transaction,
      });
    }
  });

  const purchase = await loadPurchase(req.params.id, {
    supplierAttributes: ['id', 'name', 'phone'],
  });

  await writeAudit({
    req,
    action: 'RECEIVE',
    module: 'purchases',
    recordId: purchase?.id ?? req.params.id,
    recordRef: purchase?.purchaseNumber,
    description: `Received purchase ${purchase?.purchaseNumber || req.params.id} (stock updated)`,
    previousValues: { status: 'draft' },
    newValues: { status: purchase?.status, receivedAt: purchase?.receivedAt },
  });

  return sendSuccess(res, {
    message: 'Purchase received and stock updated successfully',
    data: serializePurchase(purchase),
  });
});

const cancelPurchase = asyncHandler(async (req, res) => {
  const { Purchase, sequelize } = getModels();

  assertValidObjectId(req.params.id, 'purchase ID');

  await sequelize.transaction(async (transaction) => {
    const [affected] = await Purchase.update(
      {
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelledByName: req.user.fullName,
      },
      {
        where: { id: req.params.id, status: 'draft' },
        transaction,
      }
    );

    if (!affected) {
      const current = await Purchase.findByPk(req.params.id, { transaction });
      if (!current) throw new AppError('Purchase not found', 404);
      if (current.status === 'received') {
        throw new AppError(
          'Received purchases cannot be cancelled here. Use a controlled correction workflow instead.',
          409
        );
      }
      if (current.status === 'cancelled') {
        throw new AppError('Purchase is already cancelled.', 409);
      }
      throw new AppError('Purchase cannot be cancelled.', 409);
    }
  });

  const purchase = await loadPurchase(req.params.id);

  await writeAudit({
    req,
    action: 'UPDATE',
    module: 'purchases',
    recordId: purchase?.id ?? req.params.id,
    recordRef: purchase?.purchaseNumber,
    description: `Cancelled purchase ${purchase?.purchaseNumber || req.params.id}`,
    previousValues: { status: 'draft' },
    newValues: { status: purchase?.status, cancelledAt: purchase?.cancelledAt },
  });

  return sendSuccess(res, {
    message: 'Purchase cancelled successfully (stock unchanged)',
    data: serializePurchase(purchase),
  });
});

/**
 * Record a payment against a purchase (supplier balance scope for Phase 5).
 * Allowed for draft or received; not for cancelled.
 */
const addPurchasePayment = asyncHandler(async (req, res) => {
  const { Purchase, PurchasePayment, sequelize } = getModels();

  assertValidObjectId(req.params.id, 'purchase ID');
  const amount = roundMoney(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError('Payment amount must be greater than zero.', 400);
  }

  await sequelize.transaction(async (transaction) => {
    // Row lock serializes concurrent payments against the same purchase
    const purchase = await Purchase.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!purchase) throw new AppError('Purchase not found', 404);
    if (purchase.status === 'cancelled') {
      throw new AppError('Cannot record payment on a cancelled purchase.', 409);
    }

    const outstanding = roundMoney(purchase.total - purchase.amountPaid);
    if (amount > outstanding + 0.001) {
      throw new AppError(
        `Payment exceeds outstanding balance of ${outstanding} AFN.`,
        400
      );
    }

    await PurchasePayment.create(
      {
        purchaseId: purchase.id,
        amount,
        note: typeof req.body.note === 'string' ? req.body.note.trim() : '',
        recordedById: req.user.id,
        recordedByName: req.user.fullName,
        paidAt: new Date(),
      },
      { transaction }
    );

    const newAmountPaid = roundMoney(purchase.amountPaid + amount);
    await purchase.update(
      {
        amountPaid: newAmountPaid,
        outstandingBalance: roundMoney(purchase.total - newAmountPaid),
        paymentStatus: derivePaymentStatus(purchase.total, newAmountPaid),
      },
      { transaction }
    );
  });

  const purchase = await loadPurchase(req.params.id);

  await writeAudit({
    req,
    action: 'PAY',
    module: 'purchases',
    recordId: purchase?.id ?? req.params.id,
    recordRef: purchase?.purchaseNumber,
    description: `Purchase payment of ${amount} AFN on ${
      purchase?.purchaseNumber || req.params.id
    }`,
    newValues: {
      amount,
      amountPaid: purchase?.amountPaid,
      outstandingBalance: purchase?.outstandingBalance,
      paymentStatus: purchase?.paymentStatus,
    },
  });

  return sendSuccess(res, {
    message: 'Purchase payment recorded successfully',
    data: serializePurchase(purchase),
  });
});

module.exports = {
  getPurchases,
  getPurchaseById,
  createPurchase,
  updatePurchase,
  receivePurchase,
  cancelPurchase,
  addPurchasePayment,
};
