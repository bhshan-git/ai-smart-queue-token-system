/**
 * routes/tokens.js — Token booking, live board and admin counter actions.
 *
 *   POST /api/tokens                (citizen) book a token
 *   GET  /api/tokens/my             (auth)    my tokens with live status
 *   GET  /api/tokens/board          (public)  now-serving board per centre
 *   GET  /api/tokens/predict        (public)  predicted wait before booking
 *   POST /api/tokens/call-next      (admin)   call the next waiting token
 *   POST /api/tokens/:id/served     (admin)   mark token as served
 *   POST /api/tokens/:id/no-show    (admin)   mark token as no-show
 *
 * Token status lifecycle:
 *   waiting -> near-turn (derived: <= 2 tokens ahead) -> now-serving
 *           -> served | no-show
 * Only waiting / now-serving / served / no-show are stored in the DB;
 * 'near-turn' is computed on the fly so it is always up to date.
 */
const express = require('express');
const db = require('../db');
const { authMiddleware, requireAdmin } = require('../middleware/auth');
const { predictWaitMinutes } = require('../utils/predictWait');

const router = express.Router();

/* ----------------------------- helpers ----------------------------- */

// IDs must be positive integers; anything else is a bad request, never
// passed through to the database layer.
function parsePositiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Anti-abuse: one citizen cannot flood the queue with tokens.
const MAX_ACTIVE_TOKENS_PER_USER = 3;

/** Active tokens (waiting or now-serving) at a centre, in booking order. */
function activeTokensAt(tokens, centreId) {
  return tokens.filter(
    (t) => t.centreId === centreId && (t.status === 'waiting' || t.status === 'now-serving')
  );
}

/**
 * How many active tokens are ahead of `token` at its centre.
 * A token that is now-serving (or already finished) has 0 ahead.
 */
function tokensAheadOf(token, allTokens) {
  if (token.status !== 'waiting') return 0;
  return activeTokensAt(allTokens, token.centreId).filter((t) => t.id < token.id).length;
}

/** Stored status + derived 'near-turn'. */
function displayStatus(token, tokensAhead) {
  if (token.status === 'waiting' && tokensAhead <= 2) return 'near-turn';
  return token.status;
}

/** Build the API response object for one token. */
async function describeToken(token, allTokens) {
  const [centre, service] = await Promise.all([
    db.getCentreById(token.centreId),
    db.getServiceById(token.serviceId),
  ]);
  const tokensAhead = tokensAheadOf(token, allTokens);
  const predictedWaitMinutes =
    token.status === 'waiting'
      ? predictWaitMinutes({
          tokensAhead,
          counters: centre ? centre.counters : 1,
          avgServiceMinutes: service ? service.avgServiceMinutes : 10,
        })
      : 0;

  return {
    id: token.id,
    tokenNumber: token.tokenNumber,
    centreId: token.centreId,
    centreName: centre ? centre.name : null,
    serviceId: token.serviceId,
    serviceName: service ? service.name : null,
    status: displayStatus(token, tokensAhead),
    tokensAhead,
    predictedWaitMinutes,
    expectedTurnTime: new Date(Date.now() + predictedWaitMinutes * 60000).toISOString(),
    bookedAt: token.bookedAt,
  };
}

/* --------------------------- citizen routes ------------------------ */

// Book a token: POST /api/tokens { centreId, serviceId }
router.post('/', authMiddleware, async (req, res, next) => {
  try {
    const centreId = parsePositiveInt(req.body && req.body.centreId);
    const serviceId = parsePositiveInt(req.body && req.body.serviceId);
    if (!centreId || !serviceId) {
      return res.status(400).json({ error: 'centreId and serviceId must be positive integers.' });
    }

    const centre = await db.getCentreById(centreId);
    if (!centre) return res.status(404).json({ error: 'Centre not found.' });

    const service = await db.getServiceById(serviceId);
    if (!service || service.centreId !== centre.id) {
      return res.status(404).json({ error: 'Service not found at this centre.' });
    }

    // Queue-flooding guard: cap active tokens per user, and allow only
    // one active token for the same centre + service.
    const myTokens = await db.listTokensByUser(req.user.id);
    const myActive = myTokens.filter(
      (t) => t.status === 'waiting' || t.status === 'now-serving'
    );
    if (myActive.length >= MAX_ACTIVE_TOKENS_PER_USER) {
      return res.status(429).json({
        error: `You already have ${MAX_ACTIVE_TOKENS_PER_USER} active tokens. Please use or finish them first.`,
      });
    }
    if (myActive.some((t) => t.centreId === centre.id && t.serviceId === service.id)) {
      return res.status(409).json({
        error: 'You already have an active token for this service at this centre.',
      });
    }

    // Per-centre, per-day sequence starting at 101, e.g. RS-101 / TO-101.
    const sequence = await db.getNextSequence(centre.id);
    const tokenNumber = `${centre.prefix}-${sequence}`;

    const token = await db.createToken({
      userId: req.user.id,
      centreId: centre.id,
      serviceId: service.id,
      tokenNumber,
      sequence,
    });

    const allTokens = await db.listAllTokens();
    return res.status(201).json(await describeToken(token, allTokens));
  } catch (err) {
    return next(err);
  }
});

