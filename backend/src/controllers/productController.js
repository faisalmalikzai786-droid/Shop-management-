const { Op } = require('sequelize');
const { getModels } = require('../models');
const { toApi } = require('../utils/toApi');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const {
  assertValidObjectId,
  parseNonNegativeNumber,
  normalizeBarcode,
  parseOptionalDate,
  escapeLike,
  isValidObjectId,
} = require('../utils/validators');
const { writeAudit, pickFields } = require('../services/auditService');

const PRODUCT_AUDIT_FIELDS = [
  'nameEn',
  'nameFa',
  'namePs',
  'barcode',
  'categoryId',
  'unit',
  'purchasePrice',
  'sellingPrice',
  'minStockThreshold',
  'expiryDate',
  'description',
  'isActive',
  'stockQuantity',
];

const ALLOWED_UNITS = ['pcs', 'kg', 'liter', 'box', 'pack', 'meter', 'other'];

const categoryInclude = () => {
  const { Category } = getModels();
  return [{ model: Category, as: 'category', attributes: ['id', 'name', 'isActive'] }];
};

const findProductWithCategory = (id) => {
  const { Product } = getModels();
  return Product.findByPk(id, { include: categoryInclude() });
};

/**
 * Count historical records that depend on a product identity.
 * Used to block permanent deletion when history must be preserved.
 */
const getProductHistoryCounts = async (productId) => {
  const { SaleItem, PurchaseItem, InventoryMovement } = getModels();
  const [sales, purchases, movements] = await Promise.all([
    SaleItem.count({ where: { productId } }),
    PurchaseItem.count({ where: { productId } }),
    InventoryMovement.count({ where: { productId } }),
  ]);

  return { sales, purchases, movements };
};

/**
 * Validate and normalize product payload for create/update.
 * @param {object} body
 * @param {'create'|'update'} mode
 */
