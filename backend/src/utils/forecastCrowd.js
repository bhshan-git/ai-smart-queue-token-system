/**
 * forecastCrowd.js — Hour-by-hour crowd forecast for a centre.
 *
 * Model (rule-based, easy to explain in viva — same spirit as
 * predictWait.js; the trained ML version can replace it later):
 *
 *   expectedQueue(hour) = round( baseQueue[kind][hour]
 *                                * dayOfWeekFactor(kind, date)
 *                                * seededFactor(centreId, hour) )
 *
 *   - `kind` is inferred from the centre name:
 *       ration shop  -> morning + evening peaks (people come before /
 *                       after work to collect monthly ration)
 *       tehsil office -> midday peak (certificates, land records)
 *       e-seva kendra -> late-morning peak (online-service crowd)
 *       anything else -> generic office-day pattern
 *   - Day-of-week factor: government offices are quieter on weekends
 *     (and busiest on Monday, when weekend work piles up); ration
 *     shops are busier on Saturday and quieter on Sunday.
 *   - `seededFactor` is a small deterministic ±10% variation seeded
 *     by centre id + hour, so two centres of the same kind do not
 *     show identical numbers, yet repeated calls for the same centre
 *     and day always return the same forecast (no Math.random()).
 *
 *   predictedWaitMinutes reuses predictWaitMinutes() with the
 *   expected queue as tokensAhead, the centre's counters and its
 *   average service time, so the forecast and the live "join now"
 *   estimate can never disagree about the formula.
 */
const { predictWaitMinutes } = require('./predictWait');

const FIRST_HOUR = 8; // 8 AM
const LAST_HOUR = 20; // 8 PM (inclusive) -> 13 hourly entries

// Base expected queue length per hour, index 0 = 8 AM ... 12 = 8 PM.
// Values already reflect each kind's typical counter count (a tehsil
// office runs more counters, so its queue can be longer for the same
// waiting time).
const BASE_QUEUE = {
  // Morning peak ~10 AM, dip after lunch, evening peak ~6 PM.
  ration: [7, 9, 11, 9, 7, 5, 4, 5, 6, 8, 10, 7, 4],
  // Builds through the morning, midday peak ~12 PM, then fades.
  tehsil: [3, 6, 9, 12, 14, 13, 11, 9, 6, 4, 3, 2, 1],
  // Late-morning peak ~11 AM (people arrive after opening rush).
  eseva: [2, 5, 10, 12, 11, 8, 7, 6, 5, 4, 3, 2, 1],
  // Generic centre: gentle late-morning hump.
  default: [3, 5, 7, 8, 7, 6, 5, 5, 5, 4, 3, 2, 1],
};

/** Infer the crowd-pattern kind from the centre name. */
function inferCentreKind(centre) {
  const name = String((centre && centre.name) || '').toLowerCase();
  if (name.includes('ration')) return 'ration';
  if (name.includes('tehsil')) return 'tehsil';
  if (name.includes('e-seva') || name.includes('e seva') || name.includes('seva')) {
    return 'eseva';
  }
  return 'default';
}

/**
 * Day-of-week multiplier. `day` is Date#getDay(): 0 = Sunday ... 6 = Saturday.
 */
function dayOfWeekFactor(kind, day) {
  if (kind === 'ration') {
    if (day === 6) return 1.15; // Saturday: weekly ration collection
    if (day === 0) return 0.7; // Sunday: many shops shut / half day
    if (day === 1) return 1.05; // Monday: slightly busier
    return 1.0;
  }
  if (kind === 'tehsil' || kind === 'eseva') {
    if (day === 6) return 0.45; // Saturday: skeleton staff / half day
    if (day === 0) return 0.25; // Sunday: office effectively closed
    if (day === 1) return 1.15; // Monday rush after the weekend
    if (day === 5) return 1.05; // Friday: finish-it-before-weekend rush
    return 1.0;
  }
  if (day === 6) return 0.7;
  if (day === 0) return 0.5;
  if (day === 1) return 1.1;
  return 1.0;
}