// My tokens with live status: GET /api/tokens/my
router.get('/my', authMiddleware, async (req, res, next) => {
  try {
    const [myTokens, allTokens] = await Promise.all([
      db.listTokensByUser(req.user.id),
      db.listAllTokens(),
    ]);
    const result = await Promise.all(myTokens.map((t) => describeToken(t, allTokens)));
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

/* ---------------------------- public routes ------------------------ */

// Live board for display screens: GET /api/tokens/board
router.get('/board', async (req, res, next) => {
  try {
    const [centres, tokens] = await Promise.all([db.listCentres(), db.listAllTokens()]);

    const board = centres.map((centre) => {
      const active = activeTokensAt(tokens, centre.id);
      const serving = active.find((t) => t.status === 'now-serving');
      const waiting = active.filter((t) => t.status === 'waiting');
      return {
        centreId: centre.id,
        centreName: centre.name,
        nowServing: serving ? serving.tokenNumber : null,
        nextTokens: waiting.slice(0, 5).map((t) => t.tokenNumber),
        queueLength: waiting.length,
      };
    });

    return res.json(board);
  } catch (err) {
    return next(err);
  }
});

// Predicted wait before booking:
// GET /api/tokens/predict?centreId=1&serviceId=1
router.get('/predict', async (req, res, next) => {
  try {
    const centreId = parsePositiveInt(req.query.centreId);
    const serviceId = parsePositiveInt(req.query.serviceId);
    if (!centreId || !serviceId) {
      return res.status(400).json({ error: 'centreId and serviceId must be positive integers.' });
    }

    const centre = await db.getCentreById(centreId);
    if (!centre) return res.status(404).json({ error: 'Centre not found.' });

    const service = await db.getServiceById(serviceId);
    if (!service || service.centreId !== centre.id) {
      return res.status(404).json({ error: 'Service not found at this centre.' });
    }

    const tokens = await db.listAllTokens();
    const tokensAhead = activeTokensAt(tokens, centre.id).length;

    return res.json({
      centreId: centre.id,
      serviceId: service.id,
      tokensAhead,
      predictedWaitMinutes: predictWaitMinutes({
        tokensAhead,
        counters: centre.counters,
        avgServiceMinutes: service.avgServiceMinutes,
      }),
    });
  } catch (err) {
    return next(err);
  }
});

/* ---------------------------- admin routes ------------------------- */

// Call the next waiting token at a centre:
// POST /api/tokens/call-next { centreId } -> { calledToken }
router.post('/call-next', authMiddleware, requireAdmin, async (req, res, next) => {
  try {
    const centreId = parsePositiveInt(req.body && req.body.centreId);
    if (!centreId) return res.status(400).json({ error: 'centreId must be a positive integer.' });

    const centre = await db.getCentreById(centreId);
    if (!centre) return res.status(404).json({ error: 'Centre not found.' });

    const tokens = await db.listAllTokens();
    const nextToken = tokens.find(
      (t) => t.centreId === centre.id && t.status === 'waiting'
    );
    if (!nextToken) {
      return res.status(404).json({ error: 'No waiting tokens at this centre.' });
    }

    const called = await db.updateTokenStatus(nextToken.id, 'now-serving');
    const allTokens = await db.listAllTokens();
    return res.json({ calledToken: await describeToken(called, allTokens) });
  } catch (err) {
    return next(err);
  }
});

// Mark served / no-show: POST /api/tokens/:id/served | /:id/no-show
async function finishToken(req, res, next, status) {
  try {
    const tokenId = parsePositiveInt(req.params.id);
    if (!tokenId) return res.status(400).json({ error: 'Token id must be a positive integer.' });
    const token = await db.getTokenById(tokenId);
    if (!token) return res.status(404).json({ error: 'Token not found.' });
    if (token.status === 'served' || token.status === 'no-show') {
      return res.status(409).json({ error: `Token is already ${token.status}.` });
    }
    const updated = await db.updateTokenStatus(token.id, status);
    const allTokens = await db.listAllTokens();
    return res.json({ token: await describeToken(updated, allTokens) });
  } catch (err) {
    return next(err);
  }
}

router.post('/:id/served', authMiddleware, requireAdmin, (req, res, next) =>
  finishToken(req, res, next, 'served')
);

router.post('/:id/no-show', authMiddleware, requireAdmin, (req, res, next) =>
  finishToken(req, res, next, 'no-show')
);

module.exports = router;
