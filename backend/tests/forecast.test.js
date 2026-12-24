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
    assert.ok(
      ['Low', 'Medium', 'High', 'Closed'].includes(entry.crowdLevel),
      `crowdLevel: ${entry.crowdLevel}`
    );
    assert.ok(Number.isInteger(entry.expectedQueue) && entry.expectedQueue >= 0);
    if (entry.crowdLevel === 'Closed') {
      assert.equal(entry.isOpen, false);
      assert.equal(entry.predictedWaitMinutes, null);
    } else {
      assert.equal(entry.isOpen, true);
      assert.ok(Number.isInteger(entry.predictedWaitMinutes) && entry.predictedWaitMinutes >= 0);
    }
  }
  // Ration shop (centre 1): 8 AM, lunch 1-4 PM and 7 PM onwards are closed
  // on a working day; on Sunday everything is closed.
  const byHour = Object.fromEntries(r.data.forecast.map((e) => [e.hour, e]));
  for (const closedHour of [8, 13, 14, 15, 19, 20]) {
    assert.equal(byHour[closedHour].crowdLevel, 'Closed', `hour ${closedHour}`);
  }

  // Centre hours + open/closed status are reported (IST, Mon-Sat).
  assert.equal(r.data.hours.timezone, 'Asia/Kolkata');
  assert.equal(r.data.hours.sundayClosed, true);
  assert.deepEqual(
    r.data.hours.intervals.map((i) => [i.openHour, i.closeHour]),
    [[9, 13], [16, 19]]
  );
  assert.equal(typeof r.data.isOpenNow, 'boolean');
  if (r.data.isOpenNow) assert.equal(r.data.nextOpening, null);
  else assert.ok(r.data.nextOpening && r.data.nextOpening.display);

  // currentHour is the entry for the current IST hour (null outside 8-20).
  const istHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23',
    }).format(new Date())
  ) % 24;
  if (istHour >= 8 && istHour <= 20) {
    assert.equal(r.data.currentHour.hour, istHour);
    assert.deepEqual(r.data.currentHour, byHour[istHour]);
  } else {
    assert.equal(r.data.currentHour, null);
  }
});

