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

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authentication required. Send Authorization: Bearer <token>.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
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
