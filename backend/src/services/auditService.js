const { getModels } = require('../models');

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'passwordConfirm',
  'currentPassword',
  'newPassword',
  'token',
  'accessToken',
  'refreshToken',
  'csrfToken',
  'authorization',
  'cookie',
  'secret',
  'apiKey',
  'idempotencyKey',
]);

/**
 * Best-effort client IP (supports common proxy headers).
 */
const getClientIp = (req) => {
  if (!req) return null;
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || null)?.toString().slice(0, 64) || null;
};

const getUserAgent = (req) => {
  const ua = req?.headers?.['user-agent'];
  if (typeof ua !== 'string') return null;
  return ua.slice(0, 300);
};

/**
 * Deep-clone plain data and strip secrets / oversized blobs.
 */
const sanitizeForAudit = (value, depth = 0) => {
  if (value == null) return value;
  if (depth > 4) return '[truncated]';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeForAudit(item, depth + 1));
  }
  if (typeof value === 'object') {
    if (typeof value.toJSON === 'function') {
      return sanitizeForAudit(value.toJSON(), depth + 1);
    }
    if (value.dataValues) {
      return sanitizeForAudit({ ...value.dataValues }, depth + 1);
    }
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key)) {
        out[key] = '[redacted]';
        continue;
      }
      if (key === 'password' || /password|token|secret|csrf/i.test(key)) {
        out[key] = '[redacted]';
        continue;
      }
      out[key] = sanitizeForAudit(val, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}…`;
  }
  return value;
};

/**
 * Pick a subset of fields for before/after snapshots.
 */
const pickFields = (source, fields) => {
  if (!source || !fields?.length) return null;
  const raw =
    typeof source.toJSON === 'function'
      ? source.toJSON()
      : source.dataValues
        ? { ...source.dataValues }
        : { ...source };
  const out = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(raw, field)) {
      out[field] = raw[field];
    }
  }
  return sanitizeForAudit(out);
};

/**
 * Append-only audit write. Never throws to callers — failures are logged
 * so business operations are not blocked by audit persistence issues.
 *
 * @param {object} options
 * @param {import('express').Request} [options.req]
 * @param {object} [options.user]
 * @param {string} options.action
 * @param {string} options.module
 * @param {string|number|null} [options.recordId]
 * @param {string|null} [options.recordRef]
 * @param {string} [options.description]
 * @param {object|null} [options.previousValues]
 * @param {object|null} [options.newValues]
 * @param {string} [options.status='success']
 * @param {object} [options.transaction] Sequelize transaction
 */
const writeAudit = async ({
  req,
  user,
  action,
  module,
  recordId = null,
  recordRef = null,
  description = '',
  previousValues = null,
  newValues = null,
  status = 'success',
  transaction = null,
} = {}) => {
  try {
    const actor = user || req?.user || null;
    const { AuditLog } = getModels();

    await AuditLog.create(
      {
        userId: actor?.id ?? actor?._id ?? null,
        username: actor?.username || '',
        userFullName: actor?.fullName || '',
        action,
        module,
        recordId:
          recordId == null || recordId === ''
            ? null
            : String(recordId).slice(0, 64),
        recordRef:
          recordRef == null || recordRef === ''
            ? null
            : String(recordRef).slice(0, 80),
        status: status || 'success',
        description: String(description || '').slice(0, 500),
        previousValues: sanitizeForAudit(previousValues),
        newValues: sanitizeForAudit(newValues),
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
      },
      transaction ? { transaction } : undefined
    );
  } catch (error) {
    console.error('[audit] Failed to write audit log:', error.message);
  }
};

module.exports = {
  writeAudit,
  sanitizeForAudit,
  pickFields,
  getClientIp,
  ACTION_TYPES: require('../models/AuditLog').ACTION_TYPES,
  MODULES: require('../models/AuditLog').MODULES,
};
