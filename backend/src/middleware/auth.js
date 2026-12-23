/**
 * auth.js — JWT authentication middleware.
 *
 * Session transport (round-2 hardening): the JWT is issued ONLY as an
 * HttpOnly cookie (`auth_token`), so browser JavaScript — and therefore
 * any XSS payload — cannot read or steal it. The cookie is
 * SameSite=Lax, Path=/api, and Secure in production (HTTPS).
 *
 * `Authorization: Bearer <token>` is still accepted for non-browser API
 * clients and automated tests, but the web frontend never sees or
 * stores the token (it was previously kept in localStorage).
 *
 * Revocation: every token carries a unique `jti`. POST /api/auth/logout
 * adds the jti to a server-side denylist, so a logged-out token is
 * rejected immediately instead of staying valid until expiry. The
 * denylist is in-memory (single-server/demo scope); a multi-server
 * production deployment should move it to Redis or a DB table.
 *
 * CSRF: cookie-authenticated state-changing requests must come from an
 * allowlisted Origin (when the browser sends one). Combined with
 * SameSite=Lax and the CORS allowlist, a malicious site cannot ride
 * the cookie.
 */
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { allowedOrigins } = require('./security');

// JWT signing secret. In production a strong JWT_SECRET MUST be set in
// .env — the server refuses to start without one. Outside production a
// random per-boot secret is generated so the demo runs with zero setup
// (tokens simply stop working when the server restarts).
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters in production.');
  }
  console.warn('[security] JWT_SECRET not set (or too short) — using a random dev-only secret. Set JWT_SECRET in .env for real use.');
  JWT_SECRET = crypto.randomBytes(32).toString('hex');
}

const COOKIE_NAME = 'auth_token';
const TOKEN_TTL_SECONDS = 24 * 60 * 60; // 1 day, matches JWT expiresIn

/* ------------------------- revocation denylist ------------------------ */

// jti -> expiry (epoch ms). Entries are dropped once the token would
// have expired anyway, so the map stays small.
const revokedJtis = new Map();

function revokeToken(jti, expEpochSeconds) {
  if (!jti) return;
  const until = expEpochSeconds ? expEpochSeconds * 1000 : Date.now() + TOKEN_TTL_SECONDS * 1000;
  revokedJtis.set(jti, until);
}

function isRevoked(jti) {
  if (!jti) return false;
  const until = revokedJtis.get(jti);
  if (!until) return false;
  if (until <= Date.now()) {
    revokedJtis.delete(jti);
    return false;
  }
  return true;
}

// Periodic cleanup so the denylist cannot grow forever.
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [jti, until] of revokedJtis) {
    if (until <= now) revokedJtis.delete(jti);
  }
}, 60 * 60 * 1000);
if (sweep.unref) sweep.unref();

/* ------------------------------ cookies ------------------------------- */

function cookieOptions() {
  return {
    httpOnly: true, // not readable from JavaScript (XSS cannot steal it)
    sameSite: 'lax', // not sent on cross-site POSTs (CSRF defence)
    secure: process.env.NODE_ENV === 'production', // HTTPS-only in prod
    path: '/api',
    maxAge: TOKEN_TTL_SECONDS * 1000,
  };
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, cookieOptions());
}

function clearAuthCookie(res) {
  const { maxAge, ...options } = cookieOptions();
  res.clearCookie(COOKIE_NAME, options);
}

// Minimal Cookie-header parser (avoids a cookie-parser dependency).
function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return null;
}

/* ----------------------------- middleware ----------------------------- */

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, bearerToken] = header.split(' ');
  const cookieToken = readCookie(req, COOKIE_NAME);
  const token = scheme === 'Bearer' && bearerToken ? bearerToken : cookieToken;
  const viaCookie = !(scheme === 'Bearer' && bearerToken) && Boolean(cookieToken);

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  // CSRF guard: a cookie-authenticated write request from a browser
  // must originate from an allowlisted frontend origin.
  if (viaCookie && req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.origin;
    if (origin && !allowedOrigins().includes(origin)) {
      return res.status(403).json({ error: 'Origin not allowed.' });
    }
  }

  try {
    // Pinning HS256 means a tampered payload (e.g. role citizen->admin)
    // or an alg=none token fails signature verification.
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (isRevoked(decoded.jti)) {
      return res.status(401).json({ error: 'Session has been logged out. Please log in again.' });
    }
    req.user = {
      id: decoded.id,
      name: decoded.name,
      email: decoded.email,
      role: decoded.role,
    };
    req.auth = { jti: decoded.jti, exp: decoded.exp };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  return next();
}

module.exports = {
  authMiddleware,
  requireAdmin,
  JWT_SECRET,
  COOKIE_NAME,
  TOKEN_TTL_SECONDS,
  setAuthCookie,
  clearAuthCookie,
  revokeToken,
};
