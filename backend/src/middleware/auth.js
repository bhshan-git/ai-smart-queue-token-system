/**
 * auth.js — JWT authentication middleware.
 *
 * The client sends the token issued at login/register as:
 *     Authorization: Bearer <token>
 *
 * `authMiddleware` verifies it and attaches the decoded user
 * ({ id, name, email, role }) to `req.user`.
 * `requireAdmin` additionally restricts a route to role === 'admin'
 * (used for call-next / served / no-show).
 */
const jwt = require('jsonwebtoken');

const crypto = require('crypto');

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

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authentication required. Send Authorization: Bearer <token>.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    req.user = {
      id: decoded.id,
      name: decoded.name,
      email: decoded.email,
      role: decoded.role,
    };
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

module.exports = { authMiddleware, requireAdmin, JWT_SECRET };
