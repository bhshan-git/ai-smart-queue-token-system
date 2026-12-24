// CitizenDashboard.jsx
// Citizen view:
//  1. Choose a centre + service (fetched from GET /centres) and book a token
//  2. "My Tokens" list with live status, tokens ahead, AI predicted
//     waiting time and expected turn time. Auto-refreshes every 10 seconds.
//  3. "AI Crowd Forecast" for the selected centre (GET /centres/:id/forecast):
//     expected crowd per hour (8 AM - 8 PM) + best time to visit. This is
//     extra information only - if it fails to load, booking still works.

import { useCallback, useEffect, useState } from 'react';
import { bookToken, getCentreForecast, getCentres, getMyTokens } from '../api';
import { formatDateTime, formatTime, formatWait, statusClass, statusLabel } from '../utils';

export default function CitizenDashboard() {
  const [centres, setCentres] = useState([]);
  const [centreId, setCentreId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [myTokens, setMyTokens] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  // Crowd forecast has its own loading/error state so a forecast problem
  // never blocks or hides the booking form above it.
  const [forecast, setForecast] = useState(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState('');

  // Selected centre object (to show its services in the second dropdown)
  const selectedCentre = centres.find((c) => String(c.id) === String(centreId));

  // Load centres + my tokens together
  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [centreData, tokenData] = await Promise.all([
        getCentres(),
        getMyTokens(),
      ]);

      const centreList = Array.isArray(centreData) ? centreData : [];
      setCentres(centreList);
      setMyTokens(Array.isArray(tokenData) ? tokenData : []);
      setError('');
      setLastUpdated(new Date());

      // Pre-select the first centre + its first service on first load
      setCentreId((prev) => prev || (centreList[0] ? String(centreList[0].id) : ''));
    } catch (err) {
      setError(err.message || 'Failed to load data.');
    } finally {
      setLoading(false);
    }
  }, []);

  // First load + auto-refresh every 10 seconds
  useEffect(() => {
    loadData(true);
    const timer = setInterval(() => loadData(false), 10000);
    return () => clearInterval(timer);
  }, [loadData]);

  // When centre changes, default to its first service
  useEffect(() => {
    if (selectedCentre && selectedCentre.services && selectedCentre.services.length > 0) {
      setServiceId((prev) => {
        const stillValid = selectedCentre.services.some(
          (s) => String(s.id) === String(prev),
        );
        return stillValid ? prev : String(selectedCentre.services[0].id);
      });
    } else {
      setServiceId('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centreId, centres]);

  // Fetch the AI crowd forecast whenever the selected centre changes.
  useEffect(() => {
    if (!centreId) {
      setForecast(null);
      setForecastError('');
      setForecastLoading(false);
      return undefined;
    }

    let cancelled = false; // ignore a slow response for an old centre
    setForecastLoading(true);
    setForecastError('');

    getCentreForecast(centreId)
      .then((data) => {
        if (!cancelled) setForecast(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setForecast(null);
          setForecastError(
            err.message || 'Crowd forecast is not available right now.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setForecastLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [centreId]);

  async function handleBook(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!centreId || !serviceId) {
      setError('Please select a centre and a service first.');
      return;
    }

    setBooking(true);
    try {
      const token = await bookToken({
        // Send numbers when the ids look numeric, otherwise keep as-is
        centreId: isNaN(Number(centreId)) ? centreId : Number(centreId),
        serviceId: isNaN(Number(serviceId)) ? serviceId : Number(serviceId),
      });
      setSuccess(
        `Token ${token.tokenNumber ?? ''} booked successfully at ${token.centreName || 'your centre'}!`,
      );
      await loadData(false); // refresh "My Tokens" right away
    } catch (err) {
      setError(err.message || 'Could not book the token. Please try again.');
    } finally {
      setBooking(false);
    }
  }

  if (loading) {
    return (
      <div className="card">
        <p className="muted">Loading centres and your tokens...</p>
      </div>
    );
  }

  // ---- Derived values for the AI Crowd Forecast chart ----
  const forecastEntries = Array.isArray(forecast?.forecast)
    ? forecast.forecast
    : [];
  const bestTime = forecast?.bestTime || null;
  const currentHour = forecast?.currentHour || null;
  const isOpenNow = forecast?.isOpenNow;
  const nextOpening = forecast?.nextOpening || null;
  const centreHours = forecast?.hours || null;
  const centreClosedNow = isOpenNow === false;
  // Tallest bar = biggest expected queue (fall back to 1 to avoid /0).
  const maxExpectedQueue = Math.max(
    1,
    ...forecastEntries.map((entry) => Number(entry.expectedQueue) || 0),
  );
  const waitSaved =
    bestTime && currentHour && !centreClosedNow
      ? Math.round(
          (Number(currentHour.predictedWaitMinutes) || 0) -
            (Number(bestTime.predictedWaitMinutes) || 0),
        )
      : 0;
  const bestDayPrefix =
    bestTime?.dayLabel && bestTime.dayLabel !== 'today'
      ? `${bestTime.dayLabel.charAt(0).toUpperCase()}${bestTime.dayLabel.slice(1)} · `
      : '';
  const forecastAdvice = !bestTime
    ? ''
    : centreClosedNow
      ? `The centre is closed right now and opens ${nextOpening?.display || 'at the next opening'}. Book your token now and arrive at the best time above.`
      : waitSaved > 0
        ? `Visiting around ${bestTime.windowLabel || bestTime.label} could save you about ${formatWait(waitSaved)} compared to going now.`
        : 'Now is already one of the quietest times today, so it is a good time to visit.';

  return (
    <div>
      <h2 className="section-title">Citizen Dashboard</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Book a token and track your turn live.
        {lastUpdated && (
          <> Last updated {lastUpdated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}.</>
        )}
      </p>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="grid" style={{ alignItems: 'start' }}>
        {/* ---- Book a token ---- */}
        <div className="card">
          <h3>Book a Token</h3>

          {centres.length === 0 && !error && (
            <div className="alert alert-info">
              No centres are available right now. Please check again later.
            </div>
          )}

          <form onSubmit={handleBook}>
            <label htmlFor="centre">Centre</label>
            <select
              id="centre"
              value={centreId}
              onChange={(e) => setCentreId(e.target.value)}
              required
            >
              <option value="" disabled>
                Select a centre
              </option>
              {centres.map((centre) => (
                <option key={centre.id} value={centre.id}>
                  {centre.name}
                  {centre.type ? ` (${centre.type})` : ''}
                </option>
              ))}
            </select>

            {selectedCentre && (
              <p className="muted small" style={{ margin: '8px 0 0' }}>
                {selectedCentre.address}
                {selectedCentre.counters
                  ? ` • ${selectedCentre.counters} counter(s)`
                  : ''}
                {selectedCentre.queueLength !== undefined
                  ? ` • Queue: ${selectedCentre.queueLength}`
                  : ''}
                {selectedCentre.avgWaitMinutes !== undefined
                  ? ` • Avg wait: ${formatWait(selectedCentre.avgWaitMinutes)}`
                  : ''}
              </p>
            )}

            <label htmlFor="service">Service</label>
            <select
              id="service"
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              required
            >
              <option value="" disabled>
                Select a service
              </option>
              {(selectedCentre?.services || []).map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                  {service.avgServiceMinutes
                    ? ` (~${service.avgServiceMinutes} min)`
                    : ''}
                </option>
              ))}
            </select>

            <button className="btn" type="submit" disabled={booking || centres.length === 0}>
              {booking ? 'Booking...' : 'Book Token'}
            </button>
          </form>
        </div>

        {/* ---- My tokens ---- */}
        <div>
          <h3 style={{ marginTop: 0 }}>My Tokens</h3>

          {myTokens.length === 0 && !error && (
            <div className="card">
              <p className="muted" style={{ margin: 0 }}>
                You have not booked any token yet. Book your first token
                using the form and it will appear here with live status.
              </p>
            </div>
          )}

          <div style={{ display: 'grid', gap: 16 }}>
            {myTokens.map((token) => (
              <div className="card" key={token.id}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div className="muted small">Your token</div>
                    <div className="token-number token-number-sm">
                      {token.tokenNumber ?? '-'}
                    </div>
                    <div>
                      <strong>{token.centreName || 'Centre'}</strong>
                      {token.serviceName && (
                        <span className="muted"> • {token.serviceName}</span>
                      )}
                    </div>
                  </div>
                  <span className={statusClass(token.status)}>
                    {statusLabel(token.status)}
                  </span>
                </div>

                <div className="stat-row">
                  <div className="stat">
                    <div className="stat-value">
                      {token.tokensAhead ?? '-'}
                    </div>
                    <div className="stat-label">Tokens ahead</div>
                  </div>
                  <div className="stat">
                    <div className="stat-value">
                      {formatWait(token.predictedWaitMinutes)}
                    </div>
                    <div className="stat-label">AI predicted wait</div>
                  </div>
                  <div className="stat">
                    <div className="stat-value">
                      {formatTime(token.expectedTurnTime)}
                    </div>
                    <div className="stat-label">Expected turn time</div>
                  </div>
                </div>

                {token.bookedAt && (
                  <p className="muted small" style={{ marginBottom: 0 }}>
                    Booked at {formatDateTime(token.bookedAt)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ---- AI Crowd Forecast for the selected centre ---- */}
      <div className="card forecast-card">
        <h3>AI Crowd Forecast</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Expected crowd at{' '}
          <strong>
            {forecast?.centre?.name || selectedCentre?.name || 'the selected centre'}
          </strong>{' '}
          today, hour by hour (8 AM – 8 PM). Plan your visit for a quieter
          time and wait less.
          {centreHours?.label && (
            <>
              {' '}
              Open {centreHours.label} (IST); grey bars are closed hours.
            </>
          )}
        </p>

        {centreClosedNow && forecastEntries.length > 0 && (
          <div className="alert alert-info">
            🔒 <strong>Centre Closed</strong> — opens{' '}
            {nextOpening?.display || 'at the next opening'}
            {centreHours?.label ? ` · Hours: ${centreHours.label}` : ''}. You
            can still book a token; it will be for the next opening.
          </div>
        )}

        {forecastLoading && (
          <p className="muted">Loading crowd forecast...</p>
        )}

        {!forecastLoading && forecastError && (
          <div className="alert alert-info" style={{ marginBottom: 0 }}>
            Crowd forecast could not be loaded ({forecastError}) You can
            still book a token above.
          </div>
        )}

        {!forecastLoading && !forecastError && forecastEntries.length === 0 && (
          <p className="muted" style={{ marginBottom: 0 }}>
            No forecast is available for this centre right now.
          </p>
        )}

        {!forecastLoading && forecastEntries.length > 0 && (
          <div className="forecast-layout">
            <div>
              <div className="forecast-chart-scroll">
                <div
                  className="forecast-chart"
                  role="img"
                  aria-label={`Expected crowd by hour at ${
                    forecast?.centre?.name || selectedCentre?.name || 'selected centre'
                  }. Best time to visit: ${
                    bestTime?.windowLabel || bestTime?.label || 'not available'
                  }.`}
                >
                  {forecastEntries.map((entry) => {
                    const isCurrentHour =
                      currentHour && Number(entry.hour) === Number(currentHour.hour);
                    const crowdClass = `crowd-${String(entry.crowdLevel || '')
                      .toLowerCase()
                      .replace(/\s+/g, '-')}`;
                    const isClosed =
                      entry.isOpen === false || entry.crowdLevel === 'Closed';
                    const barHeight = isClosed
                      ? 7
                      : Math.max(
                          8,
                          Math.round(
                            ((Number(entry.expectedQueue) || 0) /
                              maxExpectedQueue) *
                              100,
                          ),
                        );
                    return (
                      <div
                        className={`forecast-bar-wrap${isCurrentHour ? ' is-current' : ''}${isClosed ? ' is-closed' : ''}`}
                        key={entry.hour}
                        title={
                          isClosed
                            ? `${entry.label}: Closed${centreHours?.label ? ` (${centreHours.label})` : ''}`
                            : `${entry.label}: ${entry.crowdLevel} crowd, expected queue ${entry.expectedQueue ?? '-'}, predicted wait ${formatWait(entry.predictedWaitMinutes)}`
                        }
                      >
                        <div className="forecast-bar-value">
                          {isClosed ? 'Closed' : (entry.expectedQueue ?? '-')}
                        </div>
                        <div className="forecast-bar-track">
                          <div
                            className={`forecast-bar ${crowdClass}`}
                            style={{ height: `${barHeight}%` }}
                          />
                        </div>
                        <div className="forecast-bar-label">{entry.label}</div>
                        <div className="forecast-now-label">
                          {isCurrentHour ? 'Now' : ' '}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="forecast-legend">
                <span>
                  <span className="legend-dot crowd-low" /> Low
                </span>
                <span>
                  <span className="legend-dot crowd-medium" /> Medium
                </span>
                <span>
                  <span className="legend-dot crowd-high" /> High (peak)
                </span>
                <span>
                  <span className="legend-dot crowd-closed" /> Closed
                </span>
                <span className="muted">Number on each bar = expected queue</span>
              </div>
            </div>

            {/* ---- Best time to visit ---- */}
            {bestTime && (
              <div className="best-time-card">
                <div className="muted small">Best time to visit</div>
                <div className="best-time-window">
                  {bestDayPrefix}
                  {bestTime.windowLabel || bestTime.label}
                </div>
                <div className="stat-row" style={{ marginTop: 10 }}>
                  <div className="stat">
                    <div className="stat-value">
                      {formatWait(bestTime.predictedWaitMinutes)}
                    </div>
                    <div className="stat-label">Expected wait then</div>
                  </div>
                  {centreClosedNow ? (
                    <div className="stat">
                      <div className="stat-value">Closed</div>
                      <div className="stat-label">
                        Opens {nextOpening?.display || 'next opening'}
                      </div>
                    </div>
                  ) : (
                    currentHour && (
                      <div className="stat">
                        <div className="stat-value">
                          {formatWait(currentHour.predictedWaitMinutes)}
                        </div>
                        <div className="stat-label">
                          Expected wait now ({currentHour.label})
                        </div>
                      </div>
                    )
                  )}
                </div>
                <p className="small" style={{ marginBottom: 0 }}>
                  {forecastAdvice}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
