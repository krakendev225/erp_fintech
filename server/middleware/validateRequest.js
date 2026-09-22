/**
 * Express middleware wrapper for request validation schemas.
 * Accepts a schema function or validation config object:
 * { body: (body) => details[], params: (params) => details[], query: (query) => details[] }
 * 
 * Returns HTTP 400 Bad Request if validation fails, returning a standardized payload:
 * { success: false, error: "Validation error: [summary]", details: [...] }
 */
export function validateRequest(schema) {
  return (req, res, next) => {
    const details = [];

    if (schema.params) {
      const paramErrors = schema.params(req.params || {});
      if (paramErrors && paramErrors.length > 0) {
        details.push(...paramErrors);
      }
    }

    if (schema.query) {
      const queryErrors = schema.query(req.query || {});
      if (queryErrors && queryErrors.length > 0) {
        details.push(...queryErrors);
      }
    }

    if (schema.body) {
      const bodyErrors = schema.body(req.body || {});
      if (bodyErrors && bodyErrors.length > 0) {
        details.push(...bodyErrors);
      }
    }

    if (details.length > 0) {
      const firstMessage = details[0].message;
      return res.status(400).json({
        success: false,
        error: `Validation error: ${firstMessage}`,
        details,
      });
    }

    next();
  };
}
