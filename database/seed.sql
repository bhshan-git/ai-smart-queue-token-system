-- =====================================================================
-- Seed data: four Satara centres and their services.
-- Run after schema.sql:
--   psql -d smart_queue -f seed.sql
-- This mirrors the in-memory seed in backend/src/db.js, so the demo
-- and the PostgreSQL version behave identically.
-- =====================================================================

INSERT INTO centres (id, name, type, prefix, address, counters) VALUES
    (1, 'Ration Shop Powai Naka',    'ration', 'RS', 'Powai Naka, Satara, Maharashtra',          2),
    (2, 'Ration Shop Rajwada',       'ration', 'RS', 'Rajwada, Satara, Maharashtra',             2),
    (3, 'Tehsil Office Satara',      'office', 'TO', 'Tehsil Office, Satara, Maharashtra',       4),
    (4, 'Maha e-Seva Kendra Satara', 'office', 'MS', 'Maha e-Seva Kendra, Satara, Maharashtra',  3)
ON CONFLICT (id) DO NOTHING;

-- Ration-shop services (centres 1 and 2)
INSERT INTO services (id, centre_id, name, avg_service_minutes) VALUES
    (1, 1, 'Monthly Ration',    8),
    (2, 1, 'New Ration Card',  20),
    (3, 1, 'Card Correction',  12),
    (4, 2, 'Monthly Ration',    8),
    (5, 2, 'New Ration Card',  20),
    (6, 2, 'Card Correction',  12)
ON CONFLICT (id) DO NOTHING;

-- Government-office services (centres 3 and 4)
INSERT INTO services (id, centre_id, name, avg_service_minutes) VALUES
    (7,  3, 'Income Certificate',   15),
    (8,  3, 'Caste Certificate',    15),
    (9,  3, 'Domicile Certificate', 12),
    (10, 3, 'Aadhaar Correction',   10),
    (11, 4, 'Income Certificate',   15),
    (12, 4, 'Caste Certificate',    15),
    (13, 4, 'Domicile Certificate', 12),
    (14, 4, 'Aadhaar Correction',   10)
ON CONFLICT (id) DO NOTHING;

-- Keep SERIAL sequences ahead of the manually inserted ids.
SELECT setval('centres_id_seq',  (SELECT MAX(id) FROM centres));
SELECT setval('services_id_seq', (SELECT MAX(id) FROM services));

-- ---------------------------------------------------------------------
-- Admin user:
-- The easiest way to create the admin is through the API itself, so the
-- password is bcrypt-hashed by the backend:
--
--   POST /api/auth/register
--   { "name": "Admin", "email": "admin@smartqueue.local",
--     "password": "your-strong-password", "role": "admin" }
--
-- NOTE: with DATABASE_URL set, admin self-registration is blocked unless
-- ALLOW_ADMIN_REGISTRATION=true is set in backend/.env. Set it only long
-- enough to create the first admin, then turn it back off.
-- (In in-memory demo mode, register the admin again after each restart.)
-- Do NOT insert a plain-text password into the users table directly.
-- ---------------------------------------------------------------------
