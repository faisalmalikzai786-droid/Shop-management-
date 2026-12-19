module.exports = (sequelize, DataTypes) => {
  const PurchasePayment = sequelize.define(
    'PurchasePayment',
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
      amount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        get() {
          const raw = this.getDataValue('amount');
          return raw == null ? 0 : Number(raw);
        },
      },
      note: {
        type: DataTypes.STRING(300),
        allowNull: false,
        defaultValue: '',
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
      tableName: 'purchase_payments',
      timestamps: false,
      indexes: [{ fields: ['purchase_id'] }],
    }
  );

  const originalToJSON = PurchasePayment.prototype.toJSON;
  PurchasePayment.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    if (Object.prototype.hasOwnProperty.call(values, 'recordedById')) {
      values.recordedBy =
        values.recordedById != null ? String(values.recordedById) : null;
      delete values.recordedById;
    }
    delete values.purchaseId;
    return values;
  };

  return PurchasePayment;
};
