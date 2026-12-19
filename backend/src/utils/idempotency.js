const crypto = require('crypto');

const createIdempotencyLikeKey = () => {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idemp-${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
};

module.exports = {
  createIdempotencyLikeKey,
};
