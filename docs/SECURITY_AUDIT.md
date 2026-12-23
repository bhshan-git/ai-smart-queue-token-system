# Security Audit — AI Smart Queue and Token System

**Project:** AI Smart Queue and Token System for Ration Shops and Government Offices  
**Student:** Bhushan Mahavir Niprul, Third-Year B.Tech (AI & DS), Yashoda Technical Campus, Satara  
**Audit dates:** 23 December 2026 (Round 1 + Round 2 hardening)  
**Scope:** React frontend (`frontend/`), Node.js/Express backend (`backend/`), PostgreSQL schema (`database/`), Python ML module (`ml/`), static GitHub Pages demo (`index.html`).  
**Method:** Manual review of every source file against the 30 categories of the "Ultimate Vibe Coding Security Audit Guide", fixes applied in code, then automated security regression tests replaying the attacks (`backend/tests/security.test.js`, **15/15 passing**) plus a frontend production build. Irrelevant checks are marked Not Applicable with the reason; anything not actually verified is marked Unverified — nothing is claimed secure without evidence.

## Summary

| Status | Count |
|---|---|
| ✅ Pass (already secure) | 9 |
| 🔧 Fixed during audit | 10 |
| ➖ Not applicable to this app | 11 |
| **Total** | **30** |

Round 1 found and fixed 7 issues (worst: anyone could self-register as admin). Round 2 closed the 2 remaining "Needs Attention" items — session management (JWT moved from localStorage to an HttpOnly cookie with server-side logout revocation) and dependencies (updated to latest same-major versions, both lockfiles committed; the `npm audit` CVE endpoint was blocked in the audit environment, so that one scan remains honestly **unverified** — see #28). Round 2 also added the 15-test regression suite and this guide-format report.

## Video attacks — re-verified one by one

Each attack shown in the reference video, checked against this codebase:

| Video attack | Verdict in this project |
|---|---|
| Admin dashboard / broken access control | #1 — requireAdmin server-side; citizen -> 403 (tested) |
| IDOR: change user ID, see others' data | #2 — queries scoped to JWT user id; B cannot see/finish A's token (tested) |
| API key theft from browser | #3 — no keys client-side; session cookie HttpOnly (tested) |
| Price manipulation | #4 — no prices/checkout in this app |
| Negative quantity | #5 — no quantities; ids positive-integer validated (tested) |
| Fake payment | #6 — no payments in this app |
| Coupon reuse | #7 — no coupons; queue flooding capped, duplicate -> 409 (tested) |
| Privilege escalation (register as admin) | #8 — blocked with real DB, 403 (tested); demo-mode only for viva |
| OTP bypass | #9 — no OTP; login rate-limited + bcrypt + generic errors (tested) |
| Prompt injection | #10 — no AI chat; numeric ML model only |
| SQL injection login bypass | #14 — parameterized queries; injection logins -> 401 (tested) |
| Malicious file upload | #12 — no uploads in this app |
| .env exposure | #13 — .env gitignored, only .env.example committed |
| JWT payload edit user->admin | #15 — HS256 signature verify; forged/alg-none -> 401 (tested) |
| Rate-limit bypass / spam | #16 — per-IP limits; 429 verified (tested) |
| RLS bypass | #17 — no Supabase/RLS; API-layer authorization (IDOR tested) |
| Password-reset token abuse | #18 — no reset feature; session jti is crypto-random, logout revokes (tested) |

## Findings (guide report format)

### 1. Broken Access Control

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `backend/src/routes/tokens.js:225,267,271` |
| **Description** | Admin counter actions must be enforced on the server, not just hidden in the UI (video: opening the admin dashboard directly). |
| **Evidence** | `router.post('/call-next', authMiddleware, requireAdmin, ...)` — same guard on served/no-show; booking/my-tokens require auth (tokens.js:93,146). |
| **Impact** | A citizen controlling the queue (calling/finishing any token). |
| **Recommended fix** | Already enforced server-side in round 1; kept and regression-tested in round 2. |
| **Test result** | Test: citizen call-next -> 403; unauthenticated booking -> 401. PASS (15/15 suite). |
| **Status** | **Pass** |

### 2. IDOR / BOLA

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `backend/src/routes/tokens.js:146; backend/src/db.js listTokensByUser` |
| **Description** | Changing an ID in the request must not expose another user's data (video: change user ID, see someone else's account). |
| **Evidence** | `GET /api/tokens/my` is scoped to `req.user.id` from the verified JWT; no endpoint fetches a token by id for citizens. Admin finishing any token is intended counter behaviour, behind requireAdmin. |
| **Impact** | Privacy leak / tampering with other citizens' tokens. |
| **Recommended fix** | User-scoped queries only; ownership comes from the token, never from client-supplied ids. |
| **Test result** | Test: user B's /my does not contain user A's token; B finishing A's token -> 403. PASS. |
| **Status** | **Pass** |

