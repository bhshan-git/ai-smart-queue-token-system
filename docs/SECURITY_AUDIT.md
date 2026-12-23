# Security Audit — AI Smart Queue and Token System

**Date:** 23 December 2026
**Auditor:** Doruuu Bhai (Muse), at the project owner's request
**Scope:** The complete codebase in this repository — React frontend
(`frontend/`), Node.js/Express backend (`backend/`), PostgreSQL schema
(`database/`), Python ML module (`ml/`), and the static GitHub Pages
demo (`index.html`). Audited against the 30 categories of the
"Ultimate Vibe Coding Security Audit Guide".
**Method:** Manual code review of every source file, fixes applied in
code, then a live smoke test of the backend in in-memory demo mode
(register/login, token booking, admin actions, CORS, rate limiting,
production-mode guards).

## Summary

| Status | Count |
|---|---|
| ✅ Pass | 10 |
| 🔧 Fixed during this audit | 7 |
| ⚠️ Needs attention (production) | 2 |
| ➖ Not applicable to this app | 11 |
| **Total** | **30** |

The most serious finding was **privilege escalation**: anyone could
register themselves as `admin` and control the queue. That is now
blocked whenever a real database is configured. The other fixes were
rate limiting, a CORS allowlist, security headers, JWT-secret
hardening, stricter input validation, and not leaking internal error
messages.

## Results by category

