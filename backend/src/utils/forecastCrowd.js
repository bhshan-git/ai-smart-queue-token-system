/**
 * forecastCrowd.js — Hour-by-hour crowd forecast for a centre.
 *
 * Centre timings (IST, Monday–Saturday; Sunday closed for all):
 *   ration shops      9 AM–1 PM and 4 PM–7 PM
 *   Tehsil Office     10 AM–5 PM
 *   Maha e-Seva       9 AM–6 PM
 * Closed hours are marked crowdLevel "Closed" with no wait estimate,
 * so the UI never shows a queue at a centre that is shut.
 *
 * Model (rule-based, easy to explain in viva):
 *   expectedQueue(hour) = round( baseQueue[kind][hour]
 *                                * dayOfWeekFactor(kind, date)
 *                                * seededFactor(centreId, hour) )
 * predictedWaitMinutes reuses predictWaitMinutes(), so the forecast
 * and the live "join now" estimate share one formula.
 *
 * All "now" calculations use Asia/Kolkata wall-clock time, whatever
 * timezone the server itself runs in.
 */
const { predictWaitMinutes } = require('./predictWait');

const FIRST_HOUR = 8; // 8 AM
const LAST_HOUR = 20; // 8 PM (inclusive) -> 13 hourly entries
const TIME_ZONE = 'Asia/Kolkata';

// Opening intervals [openHour, closeHour) by centre kind, Mon–Sat.
const CENTRE_HOURS = {
  ration: [[9, 13], [16, 19]],
  tehsil: [[10, 17]],
  eseva: [[9, 18]],
  default: [[9, 17]],
};

// Base expected queue length per hour, index 0 = 8 AM ... 12 = 8 PM.
// Values in closed hours are never shown (marked Closed instead).
const BASE_QUEUE = {
  ration: [7, 9, 11, 9, 7, 5, 4, 5, 6, 8, 10, 7, 4],
  tehsil: [3, 6, 9, 12, 14, 13, 11, 9, 6, 4, 3, 2, 1],
  eseva: [2, 5, 10, 12, 11, 8, 7, 6, 5, 4, 3, 2, 1],
  default: [3, 5, 7, 8, 7, 6, 5, 5, 5, 4, 3, 2, 1],
};

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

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

/** Wall-clock parts of an instant in IST. weekday: 0 = Sunday. */
function istParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23', weekday: 'short',
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type).value;
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  return {
    year, month, day,
    hour: Number(get('hour')) % 24,
    minute: Number(get('minute')),
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
  };
}