### 3. Exposed API Keys

| Field | Detail |
|---|---|
| **Severity** | Critical |
| **Affected file** | `frontend/src/api.js; index.html; ml/` |
| **Description** | Secret keys in browser code can be stolen from DevTools/network tab (video: API key theft). |
| **Evidence** | Code search found no API keys/secrets in frontend, demo page, backend or ML code. The only frontend config is the backend base URL; the JWT is no longer even sent to page JS (HttpOnly cookie, round 2). |
| **Impact** | Attacker uses your paid APIs / impersonates the app. |
| **Recommended fix** | No secrets client-side; server secrets only in .env (gitignored). |
| **Test result** | Manual code search + cookie test (token absent from response body). PASS. |
| **Status** | **Pass** |

### 4. Price Manipulation

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `— (no such feature)` |
| **Description** | Client-edited prices at checkout (video). |
| **Evidence** | This app has no prices, cart or checkout — tokens are free queue numbers. |
| **Impact** | None in this app. |
| **Recommended fix** | Not applicable. If payments are ever added, compute totals server-side. |
| **Test result** | Feature absence verified by code review. |
| **Status** | **Not Applicable** |

### 5. Negative Quantity Exploit

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/routes/tokens.js:29` |
| **Description** | Negative/zero quantities manipulating totals (video). |
| **Evidence** | No quantity fields exist. All numeric ids pass `parsePositiveInt` (tokens.js:29) — negative or injection-shaped ids are 400. |
| **Impact** | None in this app. |
| **Recommended fix** | Positive-integer validation on every id (round 1). |
| **Test result** | Test: centreId -5 and '1 OR 1=1' -> 400. PASS. |
| **Status** | **Not Applicable** |

### 6. Fake Payment

| Field | Detail |
|---|---|
| **Severity** | Critical |
| **Affected file** | `— (no such feature)` |
| **Description** | Marking orders paid without real payment (video). |
| **Evidence** | No payment integration anywhere in the system. |
| **Impact** | None in this app. |
| **Recommended fix** | Not applicable. Future payments must verify webhooks server-side. |
| **Test result** | Feature absence verified by code review. |
| **Status** | **Not Applicable** |

### 7. Coupon & Reward Abuse

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/routes/tokens.js:35,115` |
| **Description** | Reusing coupons/rewards beyond limits (video). |
| **Evidence** | No coupons/referrals/rewards. Closest analogue — flooding the queue with tokens — is capped: max 3 active tokens/user and one active token per centre+service (409). |
| **Impact** | Queue flooding / denial of service to genuine citizens. |
| **Recommended fix** | Anti-flooding caps added round 1. |
| **Test result** | Test: duplicate active token -> 409. PASS. |
| **Status** | **Not Applicable** |

### 8. Privilege Escalation

| Field | Detail |
|---|---|
| **Severity** | Critical |
| **Affected file** | `backend/src/routes/auth.js:60,68` |
| **Description** | Registering yourself as admin (video). This was REAL in round 1: register honoured role:'admin' from anyone. |
| **Evidence** | `adminRegistrationAllowed()` — admin self-registration only in in-memory demo mode (viva) or ALLOW_ADMIN_REGISTRATION=true; with DATABASE_URL set it returns 403 (auth.js:68). |
| **Impact** | Full queue control by any stranger. |
| **Recommended fix** | Gate added round 1; regression test added round 2. Production: operator creates admins. |
| **Test result** | Test: DATABASE_URL set + role admin -> 403; demo mode admin still works. PASS. |
| **Status** | **Fixed** |

