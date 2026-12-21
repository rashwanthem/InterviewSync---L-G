const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { AuthError, ForbiddenError } = require('../utils/errors');
const asyncHandler = require('../utils/asyncHandler');

const requireAuth = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    throw new AuthError('Missing Bearer authentication token');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AuthError('Invalid or expired authentication token');
  }

  const user = await User.findById(payload.sub).lean();
  if (!user || !user.isActive) {
    throw new AuthError('Account is inactive or no longer exists');
  }

  req.user = user;
  next();
});

function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AuthError());
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ForbiddenError(`Requires role: ${allowedRoles.join(' or ')}`));
    }
    return next();
  };
}

module.exports = {
  requireAuth,
  requireRole,
};
