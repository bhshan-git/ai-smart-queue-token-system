/**
 * security.test.js — Security regression tests (round-2 audit).
 *
 * Boots the real backend in in-memory demo mode on test ports and
 * replays the classic "vibe-coded app" attacks from the security
 * guide/video against it:
 *   broken access control, IDOR, privilege escalation, JWT payload
 *   tampering (citizen -> admin), SQL-injection login, rate-limit
 *   bypass, CORS abuse, session replay after logout, queue flooding.
 *
 * Run:  npm test        (from backend/)
 * No database needed. Uses only node:test + global fetch.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');

const SERVER = path.join(__dirname, '..', 'src', 'server.js');
const children = [];

async function bootServer(port, extraEnv = {}) {
  const child = spawn(process.execPath, [SERVER], {
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: '', // in-memory demo mode
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-at-least-32-characters-long!!',
      // High limits on the main test server so tests do not throttle
      // each other; the rate-limit test boots its own low-limit server.
      AUTH_RATE_LIMIT_MAX: '1000',
      API_RATE_LIMIT_MAX: '10000',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return base;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server on port ${port} did not start`);
}

let base; // main demo-mode server
let citizenCookie; let citizenBUser; let citizenBCookie;
let adminCookie; let citizenTokenId;

function cookieFrom(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(/auth_token=([^;]+)/);
  return match ? `auth_token=${match[1]}` : null;
}

async function req(pathname, { method = 'GET', body, cookie, headers = {} } = {}, baseUrl = base) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data, headers: res.headers, cookie: cookieFrom(res) };
}

before(async () => {
  base = await bootServer(5511);
  const stamp = Date.now();
  const a = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Citizen A', email: `a${stamp}@test.example`, password: 'password123', role: 'citizen' },
  });
  assert.equal(a.status, 201);
  citizenCookie = a.cookie;
  const b = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Citizen B', email: `b${stamp}@test.example`, password: 'password123', role: 'citizen' },
  });
  citizenBCookie = b.cookie;
  citizenBUser = b.data.user;
  const admin = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Counter Admin', email: `admin${stamp}@test.example`, password: 'password123', role: 'admin' },
  });
  assert.equal(admin.status, 201, 'demo mode allows admin registration for viva');
  adminCookie = admin.cookie;
});

after(() => {
  for (const child of children) child.kill('SIGTERM');
});

test('session cookie is HttpOnly and token is not in response body', async () => {
  const stamp = Date.now();
  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Cookie Check', email: `c${stamp}@test.example`, password: 'password123' }),
  });
  assert.equal(res.status, 201);
  const setCookie = res.headers.get('set-cookie') || '';
  assert.match(setCookie, /auth_token=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  const data = await res.json();
  assert.equal(data.token, undefined, 'JWT must not be exposed to page JavaScript');
  assert.equal(data.user.role, 'citizen');
});

test('broken access control: citizen gets 403 on admin call-next', async () => {
  const r = await req('/api/tokens/call-next', { method: 'POST', cookie: citizenCookie, body: { centreId: 1 } });
  assert.equal(r.status, 403);
});

test('unauthenticated booking gets 401', async () => {
  const r = await req('/api/tokens', { method: 'POST', body: { centreId: 1, serviceId: 1 } });
  assert.equal(r.status, 401);
});

test('booking works and duplicate active token gets 409 (queue flooding)', async () => {
  const first = await req('/api/tokens', { method: 'POST', cookie: citizenCookie, body: { centreId: 1, serviceId: 1 } });
  assert.equal(first.status, 201);
  citizenTokenId = first.data.id;
  const dup = await req('/api/tokens', { method: 'POST', cookie: citizenCookie, body: { centreId: 1, serviceId: 1 } });
  assert.equal(dup.status, 409);
});

test('IDOR: user B cannot see user A tokens, nor finish them', async () => {
  const mine = await req('/api/tokens/my', { cookie: citizenBCookie });
  assert.equal(mine.status, 200);
  assert.ok(!mine.data.some((t) => t.id === citizenTokenId), 'B must not see A token');
  // Guessing A's token id and trying to finish it as a citizen:
  const finish = await req(`/api/tokens/${citizenTokenId}/served`, { method: 'POST', cookie: citizenBCookie });
  assert.equal(finish.status, 403);
  assert.ok(citizenBUser.id !== undefined);
});

test('SQL injection login bypass fails', async () => {
  for (const email of ["' OR '1'='1", "admin@test.example' --", "' OR 1=1; --"]) {
    const r = await req('/api/auth/login', { method: 'POST', body: { email, password: 'whatever123' } });
    assert.equal(r.status, 401, `injection email must not log in: ${email}`);
  }
  const r = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'a@test.example', password: "' OR '1'='1" },
  });
  assert.equal(r.status, 401);
});

test('JWT payload tampering (citizen -> admin) is rejected', async () => {
  const raw = citizenCookie.split('=')[1];
  const [head, payload, signature] = raw.split('.');
  const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString());
  decoded.role = 'admin'; // the video attack: edit payload, keep signature
  const forgedPayload = Buffer.from(JSON.stringify(decoded)).toString('base64url');
  const forged = `${head}.${forgedPayload}.${signature}`;
  const r = await req('/api/tokens/call-next', {
    method: 'POST',
    body: { centreId: 1 },
    headers: { Authorization: `Bearer ${forged}` },
  });
  assert.equal(r.status, 401, 'tampered JWT must fail signature verification');
  // alg=none variant
  const noneHead = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const r2 = await req('/api/tokens/call-next', {
    method: 'POST',
    body: { centreId: 1 },
    headers: { Authorization: `Bearer ${noneHead}.${forgedPayload}.` },
  });
  assert.equal(r2.status, 401);
});

test('privilege escalation blocked when a real database is configured', async () => {
  // DATABASE_URL set (even unreachable) => admin self-registration must
  // be refused before any DB access.
  const prodBase = await bootServer(5512, {
    DATABASE_URL: 'postgres://invalid:invalid@127.0.0.1:1/none',
    ALLOW_ADMIN_REGISTRATION: 'false',
  });
  const r = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Sneaky Admin', email: 'sneaky@test.example', password: 'password123', role: 'admin' },
  }, prodBase);
  assert.equal(r.status, 403);
});

test('CORS: unknown origin rejected, frontend origin allowed with credentials', async () => {
  const bad = await fetch(`${base}/api/centres`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(bad.status, 403);
  const good = await fetch(`${base}/api/centres`, { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(good.status, 200);
  assert.equal(good.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(good.headers.get('access-control-allow-credentials'), 'true');
});

test('security headers present, X-Powered-By absent', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('content-security-policy') || '', /default-src 'none'/);
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('CSRF: cookie-auth write from foreign origin rejected', async () => {
  const r = await req('/api/tokens', {
    method: 'POST',
    cookie: citizenCookie,
    body: { centreId: 2, serviceId: 4 },
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(r.status, 403);
});

test('admin flow still works: call-next then served', async () => {
  const called = await req('/api/tokens/call-next', { method: 'POST', cookie: adminCookie, body: { centreId: 1 } });
  assert.equal(called.status, 200);
  assert.equal(called.data.calledToken.id, citizenTokenId);
  const served = await req(`/api/tokens/${citizenTokenId}/served`, { method: 'POST', cookie: adminCookie });
  assert.equal(served.status, 200);
  assert.equal(served.data.token.status, 'served');
});

test('logout revokes the session server-side (replay fails)', async () => {
  const stamp = Date.now();
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Logout User', email: `lo${stamp}@test.example`, password: 'password123' },
  });
  const cookie = reg.cookie;
  const me1 = await req('/api/auth/me', { cookie });
  assert.equal(me1.status, 200);
  const out = await req('/api/auth/logout', { method: 'POST', cookie });
  assert.equal(out.status, 200);
  const me2 = await req('/api/auth/me', { cookie }); // replay old cookie
  assert.equal(me2.status, 401, 'revoked token must be rejected after logout');
});

test('rate limit: repeated login attempts get 429', async () => {
  const limitedBase = await bootServer(5513, { AUTH_RATE_LIMIT_MAX: '5' });
  let lastStatus = 0;
  for (let i = 0; i < 8; i++) {
    const r = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'nobody@test.example', password: 'wrong-password' },
    }, limitedBase);
    lastStatus = r.status;
  }
  assert.equal(lastStatus, 429);
});

test('input validation: injection-shaped and negative ids rejected', async () => {
  const r = await req('/api/tokens', {
    method: 'POST', cookie: citizenCookie, body: { centreId: '1 OR 1=1', serviceId: 1 },
  });
  assert.equal(r.status, 400);
  const r2 = await req('/api/tokens', {
    method: 'POST', cookie: citizenCookie, body: { centreId: -5, serviceId: 1 },
  });
  assert.equal(r2.status, 400);
});
