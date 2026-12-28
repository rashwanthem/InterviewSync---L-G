const mongoose = require('mongoose');
const { ValidationError } = require('../utils/errors');

function validateObjectId(...paramNames) {
  return (req, _res, next) => {
    for (const paramName of paramNames) {
      const value = req.params[paramName];
      if (!value || !mongoose.Types.ObjectId.isValid(value)) {
        return next(new ValidationError(`Invalid identifier format for "${paramName}"`));
      }
    }
    return next();
  };
}

module.exports = validateObjectId;
