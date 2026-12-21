const { Op } = require('sequelize');
const { getModels } = require('../models');
const { toApi } = require('../utils/toApi');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { assertValidObjectId, escapeLike } = require('../utils/validators');

const buildCategoryFilter = (query) => {
  const where = {};

  if (query.isActive === 'true' || query.isActive === 'false') {
    where.isActive = query.isActive === 'true';
  }

  if (query.search && String(query.search).trim()) {
    const term = escapeLike(String(query.search).trim());
    where.name = { [Op.iLike]: `%${term}%` };
  }

  return where;
};

/**
 * GET /api/categories
 * Query: search, isActive, page, limit, all=true (skip pagination for dropdowns)
 */
const getCategories = asyncHandler(async (req, res) => {
  const { Category } = getModels();
  const where = buildCategoryFilter(req.query);
  const wantAll = req.query.all === 'true';

  if (wantAll) {
    const categories = await Category.findAll({
      where,
      order: [['name', 'ASC']],
    });

    return sendSuccess(res, {
      message: 'Categories retrieved successfully',
      data: toApi(categories),
      meta: { total: categories.length },
    });
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const offset = (page - 1) * limit;

  const [categories, total] = await Promise.all([
    Category.findAll({
      where,
      order: [['name', 'ASC']],
      offset,
      limit,
    }),
    Category.count({ where }),
  ]);

  return sendSuccess(res, {
    message: 'Categories retrieved successfully',
    data: toApi(categories),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * GET /api/categories/:id
 */
const getCategoryById = asyncHandler(async (req, res) => {
  const { Category } = getModels();
  assertValidObjectId(req.params.id, 'category ID');

  const category = await Category.findByPk(req.params.id);
  if (!category) {
    throw new AppError('Category not found', 404);
  }

  return sendSuccess(res, {
    message: 'Category retrieved successfully',
    data: toApi(category),
  });
});

/**
 * POST /api/categories
 */
const createCategory = asyncHandler(async (req, res) => {
  const { Category } = getModels();
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const description =
    typeof req.body.description === 'string' ? req.body.description.trim() : '';

  if (!name) {
    throw new AppError('Category name is required', 400);
  }

  const category = await Category.create({
    name,
    description,
    isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Category created successfully',
    data: toApi(category),
  });
});

/**
 * Prevent deactivating a category that still has active products.
 */
const assertCanDeactivateCategory = async (categoryId) => {
  const { Product } = getModels();
  const activeProductCount = await Product.count({
    where: {
      categoryId,
      isActive: true,
    },
  });

  if (activeProductCount > 0) {
    throw new AppError(
      `Cannot deactivate this category because ${activeProductCount} active product(s) still use it. Reassign or deactivate those products first.`,
      409
    );
  }
};

/**
 * PUT /api/categories/:id
 */
const updateCategory = asyncHandler(async (req, res) => {
  const { Category } = getModels();
  assertValidObjectId(req.params.id, 'category ID');

  const category = await Category.findByPk(req.params.id);
  if (!category) {
    throw new AppError('Category not found', 404);
  }

  const updates = {};

  if (req.body.name !== undefined) {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      throw new AppError('Category name is required', 400);
    }
    updates.name = name;
  }

  if (req.body.description !== undefined) {
    updates.description =
      typeof req.body.description === 'string' ? req.body.description.trim() : '';
  }

  if (req.body.isActive !== undefined) {
    const nextActive = Boolean(req.body.isActive);
    if (category.isActive && !nextActive) {
      await assertCanDeactivateCategory(category.id);
    }
    updates.isActive = nextActive;
  }

  await category.update(updates);

  return sendSuccess(res, {
    message: 'Category updated successfully',
    data: toApi(category),
  });
});

/**
 * PATCH /api/categories/:id/status
 * Body: { isActive: boolean }
 */
const updateCategoryStatus = asyncHandler(async (req, res) => {
  const { Category } = getModels();
  assertValidObjectId(req.params.id, 'category ID');

  if (typeof req.body.isActive !== 'boolean') {
    throw new AppError('isActive must be a boolean', 400);
  }

  const category = await Category.findByPk(req.params.id);
  if (!category) {
    throw new AppError('Category not found', 404);
  }

  if (category.isActive && !req.body.isActive) {
    await assertCanDeactivateCategory(category.id);
  }

  await category.update({ isActive: req.body.isActive });

  return sendSuccess(res, {
    message: `Category ${category.isActive ? 'activated' : 'deactivated'} successfully`,
    data: toApi(category),
  });
});

module.exports = {
  getCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  updateCategoryStatus,
};
