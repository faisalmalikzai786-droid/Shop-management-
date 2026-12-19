const MOVEMENT_TYPES = Object.freeze([
  'purchase_receipt',
  'sale',
  'adjustment_increase',
  'adjustment_decrease',
  'reversal',
]);

module.exports = (sequelize, DataTypes) => {
  const InventoryMovement = sequelize.define(
    'InventoryMovement',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      productId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'product_id',
      },
      productName: {
        type: DataTypes.STRING(200),
        allowNull: false,
      },
      type: {
        type: DataTypes.ENUM(...MOVEMENT_TYPES),
        allowNull: false,
      },
      quantityChange: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      previousStock: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      resultingStock: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      reason: {
        type: DataTypes.STRING(300),
        allowNull: false,
        defaultValue: '',
      },
      purchaseId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'purchase_id',
      },
      saleId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'sale_id',
      },
      operationKey: {
        type: DataTypes.STRING(160),
        allowNull: false,
        unique: 'unique_inventory_operation_key',
      },
      performedById: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'performed_by_id',
      },
      performedByName: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
    },
    {
      tableName: 'inventory_movements',
      updatedAt: false,
      createdAt: true,
      indexes: [
        { fields: ['createdAt'] },
        { fields: ['product_id', 'createdAt'] },
        { fields: ['type'] },
        { fields: ['purchase_id'] },
        { fields: ['sale_id'] },
      ],
    }
  );

  const originalToJSON = InventoryMovement.prototype.toJSON;
  InventoryMovement.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    if (Object.prototype.hasOwnProperty.call(values, 'productId')) {
      if (!values.product) {
        values.product =
          values.productId != null ? String(values.productId) : null;
      }
      delete values.productId;
    }
    if (Object.prototype.hasOwnProperty.call(values, 'purchaseId')) {
      values.purchase =
        values.purchaseId != null ? String(values.purchaseId) : null;
      delete values.purchaseId;
    }
    if (Object.prototype.hasOwnProperty.call(values, 'saleId')) {
      values.sale = values.saleId != null ? String(values.saleId) : null;
      delete values.saleId;
    }
    if (Object.prototype.hasOwnProperty.call(values, 'performedById')) {
      values.performedBy =
        values.performedById != null ? String(values.performedById) : null;
      delete values.performedById;
    }
    return values;
  };

  return InventoryMovement;
};

module.exports.MOVEMENT_TYPES = MOVEMENT_TYPES;
