const { ValidationError } = require('../utils/errors');

function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      const summaryMessage =
        details.length === 1
          ? details[0].message
          : details.map((item) => item.message).join(' • ');
      return next(new ValidationError(summaryMessage || 'Request validation failed', details));
    }
    req[source] = parsed.data;
    return next();
  };
}

module.exports = validate;
