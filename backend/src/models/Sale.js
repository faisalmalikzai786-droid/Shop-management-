const PAYMENT_METHODS = Object.freeze(['cash', 'card', 'other', 'credit']);
const DISCOUNT_TYPES = Object.freeze(['none', 'fixed', 'percent']);
const SALE_STATUSES = Object.freeze(['completed', 'voided']);
const CREDIT_STATUSES = Object.freeze([
  'unpaid',
  'partial',
  'paid',
  'overdue',
]);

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
  const Sale = sequelize.define(
    'Sale',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      saleNumber: {
        type: DataTypes.STRING(40),
        allowNull: false,
        unique: 'unique_sale_number',
        set(value) {
          this.setDataValue(
            'saleNumber',
            typeof value === 'string' ? value.trim().toUpperCase() : value
          );
        },
      },
      idempotencyKey: {
        type: DataTypes.STRING(128),
        allowNull: false,
        unique: 'unique_sale_idempotency_key',
      },
      itemCount: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      subtotal: money('subtotal'),
      discountType: {
        type: DataTypes.ENUM(...DISCOUNT_TYPES),
        allowNull: false,
        defaultValue: 'none',
      },
      discountValue: money('discountValue'),
      discountAmount: money('discountAmount'),
      total: money('total'),
      paymentMethod: {
        type: DataTypes.ENUM(...PAYMENT_METHODS),
        allowNull: false,
      },
      amountPaid: money('amountPaid'),
      changeDue: money('changeDue'),
      outstandingBalance: money('outstandingBalance'),
      creditStatus: {
        type: DataTypes.ENUM(...CREDIT_STATUSES),
        allowNull: true,
      },
      dueDate: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      customerId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'customer_id',
      },
      customerName: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
      customerPhone: {
        type: DataTypes.STRING(40),
        allowNull: false,
        defaultValue: '',
      },
      status: {
        type: DataTypes.ENUM(...SALE_STATUSES),
        allowNull: false,
        defaultValue: 'completed',
      },
      cashierId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'cashier_id',
      },
      cashierName: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      notes: {
        type: DataTypes.STRING(500),
        allowNull: false,
        defaultValue: '',
      },
      soldAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      tableName: 'sales',
      timestamps: true,
      indexes: [
        { fields: ['paymentMethod', 'soldAt'] },
        { fields: ['status', 'soldAt'] },
        { fields: ['customer_id', 'creditStatus', 'soldAt'] },
        { fields: ['outstandingBalance'] },
        { fields: ['cashier_id'] },
      ],
    }
  );

  const originalToJSON = Sale.prototype.toJSON;
  Sale.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    if (Object.prototype.hasOwnProperty.call(values, 'customerId')) {
      if (!values.customer) {
        values.customer =
          values.customerId != null ? String(values.customerId) : null;
      }
      delete values.customerId;
    }
    if (Object.prototype.hasOwnProperty.call(values, 'cashierId')) {
      if (!values.cashier) {
        values.cashier =
          values.cashierId != null ? String(values.cashierId) : null;
      }
      delete values.cashierId;
    }
    return values;
  };

  return Sale;
};

module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
module.exports.DISCOUNT_TYPES = DISCOUNT_TYPES;
module.exports.SALE_STATUSES = SALE_STATUSES;
module.exports.CREDIT_STATUSES = CREDIT_STATUSES;
