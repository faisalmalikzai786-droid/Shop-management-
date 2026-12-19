module.exports = (sequelize, DataTypes) => {
  const PurchaseItem = sequelize.define(
    'PurchaseItem',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      purchaseId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'purchase_id',
      },
      productId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'product_id',
      },
      productNameEn: {
        type: DataTypes.STRING(200),
        allowNull: false,
        field: 'product_name_en',
      },
      productNameFa: {
        type: DataTypes.STRING(200),
        allowNull: false,
        defaultValue: '',
        field: 'product_name_fa',
      },
      productNamePs: {
        type: DataTypes.STRING(200),
        allowNull: false,
        defaultValue: '',
        field: 'product_name_ps',
      },
      barcode: {
        type: DataTypes.STRING(64),
        allowNull: true,
      },
      unit: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      quantity: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      unitCost: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        get() {
          const raw = this.getDataValue('unitCost');
          return raw == null ? 0 : Number(raw);
        },
      },
      lineTotal: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        get() {
          const raw = this.getDataValue('lineTotal');
          return raw == null ? 0 : Number(raw);
        },
      },
    },
    {
      tableName: 'purchase_items',
      timestamps: false,
      indexes: [{ fields: ['purchase_id'] }, { fields: ['product_id'] }],
    }
  );

  const originalToJSON = PurchaseItem.prototype.toJSON;
  PurchaseItem.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    values.productName = {
      en: values.productNameEn,
      fa: values.productNameFa || '',
      ps: values.productNamePs || '',
    };
    delete values.productNameEn;
    delete values.productNameFa;
    delete values.productNamePs;
    if (Object.prototype.hasOwnProperty.call(values, 'productId')) {
      values.product =
        values.productId != null ? String(values.productId) : null;
      delete values.productId;
    }
    delete values.purchaseId;
    return values;
  };

  return PurchaseItem;
};
