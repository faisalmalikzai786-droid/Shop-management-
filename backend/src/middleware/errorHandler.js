/**
 * Central error handler for Express.
 * Maps Sequelize validation / unique-constraint errors to clear client messages.
 */
const notFound = (req, res, next) => {
  const error = new Error(`Not found - ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
};

const uniqueFieldMessage = (err) => {
  const fields = [
    ...(err.fields ? Object.keys(err.fields) : []),
    err.parent?.sqlMessage || '',
  ]
    .join(' ')
    .toLowerCase();

  if (fields.includes('barcode')) {
    return 'A product with this barcode already exists';
  }
  if (fields.includes('username')) {
    return 'A user with this username already exists';
  }
  if (fields.includes('operationkey') || fields.includes('operation_key')) {
    return 'This inventory operation was already recorded';
  }
  if (fields.includes('phone')) {
    return 'A customer with this phone number already exists';
  }
  if (fields.includes('name')) {
    return 'A record with this name already exists';
  }
  return 'A record with this unique value already exists';
};

const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal server error';
  let errors;

  if (err.name === 'SequelizeValidationError' || err.name === 'ValidationError') {
    statusCode = 400;
    errors = (err.errors || []).map((e) => e.message);
    message = errors.length ? errors.join('. ') : message;
  }

  if (err.name === 'SequelizeUniqueConstraintError') {
    statusCode = 409;
    message = uniqueFieldMessage(err);
  }

  if (err.name === 'SequelizeForeignKeyConstraintError') {
    statusCode = 400;
    message = 'Related record not found or cannot be modified';
  }

  if (err.name === 'SequelizeDatabaseError' && /Incorrect|invalid/i.test(message)) {
    statusCode = 400;
  }

  // Legacy mongoose duplicate key (if any residual)
  if (err.code === 11000) {
    statusCode = 409;
    message = uniqueFieldMessage(err);
  }

  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid or missing authentication token.';
  }
  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Session expired. Please log in again.';
  }

  const payload = {
    success: false,
    message,
  };

  if (errors) {
    payload.errors = errors;
  }

  if (err.details) {
    payload.details = err.details;
  }

  if (process.env.NODE_ENV === 'development' && statusCode === 500) {
    payload.stack = err.stack;
  }

  res.status(statusCode).json(payload);
};

module.exports = {
  notFound,
  errorHandler,
};
