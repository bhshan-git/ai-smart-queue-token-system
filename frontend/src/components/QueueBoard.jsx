// QueueBoard.jsx
// Live Queue Board - the big-screen style view for all centres.
// Shows now-serving token, next tokens, queue length and average wait.
// Data comes from GET /tokens/board (merged with GET /centres for avg wait)
// and auto-refreshes every 10 seconds.

import { useCallback, useEffect, useState } from 'react';
import { getBoard, getCentres } from '../api';
import { formatWait } from '../utils';

export default function QueueBoard() {
  const [board, setBoard] = useState([]);
  const [centres, setCentres] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadBoard = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      // Board is the main data; centres add avg wait / address / counters.
      // If centres fail we still show the board, so handle them separately.
      const boardData = await getBoard();
      setBoard(Array.isArray(boardData) ? boardData : []);

      try {
        const centreData = await getCentres();
        setCentres(Array.isArray(centreData) ? centreData : []);
      } catch (err) {
        // Non-fatal: board still works without centre details
        setCentres([]);
      }

      setError('');
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message || 'Failed to load the live queue board.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBoard(true);
    const timer = setInterval(() => loadBoard(false), 10000);
    return () => clearInterval(timer);
  }, [loadBoard]);

  // Helper: find extra centre info (avg wait, address) for a board row
  function centreInfo(row) {
    return centres.find(
      (c) => String(c.id) === String(row.centreId) || c.name === row.centreName,
    );
  }

  // nextTokens may be an array of token numbers or token objects
  function nextTokenLabel(item) {
    if (item === null || item === undefined) return '-';
    if (typeof item === 'object') return item.tokenNumber ?? item.id ?? '-';
    return item;
  }

  if (loading) {
    return (
      <div className="card">
        <p className="muted">Loading live queue board...</p>
      </div>
    );
  }

  return (
    <div>
      <h2 className="section-title">Live Queue Board</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Now serving at every centre. This board refreshes automatically every 10 seconds.
        {lastUpdated && (
          <> Last updated {lastUpdated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}.</>
        )}
      </p>

      {error && <div className="alert alert-error">{error}</div>}

      {!error && board.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No centres are on the board right now. Once centres are added
            in the backend, their live queues will appear here.
          </p>
        </div>
      )}

      <div className="grid">
        {board.map((row) => {
          const info = centreInfo(row);
          const avgWait = row.avgWaitMinutes ?? info?.avgWaitMinutes;
          const queueLength = row.queueLength ?? info?.queueLength;
          const nextTokens = Array.isArray(row.nextTokens) ? row.nextTokens : [];

          return (
            <div className="card board-card" key={row.centreId ?? row.centreName}>
              <p className="centre-name">{row.centreName || info?.name || 'Centre'}</p>
              {(info?.type || info?.address) && (
                <p className="muted small" style={{ margin: '4px 0 0' }}>
                  {[info?.type, info?.address].filter(Boolean).join(' • ')}
                </p>
              )}

              <div className="muted small" style={{ marginTop: 16, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Now Serving
              </div>
              <div className="token-number">
                {row.nowServing ?? info?.nowServing ?? '-'}
              </div>

              <div className="stat-row" style={{ textAlign: 'left' }}>
                <div className="stat">
                  <div className="stat-value">{queueLength ?? '-'}</div>
                  <div className="stat-label">In queue</div>
                </div>
                <div className="stat">
                  <div className="stat-value">{formatWait(avgWait)}</div>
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
                        {nextTokenLabel(item)}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
