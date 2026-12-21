const { Op, QueryTypes } = require('sequelize');
const { getModels } = require('../models');
const { MOVEMENT_TYPES } = require('../models/InventoryMovement');
const { toApi } = require('../utils/toApi');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const {
  assertValidObjectId,
  isValidObjectId,
  escapeLike,
} = require('../utils/validators');
const { applyStockChange } = require('../services/inventoryService');
const { createIdempotencyLikeKey } = require('../utils/idempotency');
const { writeAudit } = require('../services/auditService');

const ADJUSTMENT_REASONS = Object.freeze([
  'damaged',
  'expired',
  'stock_count_correction',
  'data_entry_correction',
  'other',
]);

/**
 * Latest inventory movement per product (by highest id = most recent insert).
 * Returns Map<productId string, { _id, type, quantityChange, createdAt, reason }>.
 */
const getLatestMovementMap = async (productIds) => {
  const map = new Map();
  if (!productIds.length) return map;

  const { sequelize } = getModels();
  const rows = await sequelize.query(
    `SELECT m.product_id AS "productId", m.type AS type,
            m."quantityChange" AS "quantityChange", m."createdAt" AS "createdAt",
            m.reason AS reason
       FROM inventory_movements m
       INNER JOIN (
         SELECT product_id, MAX(id) AS maxId
           FROM inventory_movements
          WHERE product_id IN (:productIds)
          GROUP BY product_id
       ) latest ON latest.maxId = m.id`,
    {
      replacements: { productIds },
      type: QueryTypes.SELECT,
    }
  );

  rows.forEach((row) => {
    map.set(String(row.productId), {
      _id: String(row.productId),
      type: row.type,
      quantityChange: Number(row.quantityChange),
      createdAt: row.createdAt,
      reason: row.reason,
    });
  });

  return map;
};

/**
 * GET /api/inventory
 * Product stock overview with low/out-of-stock filters.
 */
