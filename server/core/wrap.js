// Passes errors from async Express handlers to Express instead of leaving
// an unhandled rejection.
export const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
