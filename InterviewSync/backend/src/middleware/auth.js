const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { USER_STATUS } = require('../constants/domain');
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

  // Always re-check the live database record so deleted or disabled users are blocked immediately.
  const user = await User.findById(payload.sub).lean();
  if (!user) {
    throw new AuthError('Account no longer exists');
  }

  const isDisabled = user.status === USER_STATUS.DISABLED || user.isActive === false;
  if (isDisabled && !user.onboardingPending) {
    throw new AuthError('Account has been disabled by an administrator');
  }

  req.user = user;
  next();
});

function authorizeRoles(...allowedRoles) {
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
  authorizeRoles,
  requireRole: authorizeRoles,
};