### 9. Authentication & OTP Bypass

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `backend/src/routes/auth.js:56,95; backend/src/server.js:48` |
| **Description** | Brute-forcing login / bypassing OTP (video). No OTP feature exists; password login is the surface. |
| **Evidence** | bcrypt hashing cost 10 (auth.js:95); auth rate limit 30/15min/IP (server.js:48); password policy 8-100 chars; generic 401 errors; dummy-hash compare so timing does not reveal registered emails (auth.js:56). |
| **Impact** | Account takeover by password guessing. |
| **Recommended fix** | Rate limit + policy + timing protection (round 1). |
| **Test result** | Tests: SQLi logins -> 401; repeated logins -> 429. PASS. |
| **Status** | **Fixed** |

### 10. Prompt Injection

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `— (no such feature)` |
| **Description** | Manipulating an AI chatbot into leaking data/actions (video). |
| **Evidence** | No LLM/chat integration. The 'AI' is a numeric waiting-time regression (ml/) taking no free-text input. |
| **Impact** | None in this app. |
| **Recommended fix** | Not applicable. |
| **Test result** | Feature absence verified by code review. |
| **Status** | **Not Applicable** |

### 11. Cross-Site Scripting (XSS)

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `frontend/src/*; index.html:401,436` |
| **Description** | Stored/reflected script execution in another user's browser. |
| **Evidence** | React escapes values by default; `dangerouslySetInnerHTML` never used (searched). Static demo escapes names/services via `esc()` before innerHTML (index.html:401,436). Round 2: even if XSS existed, it cannot read the HttpOnly session cookie. |
| **Impact** | Session theft, actions as the victim. |
| **Recommended fix** | Framework escaping + esc() + HttpOnly cookie (defence in depth). |
| **Test result** | Code search; cookie HttpOnly test. PASS. |
| **Status** | **Pass** |

### 12. Malicious File Upload

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `— (no such feature)` |
| **Description** | Uploading executable/malicious files (video). |
| **Evidence** | No upload or download functionality; JSON bodies capped at 10 KB (server.js). |
| **Impact** | None in this app. |
| **Recommended fix** | Not applicable. |
| **Test result** | Feature absence verified by code review. |
| **Status** | **Not Applicable** |

### 13. Environment Variable Exposure

| Field | Detail |
|---|---|
| **Severity** | Critical |
| **Affected file** | `.gitignore; backend/.env.example; backend/src/middleware/auth.js` |
| **Description** | .env committed to Git leaking DB credentials (video). |
| **Evidence** | .env is gitignored; only .env.example (placeholders) is committed. Production refuses to start without a 32+ char JWT_SECRET; dev uses a random per-boot secret. Round 2 documented rate-limit env overrides in .env.example. |
| **Impact** | Database/secret compromise. |
| **Recommended fix** | Gitignore + secret-strength guard + documented example file. |
| **Test result** | Round 1 verified prod refuses weak secret; repo contains no .env. |
| **Status** | **Fixed** |

### 14. SQL / NoSQL Injection

| Field | Detail |
|---|---|
| **Severity** | Critical |
| **Affected file** | `backend/src/db.js:120,132,178,207,223` |
| **Description** | Login bypass with ' OR '1'='1 (video). |
| **Evidence** | Every PostgreSQL query uses parameterized placeholders ($1,$2,...); no string-built SQL anywhere in db.js. Ids are also positive-integer validated before the DB layer. |
| **Impact** | Auth bypass, data theft/destruction. |
| **Recommended fix** | Parameterized queries throughout. |
| **Test result** | Test: three injection-shaped emails + injection password -> all 401. PASS. |
| **Status** | **Pass** |

### 15. JWT Vulnerabilities

