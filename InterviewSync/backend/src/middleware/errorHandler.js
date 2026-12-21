const { AppError } = require('../utils/errors');

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Cannot ${req.method} ${req.originalUrl}`,
    },
  });
}

function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  // MongoDB duplicate key conflict (e.g., partial unique index double-booking guard)
  if (err && err.code === 11000) {
    return res.status(409).json({
      success: false,
      error: {
        code: 'CONFLICT_DUPLICATE',
        message: 'A concurrent or duplicate allocation blocked this request.',
        details: err.keyPattern || undefined,
      },
    });
  }

  if (err && err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_ID',
        message: `Invalid identifier for field "${err.path}"`,
      },
    });
  }

  console.error('[error]', err);
  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred',
    },
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
