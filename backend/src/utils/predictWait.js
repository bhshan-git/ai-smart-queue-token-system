/**
 * predictWait.js — Waiting-time prediction for the Smart Queue system.
 *
 * Formula
 * -------
 *   predictedWait = ceil( (tokensAhead / counters) * avgServiceMinutes * peakFactor )
 *
 * Reasoning (easy to explain in viva):
 *   - `tokensAhead` people must be served before you.
 *   - `counters` people are served in parallel, so the queue effectively
 *     moves `counters` times faster: batches = tokensAhead / counters.
 *   - Each batch takes about `avgServiceMinutes` for the chosen service.
 *   - `peakFactor` inflates the estimate during rush hours, when counters
 *     slow down (more queries, document checks, network load, etc.):
 *        10:00–13:00  -> 1.30  (morning rush at ration shops / offices)
 *        13:00–15:00  -> 1.15  (post-lunch crowd)
 *        other hours  -> 1.00
 *
 * Note: this is the simple rule-based predictor used by the live API.
 * The trained ML version of this model (regression on historical token
 * data: queue length, counters, service type, hour, day of week) lives
 * in the ../ml folder of this project and can replace this function
 * behind the same interface.
 */

function getPeakHourFactor(hour) {
  if (hour >= 10 && hour < 13) return 1.3;
  if (hour >= 13 && hour < 15) return 1.15;
  return 1.0;
}

/**
 * @param {Object} params
 * @param {number} params.tokensAhead       People ahead of you in the queue.
 * @param {number} params.counters          Active service counters at the centre.
 * @param {number} params.avgServiceMinutes Average minutes to serve one person.
 * @param {number} [params.hour]            Hour of day (0-23); defaults to now.
 * @returns {number} Predicted waiting time in whole minutes (0 if nobody ahead).
 */
function predictWaitMinutes({ tokensAhead, counters, avgServiceMinutes, hour }) {
  const ahead = Math.max(0, Number(tokensAhead) || 0);
  if (ahead === 0) return 0;

  const safeCounters = Math.max(1, Number(counters) || 1);
  const safeAvg = Math.max(1, Number(avgServiceMinutes) || 10);
  const safeHour = hour === undefined ? new Date().getHours() : hour;

  const peakFactor = getPeakHourFactor(safeHour);
  const wait = (ahead / safeCounters) * safeAvg * peakFactor;
  return Math.ceil(wait);
}

module.exports = { predictWaitMinutes, getPeakHourFactor };