| Field | Detail |
|---|---|
| **Severity** | Critical |
| **Affected file** | `backend/src/middleware/auth.js:140` |
| **Description** | Editing JWT payload role user->admin and reusing it (video). |
| **Evidence** | `jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] })` (auth.js:140) — tampered payload or alg=none fails signature check. Strong secret enforced in prod; expiry 1 day; unique jti per session (round 2). |
| **Impact** | Admin impersonation. |
| **Recommended fix** | Algorithm pinning + secret hardening (round 1) + jti (round 2). |
| **Test result** | Test: forged role=admin payload -> 401; alg=none -> 401. PASS. |
| **Status** | **Fixed** |

### 16. Rate Limit Bypass & DoS

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/middleware/security.js:61; backend/src/server.js:39,48` |
| **Description** | Unlimited requests crashing the app / brute force (video). |
| **Evidence** | Per-IP fixed-window limiter: auth 30/15min, API 600/15min, 10 KB body cap, per-user token cap. TRUST_PROXY off by default so X-Forwarded-For cannot spoof IPs. Limits env-overridable for tests (round 2). |
| **Impact** | Downtime, credential stuffing. |
| **Recommended fix** | Limiter + body cap (round 1); test hooks (round 2). Multi-server prod: move to Redis. |
| **Test result** | Test: 8 logins against limit 5 -> 429. PASS. |
| **Status** | **Fixed** |

### 17. Row-Level Security Bypass

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `— (no Supabase/RLS)` |
| **Description** | Bypassing database row policies to read others' rows (video). |
| **Evidence** | No Supabase/RLS. Authorization is in the API layer; queries are user-scoped (see #2). DB credentials never reach the browser. |
| **Impact** | None via RLS in this app. |
| **Recommended fix** | Not applicable. Production: least-privilege DB user. |
| **Test result** | Architecture review; IDOR test. PASS for the equivalent risk. |
| **Status** | **Not Applicable** |

### 18. Predictable Security Tokens

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/routes/auth.js:40; backend/src/middleware/auth.js` |
| **Description** | Guessable reset/session tokens (video: password-reset token abuse). |
| **Evidence** | No password-reset feature exists. Sessions are signed JWTs with crypto-random jti (randomUUID, auth.js:40) and random dev secret (randomBytes). Queue numbers RS-101... are public display numbers by design, not credentials. Math.random is demo-simulation only. |
| **Impact** | Session/reset hijack if tokens were guessable — they are not. |
| **Recommended fix** | Cryptographic randomness for all security values. |
| **Test result** | Code review. If reset is added: hashed, single-use, short-lived tokens (see recommendations). |
| **Status** | **Pass** |

### 19. Cross-Site Request Forgery

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/middleware/auth.js:132` |
| **Description** | Malicious site riding the logged-in session. |
| **Evidence** | Round 1: Bearer header only, so CSRF did not apply. Round 2 moved to cookies, so added: SameSite=Lax cookie + Origin allowlist check on cookie-authenticated writes (auth.js:132) + CORS allowlist. |
| **Impact** | Unwanted actions as the victim (e.g. booking/cancelling). |
| **Recommended fix** | SameSite=Lax + Origin check (round 2). |
| **Test result** | Test: cookie-auth POST with foreign Origin -> 403. PASS. |
| **Status** | **Fixed** |

### 20. CORS Misconfiguration

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/middleware/security.js:18,29,38` |
| **Description** | Any website calling the API with the user's credentials. |
| **Evidence** | Explicit origin allowlist (default localhost:5173, CORS_ORIGIN env); credentials:true only with that allowlist, never '*'; methods/headers limited (security.js:29,38). |
| **Impact** | Cross-origin data theft. |
| **Recommended fix** | Allowlist (round 1); credentials scoped to it (round 2). |
| **Test result** | Test: evil origin -> 403; frontend origin -> 200 + allow-credentials. PASS. |
| **Status** | **Fixed** |

