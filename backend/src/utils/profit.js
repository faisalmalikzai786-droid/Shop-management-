const { QueryTypes } = require('sequelize');
const { roundMoney } = require('./money');

/**
 * Cost of goods for completed sales matching a raw SQL filter on alias `s`.
 * Uses the cost saved on the sale line. Older lines that never stored a cost
 * fall back to the product's current purchase price.
 */
const computeCogs = async (sequelize, { sql, replacements }) => {
  const rows = await sequelize.query(
    `SELECT COALESCE(SUM(si.quantity * COALESCE(si."unitCost", p."purchasePrice", 0)), 0) AS cogs
     FROM sale_items si
     INNER JOIN sales s ON s.id = si.sale_id
     LEFT JOIN products p ON p.id = si.product_id
     WHERE ${sql}`,
    { replacements, type: QueryTypes.SELECT }
  );
  return roundMoney(Number(rows[0]?.cogs) || 0);
};

/**
 * Gross profit is sales revenue minus cost of goods.
 * Net profit is gross profit minus operating expenses when that total is known.
 */
const profitFromRevenue = (revenue, cogs, operatingExpenses) => {
  const gross = roundMoney(Number(revenue) - cogs);
  const result = {
    cogs: { available: true, value: cogs },
    grossProfit: { available: true, value: gross },
  };

  if (operatingExpenses == null) {
    result.netProfit = {
      available: false,
      value: null,
      reason: 'Net profit needs operating expenses, which are visible to admins.',
    };
  } else {
    result.netProfit = {
      available: true,
      value: roundMoney(gross - Number(operatingExpenses)),
    };
  }

  return result;
};

/**
 * Add sale_items.unitCost when the table already exists, then fill blank
 * costs from the product purchase price so older sales can show profit.
 */
const ensureSaleItemUnitCost = async (sequelize) => {
  const columns = await sequelize.query(
    `SELECT column_name AS "columnName"
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'sale_items'
       AND column_name = 'unitCost'`,
    { type: QueryTypes.SELECT }
  );

  if (!columns.length) {
    await sequelize.query(
      'ALTER TABLE sale_items ADD COLUMN "unitCost" DECIMAL(14,2) NULL'
    );
  }

  await sequelize.query(
    `UPDATE sale_items si
     SET "unitCost" = p."purchasePrice"
     FROM products p
     WHERE p.id = si.product_id
       AND si."unitCost" IS NULL`
  );
};

module.exports = {
  computeCogs,
  profitFromRevenue,
  ensureSaleItemUnitCost,
};