const getInventory = asyncHandler(async (req, res) => {
  const { Product, Category, sequelize } = getModels();
  const conditions = [];

  if (req.query.category) {
    assertValidObjectId(req.query.category, 'category ID');
    conditions.push({ categoryId: req.query.category });
  }

  if (req.query.isActive === 'true' || req.query.isActive === 'false') {
    conditions.push({ isActive: req.query.isActive === 'true' });
  }

  if (req.query.search && String(req.query.search).trim()) {
    const like = { [Op.iLike]: `%${escapeLike(String(req.query.search).trim())}%` };
    conditions.push({
      [Op.or]: [
        { nameEn: like },
        { nameFa: like },
        { namePs: like },
        { barcode: like },
      ],
    });
  }

  if (req.query.stockStatus === 'out') {
    conditions.push({ stockQuantity: 0 });
  } else if (req.query.stockStatus === 'low') {
    conditions.push({ stockQuantity: { [Op.gt]: 0 } });
    conditions.push(
      sequelize.literal('"Product"."stockQuantity" <= "Product"."minStockThreshold"')
    );
  } else if (req.query.stockStatus === 'in_stock') {
    conditions.push(
      sequelize.literal('"Product"."stockQuantity" > "Product"."minStockThreshold"')
    );
  }

  const where = conditions.length ? { [Op.and]: conditions } : {};

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const [products, total] = await Promise.all([
    Product.findAll({
      where,
      include: [{ model: Category, as: 'category', attributes: ['id', 'name'] }],
      order: [
        ['nameEn', 'ASC'],
        ['id', 'ASC'],
      ],
      offset,
      limit,
    }),
    Product.count({ where }),
  ]);

  const rows = toApi(products);
  const movementMap = await getLatestMovementMap(products.map((p) => p.id));

  const data = rows.map((product) => {
    let stockStatus = 'in_stock';
    if (product.stockQuantity <= 0) stockStatus = 'out';
    else if (product.stockQuantity <= product.minStockThreshold) stockStatus = 'low';

    return {
      ...product,
      stockStatus,
      lastMovement: movementMap.get(String(product._id)) || null,
    };
  });

  return sendSuccess(res, {
    message: 'Inventory retrieved successfully',
    data,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * GET /api/inventory/movements
 */
const getMovements = asyncHandler(async (req, res) => {
  const { InventoryMovement, Product } = getModels();
  const where = {};

  if (req.query.productId) {
    assertValidObjectId(req.query.productId, 'product ID');
    where.productId = req.query.productId;
  }
  if (req.query.type) {
    if (!MOVEMENT_TYPES.includes(req.query.type)) {
      throw new AppError(`Invalid movement type. Allowed: ${MOVEMENT_TYPES.join(', ')}`, 400);
    }
    where.type = req.query.type;
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const offset = (page - 1) * limit;

  const [movements, total] = await Promise.all([
    InventoryMovement.findAll({
      where,
      include: [
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'nameEn', 'nameFa', 'namePs', 'barcode', 'unit'],
        },
      ],
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      offset,
      limit,
    }),
    InventoryMovement.count({ where }),
  ]);

  // Nested includes bypass Product.toJSON, so shape the product name manually.
  const data = movements.map((movement) => {
    const json = movement.toJSON();
    if (movement.product) {
      json.product = movement.product.toJSON();
    }
    return toApi(json);
  });

  return sendSuccess(res, {
    message: 'Inventory movements retrieved successfully',
    data,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * POST /api/inventory/adjustments
 * Body: { productId, direction: 'increase'|'decrease', quantity, reason, note?, idempotencyKey? }
 */
const createAdjustment = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.body.productId)) {
    throw new AppError('Valid productId is required.', 400);
  }

  const direction = req.body.direction;
  if (!['increase', 'decrease'].includes(direction)) {
    throw new AppError('direction must be "increase" or "decrease".', 400);
  }

  const quantity = Number(req.body.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new AppError('Quantity must be a whole number of at least 1.', 400);
  }

  const reasonCode = req.body.reason || 'other';
  if (!ADJUSTMENT_REASONS.includes(reasonCode)) {
    throw new AppError(
      `Reason must be one of: ${ADJUSTMENT_REASONS.join(', ')}`,
      400
    );
  }

  const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
  const idempotencyKey =
    (typeof req.body.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
    createIdempotencyLikeKey();

  const delta = direction === 'increase' ? quantity : -quantity;
  const type =
    direction === 'increase' ? 'adjustment_increase' : 'adjustment_decrease';

  const result = await applyStockChange({
    productId: String(req.body.productId).trim(),
    quantityChange: delta,
    type,
    operationKey: `adjustment:${idempotencyKey}`,
    reason: `${reasonCode}${note ? `: ${note}` : ''}`,
    user: req.user,
    requireActive: false,
  });

  if (!result.replayed) {
    await writeAudit({
      req,
      action: 'ADJUST',
      module: 'inventory',
      recordId: result.movement?._id || result.movement?.id,
      recordRef: result.movement?.operationKey,
      description: `Stock ${direction} by ${quantity} for product ${
        result.product?.name?.en || req.body.productId
      }`,
      previousValues: { stockQuantity: result.previousStock },
      newValues: {
        stockQuantity: result.resultingStock,
        direction,
        quantity,
        reason: reasonCode,
      },
    });
  }

  // applyStockChange already returns API-shaped (toApi) product/movement objects.
  return sendSuccess(res, {
    statusCode: result.replayed ? 200 : 201,
    message: result.replayed
      ? 'Adjustment already recorded for this idempotency key'
      : 'Stock adjustment applied successfully',
    data: {
      product: {
        _id: result.product?._id,
        name: result.product?.name,
        stockQuantity: result.resultingStock,
      },
      movement: result.movement,
      previousStock: result.previousStock,
      resultingStock: result.resultingStock,
    },
  });
});

module.exports = {
  getInventory,
  getMovements,
  createAdjustment,
  ADJUSTMENT_REASONS,
};
