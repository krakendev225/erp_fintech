/**
 * Centralized Express Error Handling Middleware.
 * Receives errors passed via next(err), formats standard error responses,
 * and conceals sensitive stack traces in production (NODE_ENV === 'production').
 */
export function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode;

  if (!status) {
    if (err.notFound || (err.message && /not found/i.test(err.message))) {
      status = 404;
    } else if (err.code === 'P2002') {
      status = 409;
    } else if (
      err.name === 'PrismaClientValidationError' ||
      (err.message &&
      (err.message.includes('required') ||
        err.message.includes('invalid') ||
        err.message.includes('Invalid') ||
        err.message.includes('Cannot') ||
        err.message.includes('Insufficient') ||
        err.message.includes('Unbalanced') ||
        err.message.includes('already exists') ||
        err.message.includes('does not match') ||
        err.message.includes('prohibited') ||
        err.message.includes('is not a') ||
        err.message.includes('is inactive') ||
        err.message.includes('Maximum available')))
    ) {
      status = 400;
    } else {
      status = 500;
    }
  }

  // Handle specific Prisma / Database Conflict Errors
  if (err.code === 'P2002') {
    status = 409;
    err.message = `Resource conflict: A record with that ${err.meta?.target ? err.meta.target.join(', ') : 'unique key'} already exists.`;
  }

  const isProduction = process.env.NODE_ENV === 'production';

  // Log error details server-side
  if (status === 500) {
    console.error(`[ERROR 500] Unhandled Exception at ${req.method} ${req.originalUrl}:`, err);
  } else {
    console.warn(`[ERROR ${status}] at ${req.method} ${req.originalUrl}: ${err.message}`);
  }

  // Construct client response payload
  const errorResponse = {
    success: false,
    error: status === 500 && isProduction
      ? 'Internal server error. Please contact system administrator.'
      : err.message || 'An unexpected error occurred.',
  };

  if (err.details && Array.isArray(err.details)) {
    errorResponse.details = err.details;
  }

  if (!isProduction && status === 500 && err.stack) {
    errorResponse.stack = err.stack;
  }

  return res.status(status).json(errorResponse);
}
