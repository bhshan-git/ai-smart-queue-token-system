-- =====================================================================
-- AI Smart Queue and Token System for Ration Shops and Government Offices
-- PostgreSQL schema
-- Student: Bhushan Mahavir Niprul, Third-Year B.Tech (AI & DS),
--          Yashoda Technical Campus, Satara
--
-- Usage:
--   psql -d smart_queue -f schema.sql
--   psql -d smart_queue -f seed.sql
-- Then set DATABASE_URL in backend/.env and start the backend.
-- (Without DATABASE_URL the backend runs on its in-memory demo store.)
-- =====================================================================

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    email         VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,               -- bcrypt hash, never plain text
    role          VARCHAR(20) NOT NULL DEFAULT 'citizen'
                  CHECK (role IN ('citizen', 'admin')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS centres (
    id        SERIAL PRIMARY KEY,
    name      VARCHAR(150) NOT NULL,
    type      VARCHAR(20) NOT NULL CHECK (type IN ('ration', 'office')),
    prefix    VARCHAR(5) NOT NULL,             -- token prefix, e.g. RS / TO / MS
    address   TEXT NOT NULL,
    counters  INT NOT NULL DEFAULT 1 CHECK (counters > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS services (
    id                  SERIAL PRIMARY KEY,
    centre_id           INT NOT NULL REFERENCES centres (id) ON DELETE CASCADE,
    name                VARCHAR(100) NOT NULL,
    avg_service_minutes INT NOT NULL CHECK (avg_service_minutes > 0),
    UNIQUE (centre_id, name)
);

CREATE TABLE IF NOT EXISTS tokens (
    id           SERIAL PRIMARY KEY,
    user_id      INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    centre_id    INT NOT NULL REFERENCES centres (id) ON DELETE CASCADE,
    service_id   INT NOT NULL REFERENCES services (id) ON DELETE CASCADE,
    token_number VARCHAR(20) NOT NULL,         -- e.g. RS-101, TO-101
    sequence     INT NOT NULL,                 -- per-centre, per-day, starts at 101
    status       VARCHAR(20) NOT NULL DEFAULT 'waiting'
                 CHECK (status IN ('waiting', 'now-serving', 'served', 'no-show')),
                 -- 'near-turn' is derived in the API (<= 2 tokens ahead), not stored
    booked_date  DATE NOT NULL DEFAULT CURRENT_DATE,
    booked_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    called_at    TIMESTAMPTZ,
    served_at    TIMESTAMPTZ,
    UNIQUE (centre_id, booked_date, sequence)
);

-- Indexes for the queries the API runs most:
-- live queue per centre, a user's tokens, and the daily sequence lookup.
CREATE INDEX IF NOT EXISTS idx_tokens_centre_status ON tokens (centre_id, status);
CREATE INDEX IF NOT EXISTS idx_tokens_user          ON tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_tokens_centre_date   ON tokens (centre_id, booked_date);
CREATE INDEX IF NOT EXISTS idx_services_centre      ON services (centre_id);
CREATE INDEX IF NOT EXISTS idx_users_email          ON users (email);
