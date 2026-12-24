/**
 * routes/centres.js — List centres with live queue information.
 *
 *   GET /api/centres
 *   -> [{ id, name, type, address, counters, nowServing,
 *         queueLength, avgWaitMinutes,
 *         services: [{ id, name, avgServiceMinutes }] }]
 *
 *   GET /api/centres/:id/forecast   (public, like the queue board)
 *   -> { centre: { id, name }, date,
 *        forecast: [{ hour, label, crowdLevel, expectedQueue,
 *                     predictedWaitMinutes }]   // 13 entries, 8 AM–8 PM
 *        bestTime: { hour, label, predictedWaitMinutes, windowLabel },
 *        currentHour: { ...forecast entry for now, clamped to 8..20 } }
 *
 * Both routes sit under the global /api rate limiter in server.js.
 */
const express = require('express');
const db = require('../db');
const { predictWaitMinutes } = require('../utils/predictWait');
const { forecastCrowd, FIRST_HOUR, LAST_HOUR } = require('../utils/forecastCrowd');

const router = express.Router();

// IDs must be positive integers; anything else is a bad request, never
// passed through to the database layer. (Same helper as routes/tokens.js.)
function parsePositiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

router.get('/', async (req, res, next) => {
  try {
    const [centres, tokens] = await Promise.all([db.listCentres(), db.listAllTokens()]);

    const result = centres.map((centre) => {
      const centreTokens = tokens.filter((t) => t.centreId === centre.id);
      const serving = centreTokens.find((t) => t.status === 'now-serving');
      const waiting = centreTokens.filter((t) => t.status === 'waiting');

      // Average service time across this centre's services, for a
      // rough "if you join now" wait estimate.
      const avgServiceMinutes = centre.services.length
        ? centre.services.reduce((sum, s) => sum + s.avgServiceMinutes, 0) / centre.services.length
        : 10;

      return {
        id: centre.id,
        name: centre.name,
        type: centre.type,
        address: centre.address,
        counters: centre.counters,
        nowServing: serving ? serving.tokenNumber : null,
        queueLength: waiting.length,
        avgWaitMinutes: predictWaitMinutes({
          tokensAhead: waiting.length,
          counters: centre.counters,
          avgServiceMinutes,
        }),
        services: centre.services.map((s) => ({
          id: s.id,
          name: s.name,
          avgServiceMinutes: s.avgServiceMinutes,
        })),
      };
    });

    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

// Today's crowd forecast, 8 AM–8 PM: GET /api/centres/:id/forecast
// Public (no auth), like the queue board, so citizens can pick a
// quiet time before booking. Covered by the global /api rate limit.
router.get('/:id/forecast', async (req, res, next) => {
  try {
    const centreId = parsePositiveInt(req.params.id);
    if (!centreId) {
      return res.status(400).json({ error: 'Centre id must be a positive integer.' });
    }

    const centre = await db.getCentreById(centreId);
    if (!centre) return res.status(404).json({ error: 'Centre not found.' });

    const now = new Date();
    const { forecast, bestTime } = forecastCrowd(centre, now);
    const clampedHour = Math.min(LAST_HOUR, Math.max(FIRST_HOUR, now.getHours()));
    // Local calendar date (YYYY-MM-DD), not UTC, so early-morning IST
    // requests still show today's date.
    const date = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');

    return res.json({
      centre: { id: centre.id, name: centre.name },
      date,
      forecast,
      bestTime,
      currentHour: forecast.find((entry) => entry.hour === clampedHour),
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
