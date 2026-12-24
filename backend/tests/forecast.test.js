/**
 * forecast.test.js — Crowd-forecast endpoint + model tests.
 *
 * Boots the real backend in in-memory demo mode (same harness style as
 * security.test.js, on its own port so both files can run in parallel)
 * and checks GET /api/centres/:id/forecast, plus the forecastCrowd
 * model directly for the per-kind patterns / day-of-week factors.
 *
 * Run:  npm test        (from backend/)
 * No database needed. Uses only node:test + global fetch.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');

const { forecastCrowd } = require('../src/utils/forecastCrowd');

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

let base; // demo-mode server (seeded centres 1..4)

async function req(pathname) {
  const res = await fetch(`${base}${pathname}`);
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data };
}

before(async () => {
  base = await bootServer(5521);
});

after(() => {
  for (const child of children) child.kill('SIGTERM');
});

test('forecast is public and returns 13 hourly entries, 8 AM-8 PM', async () => {
  const r = await req('/api/centres/1/forecast'); // no auth cookie/header
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.centre, { id: 1, name: 'Ration Shop Powai Naka' });
  assert.match(r.data.date, /^\d{4}-\d{2}-\d{2}$/);

  assert.equal(r.data.forecast.length, 13);
  assert.deepEqual(
    r.data.forecast.map((entry) => entry.hour),
    [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
  );
  assert.equal(r.data.forecast[0].label, '8 AM');
  assert.equal(r.data.forecast[4].label, '12 PM');
  assert.equal(r.data.forecast[12].label, '8 PM');
  for (const entry of r.data.forecast) {
    assert.ok(['Low', 'Medium', 'High'].includes(entry.crowdLevel), `crowdLevel: ${entry.crowdLevel}`);
    assert.ok(Number.isInteger(entry.expectedQueue) && entry.expectedQueue >= 0);
    assert.ok(Number.isInteger(entry.predictedWaitMinutes) && entry.predictedWaitMinutes >= 0);
  }

  // currentHour is the forecast entry for now, clamped to 8..20.
  const clamped = Math.min(20, Math.max(8, new Date().getHours()));
  assert.equal(r.data.currentHour.hour, clamped);
  assert.deepEqual(
    r.data.currentHour,
    r.data.forecast.find((entry) => entry.hour === clamped)
  );
});

test('bestTime is the minimum-wait hour of the forecast', async () => {
  for (const centreId of [1, 2, 3, 4]) {
    const r = await req(`/api/centres/${centreId}/forecast`);
    assert.equal(r.status, 200, `centre ${centreId}`);
    const minWait = Math.min(...r.data.forecast.map((entry) => entry.predictedWaitMinutes));
    assert.equal(r.data.bestTime.predictedWaitMinutes, minWait, `centre ${centreId}`);
    const bestEntry = r.data.forecast.find((entry) => entry.hour === r.data.bestTime.hour);
    assert.ok(bestEntry, 'bestTime hour exists in forecast');
    assert.equal(bestEntry.predictedWaitMinutes, r.data.bestTime.predictedWaitMinutes);
    assert.equal(r.data.bestTime.label, bestEntry.label);
    assert.match(r.data.bestTime.windowLabel, /^\d{1,2}:00( [AP]M)?–\d{1,2}:00 [AP]M$/);
  }
});

test('forecast is deterministic across repeated calls', async () => {
  const first = await req('/api/centres/3/forecast');
  const second = await req('/api/centres/3/forecast');
  assert.equal(first.status, 200);
  assert.deepEqual(second.data.forecast, first.data.forecast);
  assert.deepEqual(second.data.bestTime, first.data.bestTime);
});

test('invalid centre id returns 400 (incl. injection-shaped id)', async () => {
  for (const badId of ['abc', '1 OR 1=1', '-5', '1.5', '0']) {
    const r = await req(`/api/centres/${encodeURIComponent(badId)}/forecast`);
    assert.equal(r.status, 400, `id must be rejected: ${badId}`);
    assert.match(r.data.error, /positive integer/);
  }
});

test('unknown centre id returns 404 in demo mode', async () => {
  const r = await req('/api/centres/9999/forecast');
  assert.equal(r.status, 404);
  assert.equal(r.data.error, 'Centre not found.');
});

/* ---------------- forecastCrowd model (unit) ---------------- */

// Local dates (month is 0-based): 2026-12-21 Mon, 2026-12-26 Sat,
// 2026-12-27 Sun — verified against the calendar.
const MONDAY = new Date(2026, 11, 21);
const SATURDAY = new Date(2026, 11, 26);
const SUNDAY = new Date(2026, 11, 27);

function queueAt(forecast, hour) {
  return forecast.find((entry) => entry.hour === hour).expectedQueue;
}

test('model: ration shop peaks in the morning and evening', () => {
  const centre = { id: 1, name: 'Ration Shop Powai Naka', counters: 2, services: [] };
  const { forecast, bestTime } = forecastCrowd(centre, MONDAY);
  assert.equal(forecast.length, 13);
  assert.ok(queueAt(forecast, 10) > queueAt(forecast, 14), 'morning peak > afternoon dip');
  assert.ok(queueAt(forecast, 18) > queueAt(forecast, 14), 'evening peak > afternoon dip');
  assert.equal(
    bestTime.predictedWaitMinutes,
    Math.min(...forecast.map((entry) => entry.predictedWaitMinutes))
  );
});

test('model: tehsil midday peak, e-seva late-morning peak', () => {
  const tehsil = forecastCrowd(
    { id: 3, name: 'Tehsil Office Satara', counters: 4, services: [] },
    MONDAY
  ).forecast;
  assert.ok(queueAt(tehsil, 12) > queueAt(tehsil, 8), 'tehsil midday > early morning');
  assert.ok(queueAt(tehsil, 12) > queueAt(tehsil, 18), 'tehsil midday > evening');

  const eseva = forecastCrowd(
    { id: 4, name: 'Maha e-Seva Kendra Satara', counters: 3, services: [] },
    MONDAY
  ).forecast;
  assert.ok(queueAt(eseva, 11) > queueAt(eseva, 8), 'e-seva late morning > early morning');
  assert.ok(queueAt(eseva, 11) > queueAt(eseva, 17), 'e-seva late morning > evening');
});

test('model: offices are quieter on weekends, ration busier Saturday', () => {
  const tehsil = { id: 3, name: 'Tehsil Office Satara', counters: 4, services: [] };
  const mondayQueue = queueAt(forecastCrowd(tehsil, MONDAY).forecast, 12);
  const saturdayQueue = queueAt(forecastCrowd(tehsil, SATURDAY).forecast, 12);
  const sundayQueue = queueAt(forecastCrowd(tehsil, SUNDAY).forecast, 12);
  assert.ok(saturdayQueue < mondayQueue, 'tehsil Saturday < Monday');
  assert.ok(sundayQueue < saturdayQueue, 'tehsil Sunday < Saturday');

  const ration = { id: 1, name: 'Ration Shop Powai Naka', counters: 2, services: [] };
  assert.ok(
    queueAt(forecastCrowd(ration, SATURDAY).forecast, 10) >=
      queueAt(forecastCrowd(ration, MONDAY).forecast, 10),
    'ration Saturday >= Monday'
  );
});
