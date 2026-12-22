// AdminPanel.jsx
// Counter / Admin view (only shown when the logged-in user has role "admin").
//  - Select a centre
//  - "Call Next Token"  -> POST /tokens/call-next { centreId }
//  - "Mark Served"      -> POST /tokens/:id/served
//  - "No Show"          -> POST /tokens/:id/no-show
// The board for the selected centre auto-refreshes every 10 seconds.

import { useCallback, useEffect, useState } from 'react';
import { callNext, getBoard, getCentres, markNoShow, markServed } from '../api';
import { formatWait, statusClass, statusLabel } from '../utils';

export default function AdminPanel() {
  const [centres, setCentres] = useState([]);
  const [board, setBoard] = useState([]);
  const [centreId, setCentreId] = useState('');
  const [currentToken, setCurrentToken] = useState(null); // last called token
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false); // an admin action is in progress

  const selectedCentre = centres.find((c) => String(c.id) === String(centreId));
  const selectedBoard = board.find(
    (row) => String(row.centreId) === String(centreId),
  );

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [centreData, boardData] = await Promise.all([
        getCentres(),
        getBoard().catch(() => []), // board is helpful but not critical here
      ]);

      const centreList = Array.isArray(centreData) ? centreData : [];
      setCentres(centreList);
      setBoard(Array.isArray(boardData) ? boardData : []);
      setError('');
      setCentreId((prev) => prev || (centreList[0] ? String(centreList[0].id) : ''));
    } catch (err) {
      setError(err.message || 'Failed to load centres.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
    const timer = setInterval(() => loadData(false), 10000);
    return () => clearInterval(timer);
  }, [loadData]);

  // Convert a select value back to a number id when it looks numeric
  function idValue(value) {
    return isNaN(Number(value)) ? value : Number(value);
  }

  async function handleCallNext() {
    setError('');
    setSuccess('');
    if (!centreId) {
      setError('Please select a centre first.');
      return;
    }

    setWorking(true);
    try {
      const data = await callNext(idValue(centreId));
      // Expected response: { calledToken }
      const called = data?.calledToken ?? data?.token ?? data;

      if (!called || (called.tokenNumber === undefined && called.id === undefined)) {
        setCurrentToken(null);
        setSuccess('No waiting tokens in the queue for this centre.');
      } else {
        setCurrentToken(called);
        setSuccess(`Now calling token ${called.tokenNumber ?? called.id}.`);
      }
      await loadData(false);
    } catch (err) {
      setError(err.message || 'Could not call the next token.');
    } finally {
      setWorking(false);
    }
  }

  // Shared handler for "Mark Served" and "No Show"
  async function handleFinish(action) {
    setError('');
    setSuccess('');

    if (!currentToken || currentToken.id === undefined) {
      setError('Call the next token first, then mark it served or no-show.');
      return;
    }

    setWorking(true);
    try {
      if (action === 'served') {
        await markServed(currentToken.id);
        setSuccess(`Token ${currentToken.tokenNumber ?? currentToken.id} marked as served.`);
      } else {
        await markNoShow(currentToken.id);
        setSuccess(`Token ${currentToken.tokenNumber ?? currentToken.id} marked as no-show.`);
      }
      setCurrentToken(null);
      await loadData(false);
    } catch (err) {
      setError(err.message || 'Action failed. Please try again.');
    } finally {
      setWorking(false);
    }
  }

  if (loading) {
    return (
      <div className="card">
        <p className="muted">Loading counter panel...</p>
      </div>
    );
  }

  const nowServing = currentToken?.tokenNumber ?? selectedBoard?.nowServing ?? selectedCentre?.nowServing ?? '-';
  const queueLength = selectedBoard?.queueLength ?? selectedCentre?.queueLength;
  const nextTokens = Array.isArray(selectedBoard?.nextTokens)
    ? selectedBoard.nextTokens
    : [];

  return (
    <div>
      <h2 className="section-title">Counter / Admin Panel</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Select your centre, call the next token, and mark it served or no-show.
      </p>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="grid" style={{ alignItems: 'start' }}>
        <div className="card">
          <h3>Your Counter</h3>

          <label htmlFor="admin-centre">Centre</label>
          <select
            id="admin-centre"
            value={centreId}
            onChange={(e) => {
              setCentreId(e.target.value);
              setCurrentToken(null);
              setSuccess('');
            }}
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
            <p className="muted small">
              {selectedCentre.address}
              {selectedCentre.counters
                ? ` • ${selectedCentre.counters} counter(s)`
                : ''}
              {selectedCentre.avgWaitMinutes !== undefined
                ? ` • Avg wait: ${formatWait(selectedCentre.avgWaitMinutes)}`
                : ''}
            </p>
          )}

          <button
            className="btn"
            type="button"
            onClick={handleCallNext}
            disabled={working || !centreId}
          >
            {working ? 'Please wait...' : 'Call Next Token'}
          </button>

          <div className="btn-row">
            <button
              className="btn btn-green"
              type="button"
              onClick={() => handleFinish('served')}
              disabled={working || !currentToken}
            >
              Mark Served
            </button>
            <button
              className="btn btn-red"
              type="button"
              onClick={() => handleFinish('no-show')}
              disabled={working || !currentToken}
            >
              No Show
            </button>
          </div>

          {!currentToken && (
            <p className="muted small" style={{ marginTop: 12 }}>
              Tip: "Mark Served" and "No Show" become active after you call a token.
            </p>
          )}
        </div>

        <div className="card board-card">
          <p className="centre-name">
            {selectedCentre?.name || 'Select a centre'}
          </p>

          <div
            className="muted small"
            style={{ marginTop: 16, textTransform: 'uppercase', letterSpacing: '0.08em' }}
          >
            Now Serving
          </div>
          <div className="token-number">{nowServing}</div>

          {currentToken?.status && (
            <span className={statusClass(currentToken.status)}>
              {statusLabel(currentToken.status)}
            </span>
          )}
          {currentToken?.serviceName && (
            <p className="muted" style={{ marginBottom: 0 }}>
              Service: {currentToken.serviceName}
            </p>
          )}

          <div className="stat-row" style={{ textAlign: 'left' }}>
            <div className="stat">
              <div className="stat-value">{queueLength ?? '-'}</div>
              <div className="stat-label">In queue</div>
            </div>
            <div className="stat">
              <div className="stat-value">
                {formatWait(selectedCentre?.avgWaitMinutes)}
              </div>
              <div className="stat-label">Avg wait</div>
            </div>
          </div>

          {nextTokens.length > 0 && (
            <>
              <div className="muted small" style={{ marginTop: 16 }}>
                Next tokens
              </div>
              <div className="next-tokens">
                {nextTokens.slice(0, 5).map((item, index) => (
                  <span className="next-token-chip" key={index}>
                    {typeof item === 'object'
                      ? item.tokenNumber ?? item.id ?? '-'
                      : item}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
