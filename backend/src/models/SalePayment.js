module.exports = (sequelize, DataTypes) => {
  const SalePayment = sequelize.define(
    'SalePayment',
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
      amount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        get() {
          const raw = this.getDataValue('amount');
          return raw == null ? 0 : Number(raw);
        },
      },
      method: {
        type: DataTypes.ENUM('cash', 'card', 'other'),
        allowNull: false,
        defaultValue: 'cash',
      },
      note: {
        type: DataTypes.STRING(300),
        allowNull: false,
        defaultValue: '',
      },
      idempotencyKey: {
        type: DataTypes.STRING(128),
        allowNull: true,
      },
      recordedById: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'recorded_by_id',
      },
      recordedByName: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      paidAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      tableName: 'sale_payments',
      timestamps: false,
      indexes: [
        { fields: ['sale_id'] },
        {
          unique: true,
          fields: ['sale_id', 'idempotencyKey'],
          name: 'unique_sale_payment_idempotency',
        },
      ],
    }
  );

  const originalToJSON = SalePayment.prototype.toJSON;
  SalePayment.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    if (Object.prototype.hasOwnProperty.call(values, 'recordedById')) {
      values.recordedBy =
        values.recordedById != null ? String(values.recordedById) : null;
      delete values.recordedById;
    }
    delete values.saleId;
    return values;
  };

  return SalePayment;
};
