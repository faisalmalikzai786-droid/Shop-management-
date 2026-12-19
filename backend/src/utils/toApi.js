/**
 * Convert Sequelize instances / plain rows to API-shaped JSON.
 * Maps primary key `id` → `_id` (string) so the React client stays unchanged.
 */

const SKIP_KEYS = new Set(['id']);

const isPlainObject = (value) =>
  value !== null &&
  typeof value === 'object' &&
  !(value instanceof Date) &&
  !Buffer.isBuffer(value) &&
  !Array.isArray(value);

const unwrap = (value) => {
  if (value == null) return value;
  if (typeof value.toJSON === 'function') {
    return value.toJSON();
  }
  if (value.dataValues && typeof value.dataValues === 'object') {
    return { ...value.dataValues };
  }
  return value;
};

const toApiValue = (value) => {
  if (value == null) return value;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(toApiValue);
  if (typeof value === 'bigint') return value.toString();
  if (isPlainObject(value) || typeof value.toJSON === 'function') {
    return toApi(value);
  }
  return value;
};

/**
 * @param {object|Array|null} input Sequelize model instance, plain object, or array
 * @param {object} [options]
 * @param {string[]} [options.omit] Extra keys to drop
 */
const toApi = (input, options = {}) => {
  if (input == null) return input;
  if (Array.isArray(input)) {
    return input.map((item) => toApi(item, options));
  }

  const raw = unwrap(input);
  if (!isPlainObject(raw)) return raw;

  const omit = new Set([...(options.omit || []), ...SKIP_KEYS]);
  const out = {};

  if (Object.prototype.hasOwnProperty.call(raw, 'id') && raw.id != null) {
    out._id = String(raw.id);
  }

  for (const [key, value] of Object.entries(raw)) {
    if (omit.has(key)) continue;
    if (key === 'dataValues' || key === '_previousDataValues' || key === 'uniqno') {
      continue;
    }
    out[key] = toApiValue(value);
  }

  return out;
};

module.exports = { toApi };
