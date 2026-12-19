module.exports = (sequelize, DataTypes) => {
  const moneyGetter = (field) =>
    function getMoney() {
      const raw = this.getDataValue(field);
      return raw == null ? 0 : Number(raw);
    };

  const Product = sequelize.define(
    'Product',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      nameEn: {
        type: DataTypes.STRING(200),
        allowNull: false,
        field: 'name_en',
      },
      nameFa: {
        type: DataTypes.STRING(200),
        allowNull: false,
        defaultValue: '',
        field: 'name_fa',
      },
      namePs: {
        type: DataTypes.STRING(200),
        allowNull: false,
        defaultValue: '',
        field: 'name_ps',
      },
      barcode: {
        type: DataTypes.STRING(64),
        allowNull: true,
        unique: 'unique_barcode_when_present',
      },
      categoryId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'category_id',
      },
      unit: {
        type: DataTypes.STRING(50),
        allowNull: false,
        defaultValue: 'pcs',
      },
      purchasePrice: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
        get: moneyGetter('purchasePrice'),
      },
      sellingPrice: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
        get: moneyGetter('sellingPrice'),
      },
      stockQuantity: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      minStockThreshold: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      expiryDate: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      description: {
        type: DataTypes.STRING(1000),
        allowNull: false,
        defaultValue: '',
      },
    },
    {
      tableName: 'products',
      timestamps: true,
      indexes: [
        { fields: ['name_en'] },
        { fields: ['name_fa'] },
        { fields: ['name_ps'] },
        { fields: ['category_id'] },
        { fields: ['isActive', 'stockQuantity'] },
      ],
    }
  );

  Product.prototype.getNameObject = function getNameObject() {
    return {
      en: this.nameEn,
      fa: this.nameFa || '',
      ps: this.namePs || '',
    };
  };

  const originalToJSON = Product.prototype.toJSON;
  Product.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    values.name = {
      en: values.nameEn,
      fa: values.nameFa || '',
      ps: values.namePs || '',
    };
    delete values.nameEn;
    delete values.nameFa;
    delete values.namePs;
    if (Object.prototype.hasOwnProperty.call(values, 'categoryId')) {
      if (!values.category && values.categoryId != null) {
        values.category = String(values.categoryId);
      }
      delete values.categoryId;
    }
    return values;
  };

  return Product;
};
