module.exports = (sequelize, DataTypes) => {
  const AppMeta = sequelize.define(
    'AppMeta',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      key: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: 'unique_app_meta_key',
        defaultValue: 'global',
      },
      resetEpoch: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      lastResetAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      lastResetById: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'last_reset_by_id',
      },
      lastBackupPath: {
        type: DataTypes.STRING(500),
        allowNull: false,
        defaultValue: '',
      },
    },
    {
      tableName: 'app_meta',
      timestamps: true,
    }
  );

  AppMeta.getGlobal = async function getGlobal(transaction) {
    const [doc] = await this.findOrCreate({
      where: { key: 'global' },
      defaults: { key: 'global', resetEpoch: 0 },
      transaction,
    });
    return doc;
  };

  const originalToJSON = AppMeta.prototype.toJSON;
  AppMeta.prototype.toJSON = function toJSON() {
    const values = originalToJSON.call(this);
    if (Object.prototype.hasOwnProperty.call(values, 'lastResetById')) {
      values.lastResetBy =
        values.lastResetById != null ? String(values.lastResetById) : null;
      delete values.lastResetById;
    }
    return values;
  };

  return AppMeta;
};
