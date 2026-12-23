/**
 * server.js — Entry point for the AI Smart Queue backend API.
 *
 * Project : AI Smart Queue and Token System for Ration Shops
 *           and Government Offices
 * Student : Bhushan Mahavir Niprul
 *           Third-Year B.Tech (AI & DS), Yashoda Technical Campus, Satara
 *
 * Run:  npm install && npm start        (http://localhost:5000)
 * Without DATABASE_URL in .env it runs on the in-memory demo store
 * seeded with Satara centres — see src/db.js.
 */
require('dotenv').config();

const express = require('express');
const cors = require('cors');

const { corsOptions, securityHeaders, rateLimit } = require('./middleware/security');
const authRoutes = require('./routes/auth');
const centreRoutes = require('./routes/centres');
const tokenRoutes = require('./routes/tokens');

const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
// Behind a trusted reverse proxy in production, set TRUST_PROXY=1 so
// rate limiting sees the real client IP. Off by default (spoofable).
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(cors(corsOptions));
// Small body limit: this API only accepts tiny JSON payloads.
app.use(express.json({ limit: '10kb' }));
// General API rate limit (auth routes get a stricter one below).
// Limits are env-overridable so automated security tests can use a low
// threshold; production defaults stay 600 (API) / 30 (auth) per 15 min.
const apiRateLimitMax = Number(process.env.API_RATE_LIMIT_MAX) || 600;
const authRateLimitMax = Number(process.env.AUTH_RATE_LIMIT_MAX) || 30;
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, max: apiRateLimitMax }));

// Health check — quick way to confirm the API is up.
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'ai-smart-queue-backend', time: new Date().toISOString() });
});

app.use(
  '/api/auth',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: authRateLimitMax,
    message: 'Too many login/register attempts. Please try again in 15 minutes.',
  }),
  authRoutes
);
app.use('/api/centres', centreRoutes);
app.use('/api/tokens', tokenRoutes);

// 404 for unknown API routes.
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Central error handler (routes pass errors here via next(err)).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  // Malformed / oversized JSON from the client.
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    return res.status(400).json({ error: 'Invalid request body.' });
  }
  if (err.message === 'Origin not allowed by CORS.') {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  const status = err.status || 500;
  // Never leak internal error details (SQL errors, stack traces) to clients.
  return res.status(status).json({
    error: status < 500 ? err.message : 'Internal server error.',
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`AI Smart Queue backend running on http://localhost:${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/api/health`);
  });
}

module.exports = app;
