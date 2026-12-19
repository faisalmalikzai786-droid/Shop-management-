const ACTION_TYPES = Object.freeze([
  'CREATE',
  'UPDATE',
  'DELETE',
  'LOGIN',
  'LOGOUT',
  'ADJUST',
  'PAY',
  'RECEIVE',
  'RESET',
  'ARCHIVE',
]);

const MODULES = Object.freeze([
  'auth',
  'products',
  'sales',
  'purchases',
  'inventory',
  'expenses',
  'users',
  'customers',
  'settings',
  'categories',
  'suppliers',
  'system',
]);

module.exports = (sequelize, DataTypes) => {
  const AuditLog = sequelize.define(
    'AuditLog',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'user_id',
      },
      username: {
        type: DataTypes.STRING(80),
        allowNull: false,
        defaultValue: '',
      },
      userFullName: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
        field: 'user_full_name',
      },
      action: {
        type: DataTypes.ENUM(...ACTION_TYPES),
        allowNull: false,
      },
      module: {
        type: DataTypes.ENUM(...MODULES),
        allowNull: false,
      },
      recordId: {
        type: DataTypes.STRING(64),
        allowNull: true,
        field: 'record_id',
      },
      recordRef: {
        type: DataTypes.STRING(80),
        allowNull: true,
        field: 'record_ref',
      },
      status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: 'success',
      },
      description: {
        type: DataTypes.STRING(500),
        allowNull: false,
        defaultValue: '',
      },
      previousValues: {
        type: DataTypes.JSON,
        allowNull: true,
        field: 'previous_values',
      },
      newValues: {
        type: DataTypes.JSON,
        allowNull: true,
        field: 'new_values',
      },
      ipAddress: {
        type: DataTypes.STRING(64),
        allowNull: true,
        field: 'ip_address',
      },
      userAgent: {
        type: DataTypes.STRING(300),
        allowNull: true,
        field: 'user_agent',
      },
    },
    {
      tableName: 'audit_logs',
      updatedAt: false,
      createdAt: true,
      indexes: [
        { fields: ['createdAt'] },
        { fields: ['user_id', 'createdAt'] },
        { fields: ['action', 'createdAt'] },
        { fields: ['module', 'createdAt'] },
        { fields: ['record_id'] },
        { fields: ['record_ref'] },
        { fields: ['status'] },
      ],
    }
  );

  return AuditLog;
};

module.exports.ACTION_TYPES = ACTION_TYPES;
module.exports.MODULES = MODULES;
