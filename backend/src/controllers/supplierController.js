const { Op } = require('sequelize');
const { getModels } = require('../models');
const { toApi } = require('../utils/toApi');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { assertValidObjectId, escapeLike } = require('../utils/validators');

const buildFilter = (query) => {
  const where = {};
  if (query.isActive === 'true' || query.isActive === 'false') {
    where.isActive = query.isActive === 'true';
  }
  if (query.search && String(query.search).trim()) {
    const like = { [Op.iLike]: `%${escapeLike(String(query.search).trim())}%` };
    where[Op.or] = [{ name: like }, { phone: like }, { contactPerson: like }];
  }
  return where;
};

const getSuppliers = asyncHandler(async (req, res) => {
  const { Supplier } = getModels();
  const where = buildFilter(req.query);
  const wantAll = req.query.all === 'true';

  if (wantAll) {
    const suppliers = await Supplier.findAll({
      where,
      order: [['name', 'ASC']],
    });
    return sendSuccess(res, {
      message: 'Suppliers retrieved successfully',
      data: toApi(suppliers),
      meta: { total: suppliers.length },
    });
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const [suppliers, total] = await Promise.all([
    Supplier.findAll({
      where,
      order: [['name', 'ASC']],
      offset,
      limit,
    }),
    Supplier.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Suppliers retrieved successfully',
    data: toApi(suppliers),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

const getSupplierById = asyncHandler(async (req, res) => {
  const { Supplier, Purchase } = getModels();
  assertValidObjectId(req.params.id, 'supplier ID');
  const supplier = await Supplier.findByPk(req.params.id);
  if (!supplier) throw new AppError('Supplier not found', 404);

  const recentPurchases = await Purchase.findAll({
    where: { supplierId: supplier.id },
    order: [['purchaseDate', 'DESC']],
    limit: 10,
    attributes: [
      'id',
      'purchaseNumber',
      'purchaseDate',
      'total',
      'status',
      'paymentStatus',
      'outstandingBalance',
    ],
  });

  return sendSuccess(res, {
    message: 'Supplier retrieved successfully',
    data: { ...toApi(supplier), recentPurchases: toApi(recentPurchases) },
  });
});

const createSupplier = asyncHandler(async (req, res) => {
  const { Supplier } = getModels();
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name) throw new AppError('Supplier name is required', 400);

  const supplier = await Supplier.create({
    name,
    contactPerson:
      typeof req.body.contactPerson === 'string' ? req.body.contactPerson.trim() : '',
    phone: typeof req.body.phone === 'string' ? req.body.phone.trim() : '',
    email: typeof req.body.email === 'string' ? req.body.email.trim() : '',
    address: typeof req.body.address === 'string' ? req.body.address.trim() : '',
    notes: typeof req.body.notes === 'string' ? req.body.notes.trim() : '',
    isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Supplier created successfully',
    data: toApi(supplier),
  });
});

const updateSupplier = asyncHandler(async (req, res) => {
  const { Supplier } = getModels();
  assertValidObjectId(req.params.id, 'supplier ID');
  const supplier = await Supplier.findByPk(req.params.id);
  if (!supplier) throw new AppError('Supplier not found', 404);

  const updates = {};

  if (req.body.name !== undefined) {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!name) throw new AppError('Supplier name is required', 400);
    updates.name = name;
  }
  if (req.body.contactPerson !== undefined) {
    updates.contactPerson =
      typeof req.body.contactPerson === 'string' ? req.body.contactPerson.trim() : '';
  }
  if (req.body.phone !== undefined) {
    updates.phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
  }
  if (req.body.email !== undefined) {
    updates.email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  }
  if (req.body.address !== undefined) {
    updates.address =
      typeof req.body.address === 'string' ? req.body.address.trim() : '';
  }
  if (req.body.notes !== undefined) {
    updates.notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';
  }
  if (req.body.isActive !== undefined) {
    updates.isActive = Boolean(req.body.isActive);
  }

  await supplier.update(updates);

  return sendSuccess(res, {
    message: 'Supplier updated successfully',
    data: toApi(supplier),
  });
});

const updateSupplierStatus = asyncHandler(async (req, res) => {
  const { Supplier } = getModels();
  assertValidObjectId(req.params.id, 'supplier ID');
  if (typeof req.body.isActive !== 'boolean') {
    throw new AppError('isActive must be a boolean', 400);
  }

  const supplier = await Supplier.findByPk(req.params.id);
  if (!supplier) throw new AppError('Supplier not found', 404);

  await supplier.update({ isActive: req.body.isActive });

  return sendSuccess(res, {
    message: `Supplier ${supplier.isActive ? 'activated' : 'deactivated'} successfully`,
    data: toApi(supplier),
  });
});

module.exports = {
  getSuppliers,
  getSupplierById,
  createSupplier,
  updateSupplier,
  updateSupplierStatus,
};
