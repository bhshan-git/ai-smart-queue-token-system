/**
 * db.js — Data-access layer for the AI Smart Queue backend.
 *
 * Two modes, ONE interface (every route calls the same functions):
 *
 *  1. PostgreSQL mode — used when DATABASE_URL is set in .env.
 *     Uses the `pg` Pool. Create the tables with ../database/schema.sql
 *     and load the Satara centres with ../database/seed.sql first.
 *
 *  2. In-memory demo mode — used when DATABASE_URL is NOT set.
 *     Data lives in plain JavaScript arrays seeded with the four Satara
 *     centres below, so the project runs for a demo / viva with zero
 *     database setup:  npm install && npm start
 *     (Data resets when the server restarts — that is expected.)
 *
 * Exported functions (all async):
 *   Users:    createUser, findUserByEmail
 *   Centres:  listCentres, getCentreById, getServiceById
 *   Tokens:   createToken, getTokenById, listTokensByUser,
 *             listAllTokens, updateTokenStatus, getNextSequence
 */
const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;
const USE_POSTGRES = Boolean(DATABASE_URL);

const pool = USE_POSTGRES ? new Pool({ connectionString: DATABASE_URL }) : null;

if (USE_POSTGRES) {
  console.log('[db] PostgreSQL mode (DATABASE_URL is set)');
} else {
  console.log('[db] In-memory demo mode (DATABASE_URL not set) — seeded with Satara centres');
}

/* ------------------------------------------------------------------ */
/* Seed data (in-memory mode; mirrors database/seed.sql)               */
/* ------------------------------------------------------------------ */

const RATION_SERVICES = [
  { name: 'Monthly Ration', avgServiceMinutes: 8 },
  { name: 'New Ration Card', avgServiceMinutes: 20 },
  { name: 'Card Correction', avgServiceMinutes: 12 },
];

const OFFICE_SERVICES = [
  { name: 'Income Certificate', avgServiceMinutes: 15 },
  { name: 'Caste Certificate', avgServiceMinutes: 15 },
  { name: 'Domicile Certificate', avgServiceMinutes: 12 },
  { name: 'Aadhaar Correction', avgServiceMinutes: 10 },
];

// Service ids are unique across centres (1..14) so a serviceId alone
// identifies the service; each service also knows its centreId.
function buildSeedCentres() {
  const definitions = [
    { id: 1, name: 'Ration Shop Powai Naka', type: 'ration', prefix: 'RS', address: 'Powai Naka, Satara, Maharashtra', counters: 2, services: RATION_SERVICES },
    { id: 2, name: 'Ration Shop Rajwada', type: 'ration', prefix: 'RS', address: 'Rajwada, Satara, Maharashtra', counters: 2, services: RATION_SERVICES },
    { id: 3, name: 'Tehsil Office Satara', type: 'office', prefix: 'TO', address: 'Tehsil Office, Satara, Maharashtra', counters: 4, services: OFFICE_SERVICES },
    { id: 4, name: 'Maha e-Seva Kendra Satara', type: 'office', prefix: 'MS', address: 'Maha e-Seva Kendra, Satara, Maharashtra', counters: 3, services: OFFICE_SERVICES },
  ];

  let nextServiceId = 1;
  return definitions.map((centre) => ({
    ...centre,
    services: centre.services.map((service) => ({
      id: nextServiceId++,
      centreId: centre.id,
      name: service.name,
      avgServiceMinutes: service.avgServiceMinutes,
    })),
  }));
}

const memory = {
  users: [],
  centres: buildSeedCentres(),
  tokens: [],
  nextUserId: 1,
  nextTokenId: 1,
};

/* ------------------------------------------------------------------ */
/* Row mappers (PostgreSQL snake_case -> API camelCase)                */
/* ------------------------------------------------------------------ */

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
  };
}

function mapTokenRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    centreId: row.centre_id,
    serviceId: row.service_id,
    tokenNumber: row.token_number,
    sequence: row.sequence,
    status: row.status,
    bookedAt: row.booked_at,
    calledAt: row.called_at,
    servedAt: row.served_at,
  };
}

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

async function createUser({ name, email, passwordHash, role }) {
  if (USE_POSTGRES) {
    const { rows } = await pool.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING *',
      [name, email, passwordHash, role]
    );
    return mapUserRow(rows[0]);
  }
  const user = { id: memory.nextUserId++, name, email, passwordHash, role };
  memory.users.push(user);
  return { ...user };
}

async function findUserByEmail(email) {
  if (USE_POSTGRES) {
    const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    return mapUserRow(rows[0]);
  }
  const user = memory.users.find((u) => u.email === email);
  return user ? { ...user } : null;
}

/* ------------------------------------------------------------------ */
/* Centres & services                                                  */
/* ------------------------------------------------------------------ */

