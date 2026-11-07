import type { RequestHandler } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Rejects state-changing API requests that lack `X-Requested-With`.
 * Browsers only let another origin send a custom header after a CORS
 * preflight, which this server never approves, so plain HTML forms or
 * cross-origin scripts (including sibling subdomains that SameSite=Lax
 * treats as same-site) can't act with a signed-in user's session.
 */
export const requireXhr: RequestHandler = (req, _res, next) => {
  if (
    SAFE_METHODS.has(req.method) ||
    req.get('X-Requested-With') === 'XMLHttpRequest'
  ) {
    return next();
  }
  next({ status: 403, message: 'Missing X-Requested-With header.' });
};