test('bestTime is the quietest upcoming open slot, never a closed hour', async () => {
  for (const centreId of [1, 2, 3, 4]) {
    const r = await req(`/api/centres/${centreId}/forecast`);
    assert.equal(r.status, 200, `centre ${centreId}`);
    assert.ok(r.data.bestTime.dayLabel, 'bestTime says which day');
    assert.match(r.data.bestTime.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(r.data.bestTime.windowLabel, /^\d{1,2}:00( [AP]M)?–\d{1,2}:00 [AP]M$/);
    assert.ok(Number.isInteger(r.data.bestTime.predictedWaitMinutes));
    if (r.data.bestTime.dayLabel === 'today') {
      const bestEntry = r.data.forecast.find((entry) => entry.hour === r.data.bestTime.hour);
      assert.ok(bestEntry && bestEntry.isOpen, 'bestTime hour is open today');
      assert.equal(bestEntry.predictedWaitMinutes, r.data.bestTime.predictedWaitMinutes);
      assert.equal(r.data.bestTime.label, bestEntry.label);
      // No upcoming open hour today is quieter than bestTime.
      const upcoming = r.data.forecast.filter(
        (entry) => entry.isOpen && entry.hour >= r.data.bestTime.hour
      );
      assert.equal(
        r.data.bestTime.predictedWaitMinutes,
        Math.min(...upcoming.map((entry) => entry.predictedWaitMinutes))
      );
    }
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

// Instants chosen by IST wall-clock time (UTC+5:30):
// 2026-12-21 Mon 9:00 AM IST, 2026-12-26 Sat 9:00 AM IST,
// 2026-12-27 Sun 10:00 AM IST — verified against the calendar.
const MONDAY = new Date('2026-12-21T03:30:00Z');
const SATURDAY = new Date('2026-12-26T03:30:00Z');
const SUNDAY = new Date('2026-12-27T04:30:00Z');

function queueAt(forecast, hour) {
  return forecast.find((entry) => entry.hour === hour).expectedQueue;
}

test('model: ration shop peaks in the morning and evening', () => {
  const centre = { id: 1, name: 'Ration Shop Powai Naka', counters: 2, services: [] };
  const { forecast, bestTime } = forecastCrowd(centre, MONDAY);
  assert.equal(forecast.length, 13);
  assert.ok(queueAt(forecast, 10) > queueAt(forecast, 16), 'morning peak > evening opening');
  assert.ok(queueAt(forecast, 18) > queueAt(forecast, 16), 'evening peak > evening opening');
  // Lunch break and after 7 PM are closed, with no wait estimate.
  for (const closedHour of [8, 13, 14, 15, 19, 20]) {
    const entry = forecast.find((e) => e.hour === closedHour);
    assert.equal(entry.crowdLevel, 'Closed', `hour ${closedHour}`);
    assert.equal(entry.predictedWaitMinutes, null);
  }
  const openWaits = forecast.filter((e) => e.isOpen).map((e) => e.predictedWaitMinutes);
  assert.equal(bestTime.predictedWaitMinutes, Math.min(...openWaits));
  assert.equal(bestTime.dayLabel, 'today');
});

test('model: tehsil midday peak, e-seva late-morning peak', () => {
  const tehsil = forecastCrowd(
    { id: 3, name: 'Tehsil Office Satara', counters: 4, services: [] },
    MONDAY
  ).forecast;
  assert.ok(queueAt(tehsil, 12) > queueAt(tehsil, 10), 'tehsil midday > opening hour');
  assert.ok(queueAt(tehsil, 12) > queueAt(tehsil, 16), 'tehsil midday > last hour');
  // Tehsil hours 10 AM-5 PM: 9 AM and 5 PM slots are closed.
  assert.equal(tehsil.find((e) => e.hour === 9).crowdLevel, 'Closed');
  assert.equal(tehsil.find((e) => e.hour === 17).crowdLevel, 'Closed');

  const eseva = forecastCrowd(
    { id: 4, name: 'Maha e-Seva Kendra Satara', counters: 3, services: [] },
    MONDAY
  ).forecast;
  assert.ok(queueAt(eseva, 11) > queueAt(eseva, 9), 'e-seva late morning > opening hour');
  assert.ok(queueAt(eseva, 11) > queueAt(eseva, 17), 'e-seva late morning > last hour');
  // e-Seva hours 9 AM-6 PM: 6 PM slot is closed.
  assert.equal(eseva.find((e) => e.hour === 18).crowdLevel, 'Closed');
});

test('model: offices quieter Saturday, everything closed Sunday', () => {
  const tehsil = { id: 3, name: 'Tehsil Office Satara', counters: 4, services: [] };
  const mondayQueue = queueAt(forecastCrowd(tehsil, MONDAY).forecast, 12);
  const saturdayQueue = queueAt(forecastCrowd(tehsil, SATURDAY).forecast, 12);
  assert.ok(saturdayQueue < mondayQueue, 'tehsil Saturday < Monday');

  // Sunday: all centres closed all day, best time moves to Monday.
  const sunday = forecastCrowd(tehsil, SUNDAY);
  assert.equal(sunday.isOpenNow, false);
  assert.ok(sunday.forecast.every((e) => e.crowdLevel === 'Closed'));
  assert.equal(sunday.nextOpening.display, 'tomorrow 10:00 AM');
  assert.equal(sunday.bestTime.dayLabel, 'tomorrow');

  const ration = { id: 1, name: 'Ration Shop Powai Naka', counters: 2, services: [] };
  assert.ok(
    queueAt(forecastCrowd(ration, SATURDAY).forecast, 10) >=
      queueAt(forecastCrowd(ration, MONDAY).forecast, 10),
    'ration Saturday >= Monday'
  );
});

test('model: ration shop closed at 7:41 PM, opens tomorrow 9 AM', () => {
  const ration = { id: 1, name: 'Ration Shop Powai Naka', counters: 2, services: [] };
  // Thursday 2026-12-24 7:41 PM IST — the case Bhushan spotted.
  const evening = forecastCrowd(ration, new Date('2026-12-24T14:11:00Z'));
  assert.equal(evening.isOpenNow, false);
  assert.equal(evening.currentHour.hour, 19);
  assert.equal(evening.currentHour.crowdLevel, 'Closed');
  assert.equal(evening.currentHour.predictedWaitMinutes, null);
  assert.equal(evening.nextOpening.display, 'tomorrow 9:00 AM');
  assert.equal(evening.nextOpening.date, '2026-12-25');
  // Best time is tomorrow's quietest open slot, not a past/closed hour.
  assert.equal(evening.bestTime.dayLabel, 'tomorrow');
  assert.equal(evening.bestTime.date, '2026-12-25');
  assert.ok([9, 10, 11, 12, 16, 17, 18].includes(evening.bestTime.hour));
});

test('model: lunch break and before-opening report next opening today', () => {
  const ration = { id: 1, name: 'Ration Shop Powai Naka', counters: 2, services: [] };
  // Thursday 1:30 PM IST: ration shop shut for lunch until 4 PM.
  const lunch = forecastCrowd(ration, new Date('2026-12-24T08:00:00Z'));
  assert.equal(lunch.isOpenNow, false);
  assert.equal(lunch.nextOpening.display, 'today 4:00 PM');
  assert.equal(lunch.bestTime.dayLabel, 'today');
  assert.ok(lunch.bestTime.hour >= 16, 'best time is in the evening session');

  const tehsil = { id: 3, name: 'Tehsil Office Satara', counters: 4, services: [] };
  // Monday 9:00 AM IST: tehsil office opens at 10 AM.
  const morning = forecastCrowd(tehsil, MONDAY);
  assert.equal(morning.isOpenNow, false);
  assert.equal(morning.nextOpening.display, 'today 10:00 AM');

  // Monday 9:00 AM IST: ration shop is open, no next opening.
  const open = forecastCrowd(ration, MONDAY);
  assert.equal(open.isOpenNow, true);
  assert.equal(open.nextOpening, null);
  assert.equal(open.currentHour.crowdLevel !== 'Closed', true);
});
