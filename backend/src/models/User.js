const bcrypt = require('bcryptjs');

const ROLES = Object.freeze(['admin', 'cashier', 'stock_clerk']);
const BCRYPT_ROUNDS = 12;

module.exports = (sequelize, DataTypes) => {
  const User = sequelize.define(
    'User',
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
      username: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: 'unique_username',
        set(value) {
          this.setDataValue(
            'username',
            typeof value === 'string' ? value.trim().toLowerCase() : value
          );
        },
      },
      password: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      role: {
        type: DataTypes.ENUM(...ROLES),
        allowNull: false,
        defaultValue: 'cashier',
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    },
    {
      tableName: 'users',
      timestamps: true,
      defaultScope: {
        attributes: { exclude: ['password'] },
      },
      scopes: {
        // Must fully replace attributes — defaultScope exclude still applies
        // if we only use attributes.include, which leaves password undefined
        // and makes bcrypt.compare throw (HTTP 500 on login).
        withPassword: {
          attributes: [
            'id',
            'fullName',
            'username',
            'password',
            'role',
            'isActive',
            'createdAt',
            'updatedAt',
          ],
        },
      },
      hooks: {
        beforeCreate: async (user) => {
          if (user.password) {
            user.password = await bcrypt.hash(user.password, BCRYPT_ROUNDS);
          }
        },
        beforeUpdate: async (user) => {
          if (user.changed('password') && user.password) {
            user.password = await bcrypt.hash(user.password, BCRYPT_ROUNDS);
          }
        },
      },
    }
  );

  User.prototype.comparePassword = async function comparePassword(candidate) {
    if (!this.password) return false;
    return bcrypt.compare(candidate, this.password);
  };

  User.prototype.toSafeObject = function toSafeObject() {
    return {
      _id: String(this.id),
      fullName: this.fullName,
      username: this.username,
      role: this.role,
      isActive: this.isActive,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  };

  return User;
};

module.exports.ROLES = ROLES;
module.exports.BCRYPT_ROUNDS = BCRYPT_ROUNDS;
