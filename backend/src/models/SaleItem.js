module.exports = (sequelize, DataTypes) => {
  const SaleItem = sequelize.define(
    'SaleItem',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      saleId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'sale_id',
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
      unitPrice: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        get() {
          const raw = this.getDataValue('unitPrice');
          return raw == null ? 0 : Number(raw);
        },
      },
      unitCost: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: true,
        get() {
          const raw = this.getDataValue('unitCost');
          return raw == null ? null : Number(raw);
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
      tableName: 'sale_items',
      timestamps: false,
      indexes: [{ fields: ['sale_id'] }, { fields: ['product_id'] }],
    }
  );

  const originalToJSON = SaleItem.prototype.toJSON;
  SaleItem.prototype.toJSON = function toJSON() {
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
    delete values.saleId;
    // Match Mongo embed: no item _id expected by older clients; keep id→_id via toApi
    return values;
  };

  return SaleItem;
};