const buildProductPayload = async (body, mode) => {
  const { Category } = getModels();
  const errors = [];
  const payload = {};

  const nameEn =
    typeof body.name?.en === 'string'
      ? body.name.en.trim()
      : typeof body.nameEn === 'string'
        ? body.nameEn.trim()
        : '';

  if (!nameEn) {
    errors.push('English product name is required');
  } else {
    payload.nameEn = nameEn;
    payload.nameFa =
      typeof body.name?.fa === 'string'
        ? body.name.fa.trim()
        : typeof body.nameFa === 'string'
          ? body.nameFa.trim()
          : '';
    payload.namePs =
      typeof body.name?.ps === 'string'
        ? body.name.ps.trim()
        : typeof body.namePs === 'string'
          ? body.namePs.trim()
          : '';
  }

  payload.barcode = normalizeBarcode(body.barcode);

  const categoryInput = body.category !== undefined ? body.category : body.categoryId;

  if (categoryInput !== undefined) {
    if (categoryInput === null || categoryInput === '') {
      payload.categoryId = null;
    } else if (!isValidObjectId(categoryInput)) {
      errors.push('Invalid category ID');
    } else {
      const category = await Category.findByPk(categoryInput);
      if (!category) {
        errors.push('Category not found');
      } else if (!category.isActive && mode === 'create') {
        errors.push('Cannot assign an inactive category to a new product');
      } else {
        payload.categoryId = category.id;
      }
    }
  } else if (mode === 'create') {
    payload.categoryId = null;
  }

  if (body.unit !== undefined || mode === 'create') {
    const unit =
      typeof body.unit === 'string' && body.unit.trim()
        ? body.unit.trim().toLowerCase()
        : 'pcs';
    if (!ALLOWED_UNITS.includes(unit)) {
      errors.push(`Unit must be one of: ${ALLOWED_UNITS.join(', ')}`);
    } else {
      payload.unit = unit;
    }
  }

  const purchase = parseNonNegativeNumber(body.purchasePrice, 'Purchase price');
  if (mode === 'create' || body.purchasePrice !== undefined) {
    if (!purchase.ok) errors.push(purchase.error);
    else payload.purchasePrice = Math.round(purchase.value * 100) / 100;
  }

  const selling = parseNonNegativeNumber(body.sellingPrice, 'Selling price');
  if (mode === 'create' || body.sellingPrice !== undefined) {
    if (!selling.ok) errors.push(selling.error);
    else payload.sellingPrice = Math.round(selling.value * 100) / 100;
  }

  // Stock: settable on create only. Updates belong to inventory (later phase).
  if (mode === 'create') {
    const stock = parseNonNegativeNumber(
      body.stockQuantity !== undefined ? body.stockQuantity : 0,
      'Stock quantity'
    );
    if (!stock.ok) errors.push(stock.error);
    else payload.stockQuantity = stock.value;
  }

  if (mode === 'create' || body.minStockThreshold !== undefined) {
    const minStock = parseNonNegativeNumber(
      body.minStockThreshold !== undefined ? body.minStockThreshold : 0,
      'Minimum stock threshold'
    );
    if (!minStock.ok) errors.push(minStock.error);
    else payload.minStockThreshold = minStock.value;
  }

  if (mode === 'create' || body.expiryDate !== undefined) {
    const expiry = parseOptionalDate(body.expiryDate, 'Expiry date');
    if (!expiry.ok) errors.push(expiry.error);
    else payload.expiryDate = expiry.value;
  }

  if (body.description !== undefined || mode === 'create') {
    payload.description =
      typeof body.description === 'string' ? body.description.trim() : '';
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

const buildProductWhere = (query) => {
  const { sequelize } = getModels();
  const conditions = [];

  if (query.isActive === 'true' || query.isActive === 'false') {
    conditions.push({ isActive: query.isActive === 'true' });
  }

  if (query.category) {
    if (!isValidObjectId(query.category)) {
      throw new AppError('Invalid category filter', 400);
    }
    conditions.push({ categoryId: query.category });
  }

  if (query.lowStock === 'true') {
    conditions.push(
      sequelize.literal('"Product"."stockQuantity" <= "Product"."minStockThreshold"')
    );
  }

  if (query.search && String(query.search).trim()) {
    const like = { [Op.iLike]: `%${escapeLike(String(query.search).trim())}%` };
    conditions.push({
      [Op.or]: [
        { nameEn: like },
        { nameFa: like },
        { namePs: like },
        { barcode: like },
      ],
    });
  }

  return conditions.length ? { [Op.and]: conditions } : {};
};

/**
 * GET /api/products
 * Query: search, category, isActive, lowStock, page, limit
 */
const getProducts = asyncHandler(async (req, res) => {
  const { Product } = getModels();
  const where = buildProductWhere(req.query);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const [products, total] = await Promise.all([
    Product.findAll({
      where,
      include: categoryInclude(),
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      offset,
      limit,
    }),
    Product.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Products retrieved successfully',
    data: toApi(products),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * GET /api/products/:id
 */
const getProductById = asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, 'product ID');

  const product = await findProductWithCategory(req.params.id);

  if (!product) {
    throw new AppError('Product not found', 404);
  }

  return sendSuccess(res, {
    message: 'Product retrieved successfully',
    data: toApi(product),
  });
});

/**
 * POST /api/products
 */
const createProduct = asyncHandler(async (req, res) => {
  const { Product } = getModels();
  const payload = await buildProductPayload(req.body, 'create');
  const product = await Product.create(payload);
  const populated = await findProductWithCategory(product.id);

  await writeAudit({
    req,
    action: 'CREATE',
    module: 'products',
    recordId: product.id,
    recordRef: product.barcode || product.nameEn,
    description: `Created product ${product.nameEn}`,
    newValues: pickFields(product, PRODUCT_AUDIT_FIELDS),
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Product created successfully',
    data: toApi(populated),
  });
});

/**
 * PUT /api/products/:id
 * Note: stockQuantity is intentionally not updated here (inventory phase).
 */
const updateProduct = asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, 'product ID');

  const product = await findProductWithCategory(req.params.id);
  if (!product) {
    throw new AppError('Product not found', 404);
  }

  const payload = await buildProductPayload(req.body, 'update');
  const updates = {};

  if (payload.nameEn !== undefined) {
    updates.nameEn = payload.nameEn;
    updates.nameFa = payload.nameFa;
    updates.namePs = payload.namePs;
  }
  if (payload.barcode !== undefined) updates.barcode = payload.barcode;
  if (payload.categoryId !== undefined) updates.categoryId = payload.categoryId;
  if (payload.unit !== undefined) updates.unit = payload.unit;
  if (payload.purchasePrice !== undefined) {
    updates.purchasePrice = payload.purchasePrice;
  }
  if (payload.sellingPrice !== undefined) {
    updates.sellingPrice = payload.sellingPrice;
  }
  if (payload.minStockThreshold !== undefined) {
    updates.minStockThreshold = payload.minStockThreshold;
  }
  if (payload.expiryDate !== undefined) updates.expiryDate = payload.expiryDate;
  if (payload.description !== undefined) {
    updates.description = payload.description;
  }
  if (payload.isActive !== undefined) updates.isActive = payload.isActive;

  const before = pickFields(product, PRODUCT_AUDIT_FIELDS);
  await product.update(updates);

  const populated = await findProductWithCategory(product.id);
  const priceChanged =
    (updates.purchasePrice !== undefined &&
      Number(before.purchasePrice) !== Number(updates.purchasePrice)) ||
    (updates.sellingPrice !== undefined &&
      Number(before.sellingPrice) !== Number(updates.sellingPrice));

  await writeAudit({
    req,
    action: 'UPDATE',
    module: 'products',
    recordId: product.id,
    recordRef: product.barcode || product.nameEn,
    description: priceChanged
      ? `Updated product ${product.nameEn} (price change)`
      : `Updated product ${product.nameEn}`,
    previousValues: before,
    newValues: pickFields(populated, PRODUCT_AUDIT_FIELDS),
  });

  return sendSuccess(res, {
    message: 'Product updated successfully',
    data: toApi(populated),
  });
});

