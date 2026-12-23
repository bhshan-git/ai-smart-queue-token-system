/**
 * routes/auth.js — Register & login.
 *
 *   POST /api/auth/register { name, email, password, role }
 *   POST /api/auth/login    { email, password }
 *   Both return { token, user: { id, name, email, role } }
 *
 * Passwords are hashed with bcryptjs (never stored in plain text).
 * The JWT is signed with JWT_SECRET (HS256) and expires in 1 day.
 *
 * Admin registration: choosing role "admin" at registration is ONLY
 * honoured in in-memory demo mode (no DATABASE_URL) or when
 * ALLOW_ADMIN_REGISTRATION=true is set in .env. With a real database
 * and no flag, every self-registered account is a citizen — admins
 * must be created by the operator, never self-assigned.
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

function signToken(user) {
  return jwt.sign(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '1d', algorithm: 'HS256' }
  );
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

// Pre-computed bcrypt hash compared against when the email does not
// exist, so login timing does not reveal whether an account exists.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

function adminRegistrationAllowed() {
  return process.env.ALLOW_ADMIN_REGISTRATION === 'true' || !db.USE_POSTGRES;
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    const wantsAdmin = req.body && req.body.role === 'admin';
    if (wantsAdmin && !adminRegistrationAllowed()) {
      return res.status(403).json({
        error: 'Admin accounts cannot be self-registered. Contact the system operator.',
      });
    }
    const role = wantsAdmin ? 'admin' : 'citizen';

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email and password are required.' });
    }
    if (String(name).trim().length < 2 || String(name).trim().length > 100) {
      return res.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
    }
    // Simple, bounded email shape check (no complex regex -> no ReDoS).
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim()) || String(email).length > 150) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (String(password).length < 8 || String(password).length > 100) {
      return res.status(400).json({ error: 'Password must be between 8 and 100 characters.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await db.findUserByEmail(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await db.createUser({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      role,
    });

    return res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required.' });
    }

    const user = await db.findUserByEmail(String(email).trim().toLowerCase());
    // Always run a bcrypt comparison (dummy hash if no such user) so
    // response timing does not reveal whether the email is registered.
    const matches = await bcrypt.compare(
      String(password),
      user ? user.passwordHash : DUMMY_HASH
    );
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (!matches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    return res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