function dateString(year, month, day) {
  return [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

/** Add days to an IST calendar date, returning {year, month, day, weekday}. */
function addDays(parts, offset) {
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + offset));
  return {
    year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}

/** Is the centre open at these IST parts? Sunday: closed all day. */
function isOpenAt(kind, parts) {
  if (parts.weekday === 0) return false;
  const minutes = parts.hour * 60 + parts.minute;
  return CENTRE_HOURS[kind].some(([open, close]) => minutes >= open * 60 && minutes < close * 60);
}

/** Is a forecast hour (e.g. 19 = 7–8 PM) an open hour on that weekday? */
function isOpenHour(kind, weekday, hour) {
  if (weekday === 0) return false;
  return CENTRE_HOURS[kind].some(([open, close]) => hour >= open && hour < close);
}

/** 9 -> "9:00 AM", 16 -> "4:00 PM". */
function formatClock(hour) {
  const suffix = hour < 12 || hour === 24 ? 'AM' : 'PM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:00 ${suffix}`;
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
  if (startSuffix === endSuffix) return `${start12}:00–${end12}:00 ${endSuffix}`;
  return `${start12}:00 ${startSuffix}–${end12}:00 ${endSuffix}`;
}

/** Human-readable centre hours for API/UI display. */
function centreHours(kind) {
  const intervals = CENTRE_HOURS[kind].map(([open, close]) => ({
    openHour: open,
    closeHour: close,
    label: `${formatClock(open)}–${formatClock(close)}`,
  }));
  return {
    timezone: TIME_ZONE,
    days: 'Monday–Saturday',
    sundayClosed: true,
    intervals,
    label: `${intervals.map((i) => i.label).join(' & ')} (Mon–Sat, Sunday closed)`,
  };
}

/**
 * Next opening after `parts` (IST), or null if open right now.
 * Returns { hour, label, date, dayLabel, display, opensAt } where
 * display reads like "today 4:00 PM" / "tomorrow 9:00 AM" / "Monday 9:00 AM".
 */
function nextOpening(kind, parts) {
  if (isOpenAt(kind, parts)) return null;
  const minutesNow = parts.hour * 60 + parts.minute;
  for (let offset = 0; offset <= 7; offset++) {
    const day = addDays(parts, offset);
    if (day.weekday === 0) continue; // Sunday closed
    for (const [open] of CENTRE_HOURS[kind]) {
      if (offset === 0 && open * 60 <= minutesNow) continue;
      const dayLabel = offset === 0 ? 'today' : offset === 1 ? 'tomorrow' : DAY_NAMES[day.weekday];
      const date = dateString(day.year, day.month, day.day);
      return {
        hour: open,
        label: formatClock(open),
        date,
        dayLabel,
        display: `${dayLabel} ${formatClock(open)}`,
        opensAt: `${date}T${String(open).padStart(2, '0')}:00:00+05:30`,
      };
    }
  }
  return null;
}

/** Day-of-week multiplier. `day` is 0 = Sunday ... 6 = Saturday. */
function dayOfWeekFactor(kind, day) {
  if (kind === 'ration') {
    if (day === 6) return 1.15; // Saturday: weekly ration collection
    if (day === 1) return 1.05;
    return 1.0;
  }
  if (kind === 'tehsil' || kind === 'eseva') {
    if (day === 6) return 0.7; // Saturday: quieter office day
    if (day === 1) return 1.15; // Monday rush after the weekend
    if (day === 5) return 1.05;
    return 1.0;
  }
  if (day === 6) return 0.7;
  if (day === 1) return 1.1;
  return 1.0;
}

/** Deterministic pseudo-random factor in [0.90, 1.10]. */
function seededFactor(centreId, hour) {
  let hash = (Math.imul(Number(centreId) || 0, 374761393) + Math.imul(hour, 668265263)) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 0;
  hash ^= hash >>> 16;
  return 0.9 + ((hash >>> 0) % 21) / 100;
}

function crowdLevelFor(expectedQueue) {
  if (expectedQueue >= 10) return 'High';
  if (expectedQueue >= 5) return 'Medium';
  return 'Low';
}

/** Build the 13 hourly entries for one IST calendar day. */
function buildForecast(kind, centre, weekday, counters, avgServiceMinutes) {
  const dowFactor = dayOfWeekFactor(kind, weekday);
  const forecast = [];
  for (let hour = FIRST_HOUR; hour <= LAST_HOUR; hour++) {
    if (!isOpenHour(kind, weekday, hour)) {
      forecast.push({
        hour,
        label: formatHourLabel(hour),
        isOpen: false,
        crowdLevel: 'Closed',
        expectedQueue: 0,
        predictedWaitMinutes: null,
      });
      continue;
    }
    const expectedQueue = Math.max(
      0,
      Math.round(BASE_QUEUE[kind][hour - FIRST_HOUR] * dowFactor * seededFactor(centre.id, hour))
    );
    forecast.push({
      hour,
      label: formatHourLabel(hour),
      isOpen: true,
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
  return forecast;
}

function bestOf(entries) {
  return entries.reduce((min, entry) =>
    entry.predictedWaitMinutes < min.predictedWaitMinutes ? entry : min
  );
}

/**
 * Forecast crowd for a centre as of `date` (default: now), in IST.
 *
 * Returns today's 13 hourly entries (closed hours marked Closed),
 * isOpenNow, nextOpening (null while open), centre hours, and
 * bestTime: the quietest *upcoming* open slot — later today if any
 * open hours remain, otherwise the best slot on the next open day
 * (bestTime.dayLabel / .date say which day it belongs to).
 */
function forecastCrowd(centre, date) {
  const safeCentre = centre || {};
  const parsedDate = date === undefined ? new Date() : new Date(date);
  const instant = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const now = istParts(instant);

  const kind = inferCentreKind(safeCentre);
  const counters = Math.max(1, Number(safeCentre.counters) || 1);
  const services = Array.isArray(safeCentre.services) ? safeCentre.services : [];
  const avgServiceMinutes = services.length
    ? services.reduce((sum, s) => sum + (Number(s.avgServiceMinutes) || 0), 0) / services.length
    : 10;

  const forecast = buildForecast(kind, safeCentre, now.weekday, counters, avgServiceMinutes);
  const openNow = isOpenAt(kind, now);
  const opening = nextOpening(kind, now);

  // Best upcoming slot: open hours from the current hour onwards.
  const upcomingToday = forecast.filter((entry) => entry.isOpen && entry.hour >= now.hour);
  let best;
  let bestDay;
  if (upcomingToday.length) {
    best = bestOf(upcomingToday);
    bestDay = { ...now, offset: 0 };
  } else {
    // No open hours left today (evening / Sunday): use the next open day.
    let offset = 1;
    while (addDays(now, offset).weekday === 0) offset++;
    bestDay = { ...addDays(now, offset), offset };
    const nextDayForecast = buildForecast(
      kind, safeCentre, bestDay.weekday, counters, avgServiceMinutes
    );
    best = bestOf(nextDayForecast.filter((entry) => entry.isOpen));
  }
  const bestDayLabel =
    bestDay.offset === 0 ? 'today' : bestDay.offset === 1 ? 'tomorrow' : DAY_NAMES[bestDay.weekday];
  const bestTime = {
    hour: best.hour,
    label: best.label,
    predictedWaitMinutes: best.predictedWaitMinutes,
    windowLabel: formatWindowLabel(best.hour),
    date: dateString(bestDay.year, bestDay.month, bestDay.day),
    dayLabel: bestDayLabel,
  };

  return {
    forecast,
    bestTime,
    hours: centreHours(kind),
    isOpenNow: openNow,
    nextOpening: opening,
    date: dateString(now.year, now.month, now.day),
    currentHour:
      forecast.find((entry) => entry.hour === now.hour) || null,
  };
}

module.exports = {
  forecastCrowd,
  inferCentreKind,
  formatHourLabel,
  formatWindowLabel,
  centreHours,
  isOpenAt,
  nextOpening,
  istParts,
  CENTRE_HOURS,
  FIRST_HOUR,
  LAST_HOUR,
};
