// CitizenDashboard.jsx
// Citizen view:
//  1. Choose a centre + service (fetched from GET /centres) and book a token
//  2. "My Tokens" list with live status, tokens ahead, AI predicted
//     waiting time and expected turn time. Auto-refreshes every 10 seconds.

import { useCallback, useEffect, useState } from 'react';
import { bookToken, getCentres, getMyTokens } from '../api';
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
    </div>
  );
}
