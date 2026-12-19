module.exports = (sequelize, DataTypes) => {
  const Supplier = sequelize.define(
    'Supplier',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING(150),
        allowNull: false,
        unique: 'unique_supplier_name',
      },
      contactPerson: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
      phone: {
        type: DataTypes.STRING(40),
        allowNull: false,
        defaultValue: '',
      },
      email: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
        set(value) {
          this.setDataValue(
            'email',
            typeof value === 'string' ? value.trim().toLowerCase() : value || ''
          );
        },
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
    },
    {
      tableName: 'suppliers',
      timestamps: true,
      indexes: [{ fields: ['isActive'] }],
    }
  );

  return Supplier;
};
