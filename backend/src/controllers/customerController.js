const { Op } = require('sequelize');
const { getModels } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { assertValidObjectId, escapeLike } = require('../utils/validators');
const { roundMoney } = require('../utils/money');
const { deriveCreditStatus } = require('../utils/creditStatus');
const { toApi } = require('../utils/toApi');
const { writeAudit } = require('../services/auditService');

const REPAYMENT_METHODS = Object.freeze(['cash', 'card', 'other']);

const normalizePhone = (value) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

const isUniqueConstraintError = (error) =>
  error && error.name === 'SequelizeUniqueConstraintError';

const buildCustomerPayload = (body, mode) => {
  const errors = [];
  const payload = {};

  if (mode === 'create' || body.fullName !== undefined) {
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (!fullName) errors.push('Full name is required');
    else if (fullName.length > 120) errors.push('Full name cannot exceed 120 characters');
    else payload.fullName = fullName;
  }

  if (mode === 'create' || body.phone !== undefined) {
    const phone = normalizePhone(body.phone);
    if (!phone) errors.push('Phone number is required');
    else if (phone.length < 7) errors.push('Phone number looks too short');
    else if (phone.length > 40) errors.push('Phone cannot exceed 40 characters');
    else payload.phone = phone;
  }

  if (body.address !== undefined || mode === 'create') {
    payload.address =
      typeof body.address === 'string' ? body.address.trim().slice(0, 300) : '';
  }

  if (body.notes !== undefined || mode === 'create') {
    payload.notes =
      typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : '';
  }

  if (body.isActive !== undefined) {
    payload.isActive = Boolean(body.isActive);
  } else if (mode === 'create') {
    payload.isActive = true;
  }

  if (errors.length) {
    throw new AppError(errors.join('. '), 400);
  }

  return payload;
};

/**
 * Plain (getter-applied) objects from Sequelize instances.
 */
const toPlain = (rows) => rows.map((row) => row.get({ plain: true }));

/**
 * Recompute creditStatus for credit sales and persist any change.
 * Works on Sequelize instances or plain objects (mutated in place).
 */
const refreshCreditStatuses = async (sales) => {
  const { Sale } = getModels();
  const now = new Date();
  const updates = [];
  for (const sale of sales) {
    if (sale.paymentMethod !== 'credit') continue;
    const next = deriveCreditStatus({
      total: sale.total,
      amountPaid: sale.amountPaid,
      outstandingBalance: sale.outstandingBalance,
      dueDate: sale.dueDate,
      now,
    });
    if (sale.creditStatus !== next) {
      sale.creditStatus = next;
      updates.push(
        Sale.update({ creditStatus: next }, { where: { id: sale.id } })
      );
    }
  }
  if (updates.length) await Promise.all(updates);
};

const buildCustomerSearchFilter = (search) => {
  const term = escapeLike(String(search).trim());
  const like = { [Op.iLike]: `%${term}%` };
  return { [Op.or]: [{ fullName: like }, { phone: like }] };
};

const childrenToJson = (instance, key) => {
  const rows = instance.get(key);
  if (!Array.isArray(rows)) return undefined;
  return rows.map((row) => (typeof row.toJSON === 'function' ? row.toJSON() : row));
};

/**
 * GET /api/customers
 */
