const { getModels } = require('../models');
const { toApi } = require('../utils/toApi');
const AppError = require('../utils/AppError');

const userIdOf = (user) => user?.id ?? user?._id;

/**
 * Apply a stock change and write an immutable inventory movement.
 * Uses a transaction + row lock when no outer transaction is provided.
 *
 * @returns {{ product, movement, previousStock, resultingStock, replayed }}
 */
const applyStockChange = async ({
  productId,
  quantityChange,
  type,
  operationKey,
  reason = '',
  purchaseId = null,
  saleId = null,
  user,
  requireActive = true,
  transaction: outerTx = null,
}) => {
  const uid = userIdOf(user);
  if (!uid) {
    throw new AppError('Authenticated user is required for stock changes.', 500);
  }

  const delta = Number(quantityChange);
  if (!Number.isFinite(delta) || delta === 0) {
    throw new AppError('Stock quantity change must be a non-zero number.', 400);
  }

  const { Product, InventoryMovement, sequelize } = getModels();

  const run = async (transaction) => {
    const existing = await InventoryMovement.findOne({
      where: { operationKey },
      transaction,
    });
    if (existing) {
      const product = await Product.findByPk(productId, { transaction });
      return {
        product: product ? toApi(product) : null,
        movement: toApi(existing),
        previousStock: existing.previousStock,
        resultingStock: existing.resultingStock,
        replayed: true,
      };
    }

    const product = await Product.findByPk(productId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!product) {
      throw new AppError('Product not found for stock update.', 404);
    }
    if (requireActive && !product.isActive) {
      throw new AppError(`"${product.nameEn}" is inactive.`, 409);
    }
    if (delta < 0 && product.stockQuantity < Math.abs(delta)) {
      throw new AppError(
        `Insufficient stock for "${product.nameEn}". Available: ${product.stockQuantity}.`,
        409
      );
    }

    const previousStock = product.stockQuantity;
    const resultingStock = previousStock + delta;
    await product.update({ stockQuantity: resultingStock }, { transaction });

    try {
      const movement = await InventoryMovement.create(
        {
          productId: product.id,
          productName: product.nameEn,
          type,
          quantityChange: delta,
          previousStock,
          resultingStock,
          reason,
          purchaseId,
          saleId,
          operationKey,
          performedById: uid,
          performedByName: user.fullName,
        },
        { transaction }
      );

      return {
        product: toApi(product),
        movement: toApi(movement),
        previousStock,
        resultingStock,
        replayed: false,
      };
    } catch (error) {
      if (error.name === 'SequelizeUniqueConstraintError') {
        const raced = await InventoryMovement.findOne({
          where: { operationKey },
          transaction,
        });
        if (raced) {
          return {
            product: toApi(product),
            movement: toApi(raced),
            previousStock: raced.previousStock,
            resultingStock: raced.resultingStock,
            replayed: true,
          };
        }
      }
      throw error;
    }
  };

  if (outerTx) {
    return run(outerTx);
  }

  return sequelize.transaction(async (transaction) => run(transaction));
};

/**
 * Reverse a list of successful stock applications (best-effort rollback).
 */
const reverseStockApplications = async (
  applications,
  user,
  reason = 'Rollback',
  outerTx = null
) => {
  const { Product, InventoryMovement, sequelize } = getModels();
  const uid = userIdOf(user);

  const run = async (transaction) => {
    for (let i = applications.length - 1; i >= 0; i -= 1) {
      const app = applications[i];
      if (!app || app.replayed) continue;

      const productId = app.product?._id || app.product?.id || app.movement?.product;
      const qty = app.movement?.quantityChange;
      if (!productId || !qty) continue;

      const product = await Product.findByPk(productId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!product) continue;

      const previousStock = product.stockQuantity;
      const resultingStock = previousStock - qty;
      await product.update(
        { stockQuantity: Math.max(0, resultingStock) },
        { transaction }
      );

      try {
        await InventoryMovement.create(
          {
            productId: product.id,
            productName: product.nameEn || app.movement.productName,
            type: 'reversal',
            quantityChange: -qty,
            previousStock,
            resultingStock: Math.max(0, resultingStock),
            reason,
            purchaseId: app.movement.purchase || app.movement.purchaseId || null,
            saleId: app.movement.sale || app.movement.saleId || null,
            operationKey: `reversal:${app.movement.operationKey || app.movement._id}:${Date.now()}`,
            performedById: uid,
            performedByName: user.fullName,
          },
          { transaction }
        );
      } catch {
        // Keep stock corrected even if reversal ledger insert fails
      }
    }
  };

  if (outerTx) {
    return run(outerTx);
  }
  return sequelize.transaction(async (transaction) => run(transaction));
};

module.exports = {
  applyStockChange,
  reverseStockApplications,
};