| # | Category | Status | Finding / fix |
|---|---|---|---|
| 1 | Broken Access Control | ✅ Pass | Admin actions (`call-next`, `served`, `no-show`) are enforced server-side by `requireAdmin` middleware; citizen routes require a valid JWT. Verified live: citizen calling `call-next` gets 403, unauthenticated booking gets 401. |
| 2 | IDOR / BOLA | ✅ Pass | `GET /api/tokens/my` is scoped to the logged-in user's id from the JWT; there is no endpoint to fetch another user's token by id. Admins finishing any token is intended counter behaviour. |
| 3 | Exposed API Keys | ✅ Pass | No API keys or secrets in frontend, backend, demo page, or ML code. The only frontend config is the backend base URL. |
| 4 | Price Manipulation | ➖ N/A | The app has no prices, cart, or checkout. |
| 5 | Negative Quantity Exploit | ➖ N/A | No quantity fields exist. Numeric ids are now validated as positive integers (see #30 fixes). |
| 6 | Fake Payment | ➖ N/A | No payments are taken anywhere in the system. |
| 7 | Coupon & Reward Abuse | ➖ N/A | No coupons, referrals, or rewards. The closest analogue — flooding the queue with tokens — is now capped (max 3 active tokens per user, one active token per centre+service). |
| 8 | Privilege Escalation | 🔧 Fixed | **Was vulnerable:** `POST /api/auth/register` honoured `role: "admin"` from anyone. Now admin self-registration is allowed only in in-memory demo mode (no `DATABASE_URL`, for viva/demo) or with `ALLOW_ADMIN_REGISTRATION=true`; otherwise it returns 403. Verified live in both modes. |
| 9 | Authentication & OTP Bypass | 🔧 Fixed | No OTP feature. Login/register had no throttling and a 6-character password minimum. Added: auth rate limit (30 attempts / 15 min / IP), password policy 8–100 chars, email/name validation, and a dummy bcrypt comparison so login timing does not reveal whether an email is registered. Passwords were already bcrypt-hashed (cost 10) and login errors were already generic. |
| 10 | Prompt Injection | ➖ N/A | No LLM or AI chat integration; the "AI" is a numeric waiting-time regression model that takes no free-text input. |
| 11 | Cross-Site Scripting (XSS) | ✅ Pass | React escapes rendered values by default and `dangerouslySetInnerHTML` is never used. The static demo escapes user-entered names/services with an `esc()` helper before inserting into `innerHTML` (verified in queue list, ticket, and activity log). |
| 12 | Malicious File Upload | ➖ N/A | No file upload or download functionality. |
| 13 | Environment Variable Exposure | 🔧 Fixed | `.env` was already gitignored and only `.env.example` is committed. Added production guidance to `.env.example` (strong secret generation, `NODE_ENV`, `CORS_ORIGIN`, `ALLOW_ADMIN_REGISTRATION`, `TRUST_PROXY`) and made the server refuse to start in production without a strong `JWT_SECRET`. |
| 14 | SQL / NoSQL Injection | ✅ Pass | All PostgreSQL queries use parameterized placeholders (`$1, $2, ...`); no string-built SQL anywhere. IDs are additionally validated as positive integers before reaching the DB layer. |
| 15 | JWT Vulnerabilities | 🔧 Fixed | **Was weak:** a hard-coded fallback secret was used when `JWT_SECRET` was unset, and expiry was 7 days. Now: production refuses to start without a 32+ character secret; outside production a random per-boot dev secret is generated with a warning; signing/verification pin `HS256`; expiry reduced to 1 day. |
| 16 | Rate Limit Bypass & DoS | 🔧 Fixed | No rate limiting existed. Added in-memory per-IP limits (auth 30/15 min, general API 600/15 min), a 10 KB JSON body limit, and the per-user active-token cap. Verified: repeated logins return 429 with `Retry-After`. |
| 17 | Row-Level Security Bypass | ➖ N/A | No Supabase/RLS; authorization is enforced in the API layer and queries are user-scoped. For production, use a least-privilege database user (see recommendations). |
| 18 | Predictable Security Tokens | ✅ Pass | Session tokens are signed JWTs, not guessable ids. Queue token numbers (RS-101, ...) are sequential **by design** — they are public display numbers, not credentials. `Math.random` is used only for demo simulation, never for security. |
| 19 | Cross-Site Request Forgery | ✅ Pass | Authentication uses an `Authorization: Bearer` header, not cookies, so browsers do not attach credentials automatically; CORS is now an explicit allowlist. If cookie auth is ever added, CSRF tokens + `SameSite` cookies become necessary. |
| 20 | CORS Misconfiguration | 🔧 Fixed | **Was allow-all** (`app.use(cors())`). Now an explicit allowlist (default `http://localhost:5173`, configurable via `CORS_ORIGIN`), limited methods/headers. Verified: unknown origin gets 403, frontend origin works. |
| 21 | Server-Side Request Forgery | ➖ N/A | The backend never fetches user-supplied URLs; there are no webhooks, proxies, or import-from-URL features. |
| 22 | Insecure Session Management | ⚠️ Needs attention | JWT is stored in `localStorage` (readable by any XSS, though no XSS was found) and there is no server-side revocation/logout invalidation. Expiry was reduced to 1 day in this audit. Production should move to `HttpOnly; Secure; SameSite` cookies with refresh-token rotation (see recommendations). |
| 23 | OAuth / SSO Vulnerabilities | ➖ N/A | No Google/GitHub/OAuth/SSO login; email + password only. |
| 24 | Prototype Pollution | ✅ Pass | Request bodies are destructured into explicit fields everywhere; no object merging of user input (`Object.assign`, spread of `req.body`) into models or config. |
| 25 | Regular Expression DoS | ✅ Pass | The only regex is a simple bounded email-shape check added in this audit; no nested-quantifier patterns on user input. |
| 26 | WebSocket Hijacking | ➖ N/A | No WebSockets; the frontend polls HTTP endpoints. |
| 27 | Server-Side Template Injection | ➖ N/A | No server-side templates; React JSX on the client, JSON from the API. |
| 28 | Dependency Vulnerabilities | ⚠️ Needs attention | Backend deps (express 4.19, jsonwebtoken 9, bcryptjs 2.4, pg 8.12, cors, dotenv) and frontend deps (react 18.3, vite 5.4) are from 2024 and should be updated and audited (`npm audit`) before any real deployment; the audit endpoint was unreachable from the audit environment, so no CVE check could be completed. A backend `package-lock.json` now exists; generate and commit one for the frontend too. Python `ml/requirements.txt` is unpinned, and `predict.py` loads a pickle model — only ever load a model file you trained yourself. |
| 29 | Mass Assignment | ✅ Pass | Create/update endpoints copy only allowlisted fields (`name/email/password`, `centreId/serviceId`); users cannot set `id`, `status`, `sequence`, or ownership. The one sensitive field, `role`, is now gated (see #8). |
| 30 | Security Misconfiguration | 🔧 Fixed | Added helmet-style security headers (CSP `default-src 'none'` for the JSON API, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, HSTS in production), disabled `X-Powered-By`, stopped leaking internal error messages (500s now return a generic message; details stay in server logs), and added the body-size limit. Note: Vite dev server uses `host: true` (LAN access for demo) — do not expose the dev server publicly. |

## Code changes made in this audit

- **`backend/src/middleware/security.js` (new)** — security headers,
  CORS allowlist options, in-memory per-IP rate limiter.
- **`backend/src/server.js`** — security headers, CORS allowlist,
  10 KB JSON limit, general + auth rate limits, `X-Powered-By` off,
  optional `TRUST_PROXY`, error handler that does not leak internals.
- **`backend/src/middleware/auth.js`** — JWT secret hardening
  (production requires 32+ char `JWT_SECRET`; random dev secret
  otherwise), `HS256` pinned on verification.
- **`backend/src/routes/auth.js`** — admin self-registration gated to
  demo mode / `ALLOW_ADMIN_REGISTRATION=true`; name/email/password
  validation; dummy-hash login timing protection; JWT expiry 1 day.
- **`backend/src/routes/tokens.js`** — positive-integer ID validation
  on all routes; anti-flooding cap (3 active tokens per user, one
  active token per centre+service).
- **`backend/.env.example`** — documented `NODE_ENV`, `CORS_ORIGIN`,
  `ALLOW_ADMIN_REGISTRATION`, `TRUST_PROXY` and secret generation.
- **`database/seed.sql`** — comment updated: creating the first admin
  with a real database requires temporarily setting
  `ALLOW_ADMIN_REGISTRATION=true`.
- **`frontend/src/components/Login.jsx`** — note shown when "Counter /
  Admin" is selected: admin registration is demo-mode only.
- **`backend/package-lock.json`** — generated during smoke testing;
  commit it for reproducible installs.

No new dependencies were added; demo mode (no `DATABASE_URL`) still
runs with `npm install && npm start`, including admin registration
for the counter-panel demo.

## Verification performed

Backend started in demo mode and tested end-to-end: health, centres
(with security headers, no `X-Powered-By`), CORS allow/deny, short
password and bad email rejected (400), citizen/admin registration,
wrong-password and unknown-email login (both generic 401), citizen
blocked from admin action (403), unauthenticated booking (401),
injection-shaped id rejected (400), token booking, duplicate active
token blocked (409), call-next → now-serving, mark served, predict
validation, board, unknown route (404), and auth rate limit (429).
Separately verified: production mode refuses to start without a
strong `JWT_SECRET`, and admin self-registration returns 403 when
`DATABASE_URL` is set. All backend files pass `node --check`.

## Remaining recommendations for production

1. **HTTPS everywhere** — terminate TLS at a reverse proxy (nginx /
   Caddy / cloud load balancer), set `NODE_ENV=production`,
   `TRUST_PROXY=1`, and a real `CORS_ORIGIN`.
2. **Session handling** — move the JWT to `HttpOnly; Secure;
   SameSite=Lax` cookies, add refresh-token rotation and a logout
   denylist; add CSRF protection at that point.
3. **Admin provisioning** — keep `ALLOW_ADMIN_REGISTRATION=false`;
   create admins via a one-off script or direct DB update by the
   operator, ideally with an audit log of admin actions.
4. **Dependencies** — update packages, run `npm audit` (backend and
   frontend), commit both lockfiles, pin Python requirements, and
   enable automated dependency scanning (e.g. Dependabot).
5. **Database** — least-privilege DB user for the app, backups, and
   consider a unique constraint preventing duplicate active tokens
   per user/service at the DB level (currently enforced in the API).
6. **Rate limiting at scale** — replace the in-memory limiter with a
   shared store (Redis) if running more than one server instance;
   add CAPTCHA or lockout backoff on repeated login failures.
7. **Account recovery** — if password reset is added, use
   cryptographically random, single-use, short-lived reset tokens
   stored hashed.
8. **ML model file** — treat `model.pkl` as trusted code (pickle);
   never load a model file from an untrusted source.
