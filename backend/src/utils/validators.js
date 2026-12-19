const AppError = require('./AppError');

/**
 * Accept numeric string IDs (MySQL BIGINT) for API path/body params.
 */
const isValidObjectId = (value) => {
  if (value === undefined || value === null) return false;
  const str = String(value).trim();
  if (!/^\d+$/.test(str)) return false;
  try {
    return BigInt(str) > 0n;
  } catch {
    return false;
  }
};

const assertValidObjectId = (value, label = 'ID') => {
  if (!isValidObjectId(value)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
};

/**
 * Parse a non-negative finite number. Returns { ok, value, error }.
 */
const parseNonNegativeNumber = (value, fieldName) => {
  if (value === undefined || value === null || value === '') {
    return { ok: false, error: `${fieldName} is required` };
  }

  const number = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(number)) {
    return { ok: false, error: `${fieldName} must be a valid number` };
  }

  if (number < 0) {
    return { ok: false, error: `${fieldName} cannot be negative` };
  }

  return { ok: true, value: number };
};

/**
 * Normalize optional barcode: blank -> null, otherwise trimmed string.
 */
const normalizeBarcode = (barcode) => {
  if (barcode === undefined || barcode === null) {
    return null;
  }

  if (typeof barcode !== 'string') {
    return String(barcode).trim() || null;
  }

  const trimmed = barcode.trim();
  return trimmed === '' ? null : trimmed;
};

/**
 * Parse optional expiry date. Empty -> null. Invalid -> error.
 */
const parseOptionalDate = (value, fieldName = 'Expiry date') => {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { ok: false, error: `${fieldName} is not a valid date` };
  }

  return { ok: true, value: date };
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Sequelize LIKE escape for user search input (%, _, \\). */
const escapeLike = (text) =>
  String(text).replace(/[\\%_]/g, (ch) => `\\${ch}`);

module.exports = {
  isValidObjectId,
  assertValidObjectId,
  parseNonNegativeNumber,
  normalizeBarcode,
  parseOptionalDate,
  escapeRegex,
  escapeLike,
};
