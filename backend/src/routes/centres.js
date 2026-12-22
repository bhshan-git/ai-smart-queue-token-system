/**
 * routes/centres.js — List centres with live queue information.
 *
 *   GET /api/centres
 *   -> [{ id, name, type, address, counters, nowServing,
 *         queueLength, avgWaitMinutes,
 *         services: [{ id, name, avgServiceMinutes }] }]
 */
const express = require('express');
const db = require('../db');
const { predictWaitMinutes } = require('../utils/predictWait');

const router = express.Router();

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

module.exports = router;
