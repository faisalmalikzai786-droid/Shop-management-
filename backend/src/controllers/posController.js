const { Op } = require('sequelize');
const { getModels } = require('../models');
const { toApi } = require('../utils/toApi');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { escapeLike, isValidObjectId } = require('../utils/validators');
const AppError = require('../utils/AppError');

/**
 * GET /api/pos/products
 * Search active, in-stock-capable products for the POS screen.
 * Query: search, barcode, category, page, limit
 */
const searchPosProducts = asyncHandler(async (req, res) => {
  const { Product, Category } = getModels();
  const where = { isActive: true };

  if (req.query.category) {
    if (!isValidObjectId(req.query.category)) {
      throw new AppError('Invalid category filter', 400);
    }
    where.categoryId = req.query.category;
  }

  if (req.query.barcode && String(req.query.barcode).trim()) {
    where.barcode = String(req.query.barcode).trim();
  } else if (req.query.search && String(req.query.search).trim()) {
    const like = { [Op.iLike]: `%${escapeLike(String(req.query.search).trim())}%` };
    where[Op.or] = [
      { nameEn: like },
      { nameFa: like },
      { namePs: like },
      { barcode: like },
    ];
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const offset = (page - 1) * limit;

  const [products, total] = await Promise.all([
    Product.findAll({
      where,
      attributes: [
        'id',
        'nameEn',
        'nameFa',
        'namePs',
        'barcode',
        'unit',
        'sellingPrice',
        'stockQuantity',
        'minStockThreshold',
        'categoryId',
        'isActive',
      ],
      include: [{ model: Category, as: 'category', attributes: ['id', 'name'] }],
      order: [['nameEn', 'ASC']],
      offset,
      limit,
    }),
    Product.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'POS products retrieved successfully',
    data: toApi(products),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

module.exports = {
  searchPosProducts,
};
