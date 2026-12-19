const EXPENSE_CATEGORIES = Object.freeze([
  'Rent',
  'Electricity',
  'Water',
  'Internet',
  'Transportation',
  'Salary',
  'Repairs and Maintenance',
  'Packaging',
  'Cleaning',
  'Other',
]);

const EXPENSE_PAYMENT_METHODS = Object.freeze([
  'cash',
  'bank_transfer',
  'other',
]);

module.exports = (sequelize, DataTypes) => {
  const Expense = sequelize.define(
    'Expense',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      expenseNumber: {
        type: DataTypes.STRING(40),
        allowNull: false,
        unique: 'unique_expense_number',
        set(value) {
          this.setDataValue(
            'expenseNumber',
            typeof value === 'string' ? value.trim().toUpperCase() : value
          );
        },
      },
      category: {
        type: DataTypes.ENUM(...EXPENSE_CATEGORIES),
        allowNull: false,
      },
      amount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        get() {
          const raw = this.getDataValue('amount');
          return raw == null ? 0 : Number(raw);
        },
      },
      expenseDate: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      paymentMethod: {
        type: DataTypes.ENUM(...EXPENSE_PAYMENT_METHODS),
        allowNull: false,
      },
      description: {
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
      updatedById: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'updated_by_id',
      },
      updatedByName: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
    },
    {
      tableName: 'expenses',
      timestamps: true,
      indexes: [
        { fields: ['expenseDate', 'createdAt'] },
        { fields: ['category'] },
        { fields: ['paymentMethod'] },
        { fields: ['created_by_id'] },
      ],
    }
  );

  const originalToJSON = Expense.prototype.toJSON;
  Expense.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    if (Object.prototype.hasOwnProperty.call(values, 'createdById')) {
      values.createdBy =
        values.createdById != null ? String(values.createdById) : null;
      delete values.createdById;
    }
    if (Object.prototype.hasOwnProperty.call(values, 'updatedById')) {
      values.updatedBy =
        values.updatedById != null ? String(values.updatedById) : null;
      delete values.updatedById;
    }
    return values;
  };

  return Expense;
};

module.exports.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;
module.exports.EXPENSE_PAYMENT_METHODS = EXPENSE_PAYMENT_METHODS;