async function listCentres() {
  if (USE_POSTGRES) {
    const centres = (await pool.query('SELECT * FROM centres ORDER BY id')).rows;
    const services = (await pool.query('SELECT * FROM services ORDER BY id')).rows;
    return centres.map((centre) => ({
      id: centre.id,
      name: centre.name,
      type: centre.type,
      prefix: centre.prefix,
      address: centre.address,
      counters: centre.counters,
      services: services
        .filter((s) => s.centre_id === centre.id)
        .map((s) => ({
          id: s.id,
          centreId: s.centre_id,
          name: s.name,
          avgServiceMinutes: s.avg_service_minutes,
        })),
    }));
  }
  // Return copies so callers cannot mutate the seed data.
  return memory.centres.map((centre) => ({
    ...centre,
    services: centre.services.map((s) => ({ ...s })),
  }));
}

async function getCentreById(centreId) {
  const centres = await listCentres();
  return centres.find((c) => c.id === Number(centreId)) || null;
}

async function getServiceById(serviceId) {
  if (USE_POSTGRES) {
    const { rows } = await pool.query('SELECT * FROM services WHERE id = $1', [serviceId]);
    if (!rows[0]) return null;
    return {
      id: rows[0].id,
      centreId: rows[0].centre_id,
      name: rows[0].name,
      avgServiceMinutes: rows[0].avg_service_minutes,
    };
  }
  for (const centre of memory.centres) {
    const service = centre.services.find((s) => s.id === Number(serviceId));
    if (service) return { ...service };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

/**
 * Next token sequence for a centre for TODAY.
 * Sequences start at 101 each day, e.g. RS-101, RS-102, ... TO-101.
 */
async function getNextSequence(centreId) {
  if (USE_POSTGRES) {
    const { rows } = await pool.query(
      `SELECT COALESCE(MAX(sequence), 100) + 1 AS next
       FROM tokens
       WHERE centre_id = $1 AND booked_date = CURRENT_DATE`,
      [centreId]
    );
    return rows[0].next;
  }
  const today = new Date().toDateString();
  const todays = memory.tokens.filter(
    (t) => t.centreId === Number(centreId) && new Date(t.bookedAt).toDateString() === today
  );
  return todays.length === 0 ? 101 : Math.max(...todays.map((t) => t.sequence)) + 1;
}

async function createToken({ userId, centreId, serviceId, tokenNumber, sequence }) {
  if (USE_POSTGRES) {
    const { rows } = await pool.query(
      `INSERT INTO tokens (user_id, centre_id, service_id, token_number, sequence, status)
       VALUES ($1, $2, $3, $4, $5, 'waiting') RETURNING *`,
      [userId, centreId, serviceId, tokenNumber, sequence]
    );
    return mapTokenRow(rows[0]);
  }
  const token = {
    id: memory.nextTokenId++,
    userId,
    centreId: Number(centreId),
    serviceId: Number(serviceId),
    tokenNumber,
    sequence,
    status: 'waiting',
    bookedAt: new Date().toISOString(),
    calledAt: null,
    servedAt: null,
  };
  memory.tokens.push(token);
  return { ...token };
}

async function getTokenById(tokenId) {
  if (USE_POSTGRES) {
    const { rows } = await pool.query('SELECT * FROM tokens WHERE id = $1', [tokenId]);
    return mapTokenRow(rows[0]);
  }
  const token = memory.tokens.find((t) => t.id === Number(tokenId));
  return token ? { ...token } : null;
}

async function listTokensByUser(userId) {
  if (USE_POSTGRES) {
    const { rows } = await pool.query(
      'SELECT * FROM tokens WHERE user_id = $1 ORDER BY booked_at DESC',
      [userId]
    );
    return rows.map(mapTokenRow);
  }
  return memory.tokens
    .filter((t) => t.userId === userId)
    .sort((a, b) => new Date(b.bookedAt) - new Date(a.bookedAt))
    .map((t) => ({ ...t }));
}

async function listAllTokens() {
  if (USE_POSTGRES) {
    const { rows } = await pool.query('SELECT * FROM tokens ORDER BY booked_at ASC, id ASC');
    return rows.map(mapTokenRow);
  }
  return [...memory.tokens]
    .sort((a, b) => new Date(a.bookedAt) - new Date(b.bookedAt) || a.id - b.id)
    .map((t) => ({ ...t }));
}

/**
 * Update a token's status: waiting | now-serving | served | no-show.
 * ('near-turn' is never stored — it is derived from tokensAhead <= 2.)
 */
async function updateTokenStatus(tokenId, status) {
  if (USE_POSTGRES) {
    const { rows } = await pool.query(
      `UPDATE tokens
       SET status = $1,
           called_at = CASE WHEN $1 = 'now-serving' THEN NOW() ELSE called_at END,
           served_at = CASE WHEN $1 = 'served' THEN NOW() ELSE served_at END
       WHERE id = $2
       RETURNING *`,
      [status, tokenId]
    );
    return mapTokenRow(rows[0]);
  }
  const token = memory.tokens.find((t) => t.id === Number(tokenId));
  if (!token) return null;
  token.status = status;
  if (status === 'now-serving') token.calledAt = new Date().toISOString();
  if (status === 'served') token.servedAt = new Date().toISOString();
  return { ...token };
}

module.exports = {
  pool,
  USE_POSTGRES,
  createUser,
  findUserByEmail,
  listCentres,
  getCentreById,
  getServiceById,
  getNextSequence,
  createToken,
  getTokenById,
  listTokensByUser,
  listAllTokens,
  updateTokenStatus,
};
