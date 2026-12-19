module.exports = (sequelize, DataTypes) => {
  const Counter = sequelize.define(
    'Counter',
    {
      name: {
        type: DataTypes.STRING(64),
        primaryKey: true,
      },
      seq: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
    },
    {
      tableName: 'counters',
      timestamps: false,
    }
  );

  /**
   * Atomically increment and return the next sequence value for `key`.
   * Pass an optional transaction for multi-statement consistency.
   */
  Counter.getNext = async function getNext(key, transaction) {
    const [row] = await this.findOrCreate({
      where: { name: key },
      defaults: { name: key, seq: 0 },
      transaction,
      lock: transaction ? transaction.LOCK.UPDATE : undefined,
    });

    await row.increment('seq', { by: 1, transaction });
    await row.reload({ transaction });
    return row.seq;
  };

  return Counter;
};
