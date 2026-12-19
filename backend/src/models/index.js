const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/db');

let models = null;

const initModels = (sequelizeInstance) => {
  const sequelize = sequelizeInstance || getSequelize();

  const User = require('./User')(sequelize, DataTypes);
  const Category = require('./Category')(sequelize, DataTypes);
  const Product = require('./Product')(sequelize, DataTypes);
  const Customer = require('./Customer')(sequelize, DataTypes);
  const Supplier = require('./Supplier')(sequelize, DataTypes);
  const Counter = require('./Counter')(sequelize, DataTypes);
  const AppMeta = require('./AppMeta')(sequelize, DataTypes);
  const Expense = require('./Expense')(sequelize, DataTypes);
  const InventoryMovement = require('./InventoryMovement')(sequelize, DataTypes);
  const Sale = require('./Sale')(sequelize, DataTypes);
  const SaleItem = require('./SaleItem')(sequelize, DataTypes);
  const SalePayment = require('./SalePayment')(sequelize, DataTypes);
  const Purchase = require('./Purchase')(sequelize, DataTypes);
  const PurchaseItem = require('./PurchaseItem')(sequelize, DataTypes);
  const PurchasePayment = require('./PurchasePayment')(sequelize, DataTypes);
  const AuditLog = require('./AuditLog')(sequelize, DataTypes);

  // Associations
  Category.hasMany(Product, { foreignKey: 'categoryId', as: 'products' });
  Product.belongsTo(Category, { foreignKey: 'categoryId', as: 'category' });

  User.hasMany(Sale, { foreignKey: 'cashierId', as: 'sales' });
  Sale.belongsTo(User, { foreignKey: 'cashierId', as: 'cashier' });
  Customer.hasMany(Sale, { foreignKey: 'customerId', as: 'sales' });
  Sale.belongsTo(Customer, { foreignKey: 'customerId', as: 'customer' });

  Sale.hasMany(SaleItem, {
    foreignKey: 'saleId',
    as: 'items',
    onDelete: 'CASCADE',
  });
  SaleItem.belongsTo(Sale, { foreignKey: 'saleId', as: 'sale' });
  SaleItem.belongsTo(Product, { foreignKey: 'productId', as: 'productRef' });

  Sale.hasMany(SalePayment, {
    foreignKey: 'saleId',
    as: 'payments',
    onDelete: 'CASCADE',
  });
  SalePayment.belongsTo(Sale, { foreignKey: 'saleId', as: 'sale' });
  SalePayment.belongsTo(User, {
    foreignKey: 'recordedById',
    as: 'recordedByUser',
  });

  Supplier.hasMany(Purchase, { foreignKey: 'supplierId', as: 'purchases' });
  Purchase.belongsTo(Supplier, { foreignKey: 'supplierId', as: 'supplier' });
  Purchase.belongsTo(User, { foreignKey: 'createdById', as: 'createdByUser' });
  Purchase.belongsTo(User, { foreignKey: 'receivedById', as: 'receivedByUser' });

  Purchase.hasMany(PurchaseItem, {
    foreignKey: 'purchaseId',
    as: 'items',
    onDelete: 'CASCADE',
  });
  PurchaseItem.belongsTo(Purchase, { foreignKey: 'purchaseId', as: 'purchase' });
  PurchaseItem.belongsTo(Product, {
    foreignKey: 'productId',
    as: 'productRef',
  });

  Purchase.hasMany(PurchasePayment, {
    foreignKey: 'purchaseId',
    as: 'payments',
    onDelete: 'CASCADE',
  });
  PurchasePayment.belongsTo(Purchase, {
    foreignKey: 'purchaseId',
    as: 'purchase',
  });

  Product.hasMany(InventoryMovement, {
    foreignKey: 'productId',
    as: 'movements',
  });
  InventoryMovement.belongsTo(Product, {
    foreignKey: 'productId',
    as: 'product',
  });
  InventoryMovement.belongsTo(Purchase, {
    foreignKey: 'purchaseId',
    as: 'purchaseRef',
  });
  InventoryMovement.belongsTo(Sale, { foreignKey: 'saleId', as: 'saleRef' });
  InventoryMovement.belongsTo(User, {
    foreignKey: 'performedById',
    as: 'performedByUser',
  });

  Expense.belongsTo(User, { foreignKey: 'createdById', as: 'createdByUser' });
  Expense.belongsTo(User, { foreignKey: 'updatedById', as: 'updatedByUser' });

  AppMeta.belongsTo(User, { foreignKey: 'lastResetById', as: 'lastResetByUser' });

  User.hasMany(AuditLog, { foreignKey: 'userId', as: 'auditLogs' });
  AuditLog.belongsTo(User, { foreignKey: 'userId', as: 'actor' });

  models = {
    sequelize,
    User,
    Category,
    Product,
    Customer,
    Supplier,
    Counter,
    AppMeta,
    Expense,
    InventoryMovement,
    Sale,
    SaleItem,
    SalePayment,
    Purchase,
    PurchaseItem,
    PurchasePayment,
    AuditLog,
  };

  return models;
};

const getModels = () => {
  if (!models) {
    return initModels();
  }
  return models;
};

module.exports = {
  initModels,
  getModels,
};

// Re-export constants for convenient require paths used elsewhere
module.exports.ROLES = require('./User').ROLES;
module.exports.BCRYPT_ROUNDS = require('./User').BCRYPT_ROUNDS;
module.exports.EXPENSE_CATEGORIES = require('./Expense').EXPENSE_CATEGORIES;
module.exports.EXPENSE_PAYMENT_METHODS =
  require('./Expense').EXPENSE_PAYMENT_METHODS;
module.exports.MOVEMENT_TYPES = require('./InventoryMovement').MOVEMENT_TYPES;
module.exports.PAYMENT_METHODS = require('./Sale').PAYMENT_METHODS;
module.exports.DISCOUNT_TYPES = require('./Sale').DISCOUNT_TYPES;
module.exports.SALE_STATUSES = require('./Sale').SALE_STATUSES;
module.exports.CREDIT_STATUSES = require('./Sale').CREDIT_STATUSES;
module.exports.PURCHASE_STATUSES = require('./Purchase').PURCHASE_STATUSES;
module.exports.PAYMENT_STATUSES = require('./Purchase').PAYMENT_STATUSES;
module.exports.AUDIT_ACTION_TYPES = require('./AuditLog').ACTION_TYPES;
module.exports.AUDIT_MODULES = require('./AuditLog').MODULES;