/**
 * Deterministic pseudo-random factor in [0.90, 1.10], seeded only by
 * centre id + hour, so the forecast is stable across repeated calls.
 */
function seededFactor(centreId, hour) {
  let hash = (Math.imul(Number(centreId) || 0, 374761393) + Math.imul(hour, 668265263)) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 0;
  hash ^= hash >>> 16;
  return 0.9 + ((hash >>> 0) % 21) / 100;
}

/** 8 -> "8 AM", 12 -> "12 PM", 20 -> "8 PM". */
function formatHourLabel(hour) {
  const suffix = hour < 12 || hour === 24 ? 'AM' : 'PM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12} ${suffix}`;
}

/** 14 -> "2:00–3:00 PM", 11 -> "11:00 AM–12:00 PM". */
function formatWindowLabel(hour) {
  const startSuffix = hour < 12 ? 'AM' : 'PM';
  const endHour = hour + 1;
  const endSuffix = endHour < 12 || endHour === 24 ? 'AM' : 'PM';
  const start12 = hour % 12 === 0 ? 12 : hour % 12;
  const end12 = endHour % 12 === 0 ? 12 : endHour % 12;
  // Same meridiem: show it once, on the end ("2:00–3:00 PM").
  if (startSuffix === endSuffix) return `${start12}:00–${end12}:00 ${endSuffix}`;
  return `${start12}:00 ${startSuffix}–${end12}:00 ${endSuffix}`;
}

function crowdLevelFor(expectedQueue) {
  if (expectedQueue >= 10) return 'High';
  if (expectedQueue >= 5) return 'Medium';
  return 'Low';
}

/**
 * Forecast today's (or `date`'s) crowd for a centre, 8 AM–8 PM.
 *
 * @param {Object} centre Centre object: { id, name, counters,
 *                        services?: [{ avgServiceMinutes }] }.
 * @param {Date|string} [date] Day to forecast; defaults to today.
 * @returns {{ forecast: Array<{hour:number,label:string,
 *             crowdLevel:string,expectedQueue:number,
 *             predictedWaitMinutes:number}>,
 *             bestTime: {hour:number,label:string,
 *             predictedWaitMinutes:number,windowLabel:string} }}
 *          `bestTime` is the minimum-wait hour (earliest on a tie).
 */
function forecastCrowd(centre, date) {
  const safeCentre = centre || {};
  const parsedDate = date === undefined ? new Date() : new Date(date);
  const forecastDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const kind = inferCentreKind(safeCentre);
  const dowFactor = dayOfWeekFactor(kind, forecastDate.getDay());
  const counters = Math.max(1, Number(safeCentre.counters) || 1);

  // Same average-service-time approach as GET /api/centres.
  const services = Array.isArray(safeCentre.services) ? safeCentre.services : [];
  const avgServiceMinutes = services.length
    ? services.reduce((sum, s) => sum + (Number(s.avgServiceMinutes) || 0), 0) / services.length
    : 10;

  const forecast = [];
  for (let hour = FIRST_HOUR; hour <= LAST_HOUR; hour++) {
    const expectedQueue = Math.max(
      0,
      Math.round(BASE_QUEUE[kind][hour - FIRST_HOUR] * dowFactor * seededFactor(safeCentre.id, hour))
    );
    forecast.push({
      hour,
      label: formatHourLabel(hour),
      crowdLevel: crowdLevelFor(expectedQueue),
      expectedQueue,
      predictedWaitMinutes: predictWaitMinutes({
        tokensAhead: expectedQueue,
        counters,
        avgServiceMinutes,
        hour,
      }),
    });
  }

  const best = forecast.reduce((min, entry) =>
    entry.predictedWaitMinutes < min.predictedWaitMinutes ? entry : min
  );
  const bestTime = {
    hour: best.hour,
    label: best.label,
    predictedWaitMinutes: best.predictedWaitMinutes,
    windowLabel: formatWindowLabel(best.hour),
  };

  return { forecast, bestTime };
}

module.exports = {
  forecastCrowd,
  inferCentreKind,
  formatHourLabel,
  formatWindowLabel,
  FIRST_HOUR,
  LAST_HOUR,
};
