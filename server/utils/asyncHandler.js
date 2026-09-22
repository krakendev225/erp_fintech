/**
 * Higher-order utility wrapping async Express route handlers.
 * Automatically catches unhandled promise rejections and forwards them to next(err).
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