const getCustomers = asyncHandler(async (req, res) => {
  const { Customer } = getModels();

  const conditions = [];
  if (req.query.isActive === 'true' || req.query.isActive === 'false') {
    conditions.push({ isActive: req.query.isActive === 'true' });
  }
  if (req.query.search && String(req.query.search).trim()) {
    conditions.push(buildCustomerSearchFilter(req.query.search));
  }
  if (req.query.hasDebt === 'true') {
    conditions.push({ outstandingBalance: { [Op.gt]: 0 } });
  }
  const where = conditions.length ? { [Op.and]: conditions } : {};

  const wantAll = req.query.all === 'true';
  if (wantAll) {
    const customers = await Customer.findAll({
      where,
      order: [['fullName', 'ASC']],
    });
    return sendSuccess(res, {
      message: 'Customers retrieved successfully',
      data: toApi(customers),
      meta: { total: customers.length },
    });
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const [customers, total] = await Promise.all([
    Customer.findAll({
      where,
      order: [
        ['outstandingBalance', 'DESC'],
        ['fullName', 'ASC'],
      ],
      offset,
      limit,
    }),
    Customer.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Customers retrieved successfully',
    data: toApi(customers),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * GET /api/customers/credit-summary
 * Aggregate cards for the Customer Credit page.
 */
const getCreditSummary = asyncHandler(async (req, res) => {
  const { Sale } = getModels();
  const now = new Date();

  const openSales = await Sale.findAll({
    where: {
      paymentMethod: 'credit',
      status: 'completed',
      outstandingBalance: { [Op.gt]: 0 },
    },
    attributes: [
      'id',
      'customerId',
      'paymentMethod',
      'amountPaid',
      'total',
      'outstandingBalance',
      'dueDate',
      'creditStatus',
      'soldAt',
    ],
  });

  await refreshCreditStatuses(openSales);

  const refreshed = toPlain(
    await Sale.findAll({
      where: {
        paymentMethod: 'credit',
        status: 'completed',
      },
      attributes: [
        'id',
        'customerId',
        'paymentMethod',
        'amountPaid',
        'total',
        'outstandingBalance',
        'dueDate',
        'creditStatus',
        'soldAt',
      ],
    })
  );

  let totalOutstanding = 0;
  let totalCreditSales = 0;
  let totalCollected = 0;
  const unpaidCustomers = new Set();
  const partialCustomers = new Set();
  const overdueCustomers = new Set();

  for (const sale of refreshed) {
    totalCreditSales = roundMoney(totalCreditSales + sale.total);
    totalCollected = roundMoney(totalCollected + sale.amountPaid);
    totalOutstanding = roundMoney(totalOutstanding + (sale.outstandingBalance || 0));

    const status = deriveCreditStatus({
      total: sale.total,
      amountPaid: sale.amountPaid,
      outstandingBalance: sale.outstandingBalance,
      dueDate: sale.dueDate,
      now,
    });

    const customerId = sale.customerId != null ? String(sale.customerId) : null;
    if (!customerId || (sale.outstandingBalance || 0) <= 0) continue;

    if (status === 'overdue') overdueCustomers.add(customerId);
    else if (status === 'unpaid') unpaidCustomers.add(customerId);
    else if (status === 'partial') partialCustomers.add(customerId);
  }

  return sendSuccess(res, {
    message: 'Customer credit summary retrieved successfully',
    data: {
      totalOutstandingDebt: totalOutstanding,
      totalCreditSales,
      totalAmountCollected: totalCollected,
      unpaidCustomers: unpaidCustomers.size,
      partiallyPaidCustomers: partialCustomers.size,
      overdueAccounts: overdueCustomers.size,
    },
  });
});

/**
 * GET /api/customers/credit-ledger
 * Table rows for customer credit with computed status.
 */
const getCreditLedger = asyncHandler(async (req, res) => {
  const { Customer, Sale } = getModels();
  const now = new Date();

  const conditions = [];
  if (req.query.search && String(req.query.search).trim()) {
    conditions.push(buildCustomerSearchFilter(req.query.search));
  }
  if (req.query.isActive === 'true' || req.query.isActive === 'false') {
    conditions.push({ isActive: req.query.isActive === 'true' });
  }
  const where = conditions.length ? { [Op.and]: conditions } : {};

  const customers = toPlain(
    await Customer.findAll({
      where,
      order: [
        ['outstandingBalance', 'DESC'],
        ['fullName', 'ASC'],
      ],
    })
  );

  const customerIds = customers.map((c) => c.id);
  const openSales = customerIds.length
    ? await Sale.findAll({
        where: {
          customerId: { [Op.in]: customerIds },
          paymentMethod: 'credit',
          status: 'completed',
        },
        attributes: [
          'id',
          'customerId',
          'paymentMethod',
          'outstandingBalance',
          'dueDate',
          'amountPaid',
          'total',
          'creditStatus',
          'soldAt',
        ],
      })
    : [];

  await refreshCreditStatuses(openSales);

  const byCustomer = new Map();
  for (const sale of toPlain(openSales)) {
    const key = String(sale.customerId);
    if (!byCustomer.has(key)) {
      byCustomer.set(key, {
        outstanding: 0,
        totalCredit: 0,
        amountPaid: 0,
        lastPaymentAt: null,
        nearestDue: null,
        statuses: [],
      });
    }
    const row = byCustomer.get(key);
    row.outstanding = roundMoney(row.outstanding + (sale.outstandingBalance || 0));
    row.totalCredit = roundMoney(row.totalCredit + sale.total);
    row.amountPaid = roundMoney(row.amountPaid + sale.amountPaid);
    const status = deriveCreditStatus({
      total: sale.total,
      amountPaid: sale.amountPaid,
      outstandingBalance: sale.outstandingBalance,
      dueDate: sale.dueDate,
      now,
    });
    if ((sale.outstandingBalance || 0) > 0) {
      row.statuses.push(status);
      if (sale.dueDate) {
        if (!row.nearestDue || new Date(sale.dueDate) < new Date(row.nearestDue)) {
          row.nearestDue = sale.dueDate;
        }
      }
    }
  }

  // Last payment from customer row (maintained on repayments)
  let rows = customers.map((customer) => {
    const agg = byCustomer.get(String(customer.id)) || {
      outstanding: customer.outstandingBalance || 0,
      totalCredit: customer.totalCreditPurchases || 0,
      amountPaid: customer.totalAmountPaid || 0,
      nearestDue: null,
      statuses: [],
    };

    let paymentStatus = 'paid';
    if (agg.outstanding > 0) {
      if (agg.statuses.includes('overdue')) paymentStatus = 'overdue';
      else if (agg.statuses.includes('partial') || agg.amountPaid > 0) {
        paymentStatus = 'partial';
      } else paymentStatus = 'unpaid';
    }

    return {
      _id: String(customer.id),
      fullName: customer.fullName,
      phone: customer.phone,
      isActive: customer.isActive,
      totalCredit: roundMoney(agg.totalCredit || customer.totalCreditPurchases || 0),
      amountPaid: roundMoney(agg.amountPaid || customer.totalAmountPaid || 0),
      outstandingBalance: roundMoney(
        agg.outstanding || customer.outstandingBalance || 0
      ),
      lastPaymentDate: customer.lastPaymentAt,
      dueDate: agg.nearestDue,
      paymentStatus,
    };
  });

  if (req.query.status) {
    rows = rows.filter((row) => row.paymentStatus === req.query.status);
  }
  if (req.query.hasDebt === 'true') {
    rows = rows.filter((row) => row.outstandingBalance > 0);
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const total = rows.length;
  const start = (page - 1) * limit;
  const pageRows = rows.slice(start, start + limit);

  return sendSuccess(res, {
    message: 'Customer credit ledger retrieved successfully',
    data: pageRows,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * GET /api/customers/:id
 */
const getCustomerById = asyncHandler(async (req, res) => {
  const { Customer, Sale, SaleItem, SalePayment, User } = getModels();

  assertValidObjectId(req.params.id, 'customer ID');
  const customer = await Customer.findByPk(req.params.id);
  if (!customer) throw new AppError('Customer not found', 404);

  const sales = await Sale.findAll({
    where: {
      customerId: customer.id,
      paymentMethod: 'credit',
      status: 'completed',
    },
    include: [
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
    ],
    order: [
      ['soldAt', 'DESC'],
      ['id', 'DESC'],
    ],
  });

  await refreshCreditStatuses(sales);

  const now = new Date();
  const salesWithStatus = sales.map((saleInstance) => {
    const json = saleInstance.toJSON();
    const items = childrenToJson(saleInstance, 'items');
    const payments = childrenToJson(saleInstance, 'payments');
    if (items) json.items = items;
    if (payments) json.payments = payments;
    const sale = toApi(json);
    return {
      ...sale,
      creditStatus: deriveCreditStatus({
        total: saleInstance.total,
        amountPaid: saleInstance.amountPaid,
        outstandingBalance: saleInstance.outstandingBalance,
        dueDate: saleInstance.dueDate,
        now,
      }),
    };
  });

  const repayments = [];
  for (const sale of salesWithStatus) {
    for (const payment of sale.payments || []) {
      repayments.push({
        ...payment,
        saleId: sale._id,
        saleNumber: sale.saleNumber,
      });
    }
  }
  repayments.sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));

  return sendSuccess(res, {
    message: 'Customer retrieved successfully',
    data: {
      ...toApi(customer),
      creditSales: salesWithStatus,
      repayments,
    },
  });
});

/**
 * POST /api/customers
 */
const createCustomer = asyncHandler(async (req, res) => {
  const { Customer } = getModels();
  const payload = buildCustomerPayload(req.body, 'create');

  let customer;
  try {
    customer = await Customer.create(payload);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        'A customer with this phone number already exists.',
        409
      );
    }
    throw error;
  }

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Customer created successfully',
    data: toApi(customer),
  });
});

/**
 * PUT /api/customers/:id
 */
const updateCustomer = asyncHandler(async (req, res) => {
  const { Customer } = getModels();

  assertValidObjectId(req.params.id, 'customer ID');
  const customer = await Customer.findByPk(req.params.id);
  if (!customer) throw new AppError('Customer not found', 404);

  const payload = buildCustomerPayload(req.body, 'update');
  const updates = {};
  if (payload.fullName !== undefined) updates.fullName = payload.fullName;
  if (payload.phone !== undefined) updates.phone = payload.phone;
  if (payload.address !== undefined) updates.address = payload.address;
  if (payload.notes !== undefined) updates.notes = payload.notes;
  if (payload.isActive !== undefined) updates.isActive = payload.isActive;

  try {
    await customer.update(updates);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        'A customer with this phone number already exists.',
        409
      );
    }
    throw error;
  }

  return sendSuccess(res, {
    message: 'Customer updated successfully',
    data: toApi(customer),
  });
});

/**
 * POST /api/customers/:id/payments
 * Apply one repayment across this customer's open credit sales.
 * The selected sale is paid first. Any remainder pays the other open sales,
 * oldest first, up to the customer's full outstanding balance.
 */
const recordCustomerPayment = asyncHandler(async (req, res) => {
  const { Customer, Sale, SalePayment, sequelize } = getModels();

  assertValidObjectId(req.params.id, 'customer ID');

  const amount = roundMoney(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError('Payment amount must be greater than zero.', 400);
  }

  const method =
    typeof req.body.method === 'string' ? req.body.method.trim() : 'cash';
  if (!REPAYMENT_METHODS.includes(method)) {
    throw new AppError(
      `Payment method must be one of: ${REPAYMENT_METHODS.join(', ')}.`,
      400
    );
  }

  const idempotencyKey =
    typeof req.body.idempotencyKey === 'string'
      ? req.body.idempotencyKey.trim()
      : '';
  if (!idempotencyKey || idempotencyKey.length < 8) {
    throw new AppError(
      'A unique idempotencyKey (min 8 characters) is required to prevent duplicate payments.',
      400
    );
  }

  const preferredSaleId =
    req.body.saleId != null && String(req.body.saleId).trim()
      ? String(req.body.saleId).trim()
      : null;
  const note =
    typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 300) : '';

  const applied = await sequelize.transaction(async (transaction) => {
    const customer = await Customer.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!customer) throw new AppError('Customer not found', 404);

    const sales = await Sale.findAll({
      where: {
        customerId: customer.id,
        paymentMethod: 'credit',
        status: 'completed',
        outstandingBalance: { [Op.gt]: 0 },
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    const ordered = [...sales].sort((a, b) => {
      if (preferredSaleId) {
        if (String(a.id) === preferredSaleId) return -1;
        if (String(b.id) === preferredSaleId) return 1;
      }
      const aTime = new Date(a.soldAt).getTime();
      const bTime = new Date(b.soldAt).getTime();
      if (aTime !== bTime) return aTime - bTime;
      return Number(a.id) - Number(b.id);
    });

    const totalOutstanding = roundMoney(
      ordered.reduce((sum, sale) => sum + Number(sale.outstandingBalance || 0), 0)
    );
    if (totalOutstanding <= 0.001) {
      throw new AppError('This customer has no open credit balance.', 409);
    }
    if (amount > totalOutstanding + 0.001) {
      throw new AppError(
        `Payment exceeds outstanding balance of ${totalOutstanding} AFN.`,
        400
      );
    }

    let remaining = amount;
    let newlyApplied = 0;
    const portions = [];
    const paidAt = new Date();

    for (const sale of ordered) {
      if (remaining <= 0.001) break;
      const saleKey = `${idempotencyKey}:${sale.id}`;
      const existing = await SalePayment.findOne({
        where: { saleId: sale.id, idempotencyKey: saleKey },
        transaction,
      });
      if (existing) {
        remaining = roundMoney(remaining - Number(existing.amount));
        continue;
      }

      const portion = roundMoney(
        Math.min(remaining, Number(sale.outstandingBalance || 0))
      );
      if (portion <= 0.001) continue;

      await SalePayment.create(
        {
          saleId: sale.id,
          amount: portion,
          method,
          note,
          idempotencyKey: saleKey,
          recordedById: req.user.id,
          recordedByName: req.user.fullName,
          paidAt,
        },
        { transaction }
      );

      const newAmountPaid = roundMoney(Number(sale.amountPaid) + portion);
      const newOutstanding = roundMoney(Number(sale.total) - newAmountPaid);
      await sale.update(
        {
          amountPaid: newAmountPaid,
          outstandingBalance: newOutstanding,
          creditStatus: deriveCreditStatus({
            total: sale.total,
            amountPaid: newAmountPaid,
            outstandingBalance: newOutstanding,
            dueDate: sale.dueDate,
            now: paidAt,
          }),
        },
        { transaction }
      );

      portions.push({
        saleId: String(sale.id),
        saleNumber: sale.saleNumber,
        amount: portion,
      });
      newlyApplied = roundMoney(newlyApplied + portion);
      remaining = roundMoney(remaining - portion);
    }

    if (newlyApplied > 0) {
      await customer.update(
        {
          totalAmountPaid: roundMoney(
            Number(customer.totalAmountPaid) + newlyApplied
          ),
          outstandingBalance: roundMoney(
            Math.max(0, Number(customer.outstandingBalance) - newlyApplied)
          ),
          lastPaymentAt: paidAt,
        },
        { transaction }
      );
    }

    return { portions, newlyApplied, totalOutstanding };
  });

  if (applied.newlyApplied <= 0) {
    return sendSuccess(res, {
      message: 'Payment already recorded for this idempotency key',
      data: applied,
    });
  }

  await writeAudit({
    req,
    action: 'PAY',
    module: 'customers',
    recordId: req.params.id,
    description: `Credit repayment of ${applied.newlyApplied} AFN across ${applied.portions.length} sale(s)`,
    newValues: applied,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Credit repayment recorded successfully',
    data: applied,
  });
});

/**
 * PATCH /api/customers/:id/status
 */
const updateCustomerStatus = asyncHandler(async (req, res) => {
  const { Customer } = getModels();

  assertValidObjectId(req.params.id, 'customer ID');
  if (typeof req.body.isActive !== 'boolean') {
    throw new AppError('isActive must be a boolean', 400);
  }
  const customer = await Customer.findByPk(req.params.id);
  if (!customer) throw new AppError('Customer not found', 404);
  await customer.update({ isActive: req.body.isActive });
  return sendSuccess(res, {
    message: `Customer ${customer.isActive ? 'activated' : 'deactivated'} successfully`,
    data: toApi(customer),
  });
});

module.exports = {
  getCustomers,
  getCreditSummary,
  getCreditLedger,
  getCustomerById,
  createCustomer,
  updateCustomer,
  updateCustomerStatus,
  recordCustomerPayment,
};