/**
 * PATCH /api/products/:id/status
 * Soft activate/deactivate. Prefer this when the product has sales,
 * purchases, or inventory history.
 */
const updateProductStatus = asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, 'product ID');

  if (typeof req.body.isActive !== 'boolean') {
    throw new AppError('isActive must be a boolean', 400);
  }

  const product = await findProductWithCategory(req.params.id);
  if (!product) {
    throw new AppError('Product not found', 404);
  }

  const before = { isActive: product.isActive };
  await product.update({ isActive: req.body.isActive });

  const populated = await findProductWithCategory(product.id);

  await writeAudit({
    req,
    action: req.body.isActive ? 'UPDATE' : 'ARCHIVE',
    module: 'products',
    recordId: product.id,
    recordRef: product.barcode || product.nameEn,
    description: `Product ${product.nameEn} ${
      req.body.isActive ? 'activated' : 'deactivated'
    }`,
    previousValues: before,
    newValues: { isActive: product.isActive },
  });

  return sendSuccess(res, {
    message: `Product ${product.isActive ? 'activated' : 'deactivated'} successfully`,
    data: toApi(populated),
  });
});

/**
 * DELETE /api/products/:id
 * Permanent delete only when the product has no sales, purchases,
 * or inventory movements. Otherwise clients must deactivate.
 */
const deleteProduct = asyncHandler(async (req, res) => {
  const { Product } = getModels();
  assertValidObjectId(req.params.id, 'product ID');

  const product = await Product.findByPk(req.params.id);
  if (!product) {
    throw new AppError('Product not found', 404);
  }

  const history = await getProductHistoryCounts(product.id);
  const relatedTotal = history.sales + history.purchases + history.movements;

  if (relatedTotal > 0) {
    throw new AppError(
      `Cannot permanently delete this product because it has related history ` +
        `(sales: ${history.sales}, purchases: ${history.purchases}, inventory movements: ${history.movements}). ` +
        `Deactivate it instead so receipts and reports stay intact.`,
      409
    );
  }

  const deletedId = String(product.id);
  const snapshot = pickFields(product, PRODUCT_AUDIT_FIELDS);
  await product.destroy();

  await writeAudit({
    req,
    action: 'DELETE',
    module: 'products',
    recordId: deletedId,
    recordRef: snapshot?.barcode || snapshot?.nameEn,
    description: `Permanently deleted product ${snapshot?.nameEn || deletedId}`,
    previousValues: snapshot,
  });

  return sendSuccess(res, {
    message: 'Product deleted successfully',
    data: { _id: deletedId },
  });
});

module.exports = {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  updateProductStatus,
  deleteProduct,
  ALLOWED_UNITS,
};
