/**
 * security.js — Small, dependency-free security middleware.
 *
 * Added after the security audit (see docs/SECURITY_AUDIT.md):
 *   - securityHeaders : helmet-style response headers
 *   - corsOptions     : explicit origin allowlist (was allow-all)
 *   - rateLimit       : in-memory per-IP limiter for auth + API routes
 *
 * For a real multi-server production deployment, replace the in-memory
 * rate limiter with a shared store (e.g. Redis) and terminate HTTPS
 * at a reverse proxy.
 */

// Origins allowed to call the API from a browser. Override in .env:
//   CORS_ORIGIN=https://your-frontend.example,https://admin.example
const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

function allowedOrigins() {
  const fromEnv = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return fromEnv.length > 0 ? fromEnv : DEFAULT_ORIGINS;
}

const corsOptions = {
  origin(origin, callback) {
    // Non-browser clients (curl, Postman, health checks) send no Origin.
    if (!origin || allowedOrigins().includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS.'));
  },
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  // Allow the browser to send/receive the HttpOnly auth cookie.
  // Safe because origin is an explicit allowlist, never '*'.
  credentials: true,
};

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  // API only returns JSON; forbid everything else if a browser renders it.
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return next();
}

/**
 * Fixed-window per-IP rate limiter.
 * @param {Object} options
 * @param {number} options.windowMs  Window length in milliseconds.
 * @param {number} options.max       Max requests per IP per window.
 * @param {string} options.message   Error message when limited.
 */
function rateLimit({ windowMs, max, message }) {
  const hits = new Map(); // ip -> { count, resetAt }

  // Periodically drop expired entries so the map cannot grow forever.
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(ip);
    }
  }, windowMs);
  if (sweep.unref) sweep.unref();

  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    let entry = hits.get(ip);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(ip, entry);
    }
    entry.count += 1;

    if (entry.count > max) {
      const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({ error: message || 'Too many requests. Please try again later.' });
    }
    return next();
  };
}

module.exports = { corsOptions, securityHeaders, rateLimit, allowedOrigins };