### 21. Server-Side Request Forgery

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `— (no such feature)` |
| **Description** | Server fetching attacker-supplied internal URLs. |
| **Evidence** | Backend never fetches user-supplied URLs; no webhooks/proxies/import-from-URL. |
| **Impact** | None in this app. |
| **Recommended fix** | Not applicable. |
| **Test result** | Feature absence verified by code review. |
| **Status** | **Not Applicable** |

### 22. Insecure Session Management

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `backend/src/middleware/auth.js:80,81,141; backend/src/routes/auth.js:47,138; frontend/src/api.js` |
| **Description** | Round-1 Needs Attention: JWT in localStorage (XSS-readable) and no logout revocation. |
| **Evidence** | Round 2 fix: JWT issued ONLY as HttpOnly + SameSite=Lax cookie (Secure in production, Path=/api, 1-day expiry); token removed from response body and from frontend storage (only display profile kept); POST /api/auth/logout revokes the session jti server-side (denylist, auth.js:141) and clears the cookie; GET /api/auth/me validates restored sessions. |
| **Impact** | Session theft via XSS; replay after logout. |
| **Recommended fix** | HttpOnly cookie + server-side revocation + CSRF Origin check. Remaining: denylist is in-memory (single server); no refresh-token rotation — 1-day expiry is the bound. |
| **Test result** | Tests: cookie HttpOnly/SameSite, no token in body; logout then replay -> 401; admin/citizen flows still work. PASS. |
| **Status** | **Fixed** |

### 23. OAuth / SSO Vulnerabilities

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `— (no such feature)` |
| **Description** | Broken Google/GitHub login validation. |
| **Evidence** | Email+password only; no OAuth/SSO. |
| **Impact** | None in this app. |
| **Recommended fix** | Not applicable. |
| **Test result** | Feature absence verified by code review. |
| **Status** | **Not Applicable** |

### 24. Prototype Pollution

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/routes/auth.js; backend/src/routes/tokens.js` |
| **Description** | Merging user JSON into objects to overwrite prototypes. |
| **Evidence** | Bodies are destructured into explicit fields everywhere; no Object.assign/spread of req.body into models or config. |
| **Impact** | Logic/auth bypass in vulnerable apps. |
| **Recommended fix** | Explicit field extraction. |
| **Test result** | Code review. PASS. |
| **Status** | **Pass** |

### 25. Regular Expression DoS

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/routes/auth.js (email check)` |
| **Description** | Catastrophic-backtracking regex freezing the server. |
| **Evidence** | Only regex is a simple bounded email-shape check with a 150-char length cap; no nested quantifiers on user input. |
| **Impact** | CPU exhaustion. |
| **Recommended fix** | Bounded pattern + length limits. |
| **Test result** | Code review. PASS. |
| **Status** | **Pass** |

### 26. WebSocket Hijacking

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `— (no such feature)` |
| **Description** | Unauthenticated real-time channel access. |
| **Evidence** | No WebSockets; frontend polls HTTP endpoints. |
| **Impact** | None in this app. |
| **Recommended fix** | Not applicable. |
| **Test result** | Feature absence verified by code review. |
| **Status** | **Not Applicable** |

### 27. Server-Side Template Injection

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `— (no such feature)` |
| **Description** | User input executed as a server template. |
| **Evidence** | No server-side templates; React JSX on client, JSON from API. |
| **Impact** | None in this app. |
| **Recommended fix** | Not applicable. |
| **Test result** | Feature absence verified by code review. |
| **Status** | **Not Applicable** |

