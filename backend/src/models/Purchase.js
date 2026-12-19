const PURCHASE_STATUSES = Object.freeze(['draft', 'received', 'cancelled']);
const PAYMENT_STATUSES = Object.freeze(['unpaid', 'partial', 'paid']);

const money = (field, defaults = 0) => ({
  type: require('sequelize').DataTypes.DECIMAL(14, 2),
  allowNull: false,
  defaultValue: defaults,
  get() {
    const raw = this.getDataValue(field);
    return raw == null ? Number(defaults) : Number(raw);
  },
});

module.exports = (sequelize, DataTypes) => {
  const Purchase = sequelize.define(
    'Purchase',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      purchaseNumber: {
        type: DataTypes.STRING(40),
        allowNull: false,
        unique: 'unique_purchase_number',
        set(value) {
          this.setDataValue(
            'purchaseNumber',
            typeof value === 'string' ? value.trim().toUpperCase() : value
          );
        },
      },
      supplierId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'supplier_id',
      },
      supplierName: {
        type: DataTypes.STRING(150),
        allowNull: false,
      },
      purchaseDate: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
      itemCount: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      subtotal: money('subtotal'),
      discountAmount: money('discountAmount'),
      total: money('total'),
      amountPaid: money('amountPaid'),
      outstandingBalance: money('outstandingBalance'),
      paymentStatus: {
        type: DataTypes.ENUM(...PAYMENT_STATUSES),
        allowNull: false,
        defaultValue: 'unpaid',
      },
      status: {
        type: DataTypes.ENUM(...PURCHASE_STATUSES),
        allowNull: false,
        defaultValue: 'draft',
      },
      notes: {
        type: DataTypes.STRING(1000),
        allowNull: false,
        defaultValue: '',
      },
      createdById: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'created_by_id',
      },
      createdByName: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      receivedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      receivedById: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'received_by_id',
      },
      receivedByName: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
      cancelledAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      cancelledByName: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
    },
    {
      tableName: 'purchases',
      timestamps: true,
      indexes: [
        { fields: ['status', 'purchaseDate'] },
        { fields: ['supplier_id', 'purchaseDate'] },
        { fields: ['paymentStatus'] },
      ],
    }
  );

  const originalToJSON = Purchase.prototype.toJSON;
  Purchase.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    if (Object.prototype.hasOwnProperty.call(values, 'supplierId')) {
      if (!values.supplier) {
        values.supplier =
          values.supplierId != null ? String(values.supplierId) : null;
      }
      delete values.supplierId;
    }
    if (Object.prototype.hasOwnProperty.call(values, 'createdById')) {
      values.createdBy =
        values.createdById != null ? String(values.createdById) : null;
      delete values.createdById;
    }
    if (Object.prototype.hasOwnProperty.call(values, 'receivedById')) {
      values.receivedBy =
        values.receivedById != null ? String(values.receivedById) : null;
      delete values.receivedById;
    }
    return values;
  };

  return Purchase;
};

module.exports.PURCHASE_STATUSES = PURCHASE_STATUSES;
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
