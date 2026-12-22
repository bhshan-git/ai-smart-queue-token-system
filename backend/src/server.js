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

const authRoutes = require('./routes/auth');
const centreRoutes = require('./routes/centres');
const tokenRoutes = require('./routes/tokens');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Health check — quick way to confirm the API is up.
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'ai-smart-queue-backend', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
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
  res.status(err.status || 500).json({ error: err.message || 'Internal server error.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`AI Smart Queue backend running on http://localhost:${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/api/health`);
  });
}

module.exports = app;