### 28. Dependency Vulnerabilities

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/package.json; frontend/package.json; ml/requirements.txt` |
| **Description** | Round-1 Needs Attention: 2024-era package versions, no frontend lockfile, unpinned Python deps, CVE scan not completed. |
| **Evidence** | Round 2 updates (latest within same major, registry reachable): express 4.19.2->4.22.3, jsonwebtoken 9.0.2->9.0.3, pg 8.12->8.23.1, cors 2.8.5->2.8.6, dotenv 16.4.5->16.6.1, vite 5.4.0->5.4.21, @vitejs/plugin-react 4.3.1->4.7.0; react 18.3.1 already latest 18.x; bcryptjs stays 2.4.3 (3.x is a major bump — plan separately). Both lockfiles now committed (frontend/package-lock.json generated). ml/requirements.txt pinned to compatible ranges. Frontend production build verified after update. |
| **Impact** | Known-CVE exploitation via outdated packages. |
| **Recommended fix** | Updated + lockfiles + pinned ranges. HONEST LIMIT: `npm audit` CVE endpoint returned 403 policy_denied in this environment, so the CVE scan itself is UNVERIFIED — run `npm audit` in backend/ and frontend/ on a normal network before real deployment, and enable Dependabot. |
| **Test result** | Install + backend tests 15/15 + frontend build PASS on new versions; CVE scan UNVERIFIED (endpoint blocked). |
| **Status** | **Fixed (CVE scan unverified)** |

### 29. Mass Assignment

| Field | Detail |
|---|---|
| **Severity** | High |
| **Affected file** | `backend/src/routes/auth.js; backend/src/routes/tokens.js:93` |
| **Description** | Setting protected fields (role, status, owner) via request body. |
| **Evidence** | Endpoints copy only allowlisted fields (name/email/password; centreId/serviceId). Users cannot set id/status/sequence/ownership; the one sensitive field, role, is gated (see #8). |
| **Impact** | Privilege/data manipulation. |
| **Recommended fix** | Field allowlists everywhere. |
| **Test result** | Code review + privilege-escalation test. PASS. |
| **Status** | **Pass** |

### 30. Security Misconfiguration

| Field | Detail |
|---|---|
| **Severity** | Medium |
| **Affected file** | `backend/src/middleware/security.js:41; backend/src/server.js:26` |
| **Description** | Debug info, missing headers, verbose errors in production. |
| **Evidence** | Helmet-style headers (CSP default-src 'none', X-Frame-Options DENY, nosniff, Referrer-Policy, HSTS in prod), X-Powered-By off, generic 500 messages, 10 KB body limit, prod secret guard. Note: Vite dev server host:true is for LAN demo only — never expose dev server publicly. |
| **Impact** | Information disclosure, clickjacking, MIME sniffing. |
| **Recommended fix** | Headers + error hygiene (round 1), kept in round 2. |
| **Test result** | Test: headers present, X-Powered-By absent. PASS. |
| **Status** | **Fixed** |

## Pre-Deployment Security Checklist (15 points)

**10 done, 4 not applicable, 1 partial** of 15.

| # | Check | Status |
|---|---|---|
| 1 | All API endpoints have appropriate authorization | ✅ Done — authMiddleware/requireAdmin; tested 401/403 |
| 2 | Resource ownership is validated | ✅ Done — user-scoped queries; IDOR test passes |
| 3 | No confidential API keys are exposed | ✅ Done — none client-side; HttpOnly session cookie |
| 4 | Prices and payments are verified server-side | ➖ N/A — no payments/prices in this app |
| 5 | Authentication and OTP systems are secured | ✅ Done — bcrypt, rate limit, generic errors (no OTP feature) |
| 6 | User inputs are validated on the backend | ✅ Done — field allowlists, positive-int ids, length caps |
| 7 | Database queries are protected against injection | ✅ Done — parameterized $1..$n everywhere; SQLi test passes |
| 8 | File uploads are securely handled | ➖ N/A — no file uploads |
| 9 | JWT and session security is implemented | ✅ Done — HS256 pinned, strong prod secret, HttpOnly+SameSite cookie, logout revocation |
| 10 | Rate limiting and resource protection are enabled | ✅ Done — auth/API per-IP limits, 10 KB body cap, token caps; 429 tested |
| 11 | Database access policies are verified | ➖ N/A — no RLS; API-layer authz. Prod: least-privilege DB user |
| 12 | AI tools have restricted permissions | ➖ N/A — no LLM/tools; offline numeric model only |
| 13 | Dependencies are scanned for vulnerabilities | ⚠️ Partial — updated to latest same-major + lockfiles; `npm audit` CVE endpoint was blocked (403) in audit env, run it before deployment |
| 14 | Production configurations are hardened | ✅ Mostly — headers/HSTS/secret guard/CORS allowlist; still needs HTTPS + NODE_ENV=production + real CORS_ORIGIN at deploy time |
| 15 | Security regression tests have passed | ✅ Done — backend/tests/security.test.js, 15/15 pass (`cd backend && npm test`) |

## Code changes

**Round 1:** `backend/src/middleware/security.js` (headers/CORS allowlist/rate limiter), server hardening (10 KB body limit, no X-Powered-By, generic 500s), JWT secret guard + HS256 pinning + 1-day expiry, admin-registration gate, input validation, dummy-hash login timing, queue-flooding caps, `.env.example` guidance.

**Round 2:**
- `backend/src/middleware/auth.js` — HttpOnly+SameSite session cookie, jti revocation denylist, CSRF Origin check for cookie-auth writes, Bearer still accepted for API clients/tests.
- `backend/src/routes/auth.js` — session issued via cookie only (token no longer in JSON body), unique jti per login, `POST /api/auth/logout` (revokes + clears cookie), `GET /api/auth/me`.
- `backend/src/middleware/security.js` — CORS `credentials: true` scoped to the explicit allowlist.
- `backend/src/server.js` — rate-limit thresholds env-overridable for tests (defaults unchanged).
- `frontend/src/api.js`, `frontend/src/components/Login.jsx`, `frontend/src/App.jsx` — `credentials: 'include'`, token no longer stored in localStorage (display profile only), logout calls the server.
- `backend/tests/security.test.js` (new) + `npm test` script — 15 regression tests.
- Dependencies updated (see #28); `frontend/package-lock.json` generated; `ml/requirements.txt` pinned to compatible ranges.
- Demo mode and the GitHub Pages `index.html` demo are unchanged and still work with zero setup.

## Test results

`cd backend && npm test` — **15/15 pass**: HttpOnly cookie + no token in body; citizen 403 on admin action; unauthenticated booking 401; booking + duplicate 409; IDOR isolation; SQL-injection logins 401; JWT tamper + alg=none 401; admin self-registration blocked with DATABASE_URL set; CORS deny/allow + credentials; security headers; CSRF foreign-origin 403; admin call-next/served flow; logout revocation replay 401; rate-limit 429; invalid-id 400. Frontend `npm run build` passes on updated dependencies. All changed backend files pass `node --check`.

## Remaining risks & deployment recommendations

1. **`npm audit` CVE scan unverified** — endpoint returned 403 in the audit environment. Run `npm audit` in `backend/` and `frontend/` on a normal network before any real deployment; enable Dependabot. Plan the bcryptjs 2->3 major upgrade separately.
2. **HTTPS + production config** — terminate TLS at a reverse proxy, set `NODE_ENV=production` (enables Secure cookie + HSTS), strong `JWT_SECRET` (32+ chars), real `CORS_ORIGIN`, `TRUST_PROXY=1` only behind a trusted proxy, `ALLOW_ADMIN_REGISTRATION=false`.
3. **Session revocation store** — the logout denylist is in-memory (correct for single-server/demo). Multi-server production: move it to Redis/DB. No refresh-token rotation; sessions hard-expire in 1 day.
4. **Admin provisioning** — create admins via operator script/DB update, ideally with an audit log of counter actions.
5. **Database** — least-privilege DB user, backups; consider a DB unique constraint for duplicate active tokens (currently API-enforced).
6. **Rate limiting at scale** — shared store (Redis) if more than one instance; consider CAPTCHA/lockout backoff on repeated login failures.
7. **Future features** — password reset must use crypto-random, single-use, short-lived, hashed tokens; payments/coupons/uploads/OAuth/WebSockets each need their guide category applied before launch.
8. **ML model file** — `model.pkl` is pickle (trusted code); only load a model you trained yourself.
9. **Vite dev server** uses `host: true` for LAN demo — never expose the dev server publicly; deploy the built frontend instead.

*Build fast. Build smart. Build secure.*
