module.exports = (sequelize, DataTypes) => {
  const Customer = sequelize.define(
    'Customer',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      fullName: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      phone: {
        type: DataTypes.STRING(40),
        allowNull: false,
        unique: 'unique_customer_phone',
      },
      address: {
        type: DataTypes.STRING(300),
        allowNull: false,
        defaultValue: '',
      },
      notes: {
        type: DataTypes.STRING(1000),
        allowNull: false,
        defaultValue: '',
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      totalCreditPurchases: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('totalCreditPurchases');
          return raw == null ? 0 : Number(raw);
        },
      },
      totalAmountPaid: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('totalAmountPaid');
          return raw == null ? 0 : Number(raw);
        },
      },
      outstandingBalance: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const raw = this.getDataValue('outstandingBalance');
          return raw == null ? 0 : Number(raw);
        },
      },
      lastPaymentAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    },
    {
      tableName: 'customers',
      timestamps: true,
      indexes: [
        { fields: ['fullName'] },
        { fields: ['outstandingBalance'] },
        { fields: ['isActive'] },
      ],
    }
  );

  return Customer;
};
