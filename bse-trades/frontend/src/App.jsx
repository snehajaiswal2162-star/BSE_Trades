
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const PAGE = 100;
const API_BASE = import.meta.env.VITE_API_BASE_URL || '';
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour12: true }) : '—');
const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { hour12: true }) : '—');
const inr = (n) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function App() {
  const [trades, setTrades] = useState([]);
  const [status, setStatus] = useState({ pulling: false, pull: null, lastPullAt: null, total: 0 });
  const [fresh, setFresh] = useState(new Set());
  const [toast, setToast] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const hasConnected = useRef(false);

  // Load stored trades immediately when the dashboard opens.
  const loadStored = useCallback(async () => {
  const res = await fetch(`${API_BASE}/api/trades`);
    const data = await res.json();
    setTrades(data.trades);
    setStatus({
      pulling: data.pulling,
      pull: data.pull,
      lastPullAt: data.lastPullAt,
      total: data.total
    });
  }, []);

  useEffect(() => {
    loadStored().catch(() => setError('Backend not reachable'));

    // Server push using SSE. No polling.
    const es = new EventSource(`${API_BASE}/api/events`);

    es.onopen = () => {
      setLive(true);
      setError('');
      if (hasConnected.current) loadStored().catch(() => {});
      hasConnected.current = true;
    };

    es.onerror = () => setLive(false);

    es.addEventListener('status', (e) => {
  const data = JSON.parse(e.data);

  setStatus((s) => ({ ...s, ...data }));

  if (data.total === 0) {
    setTrades([]);
    setQuery('');
    setLimit(PAGE);
    setFresh(new Set());
    setToast('');
  }
});

    es.addEventListener('pull-started', (e) =>
      setStatus((s) => ({ ...s, ...JSON.parse(e.data) }))
    );

    es.addEventListener('pull-failed', (e) =>
      setError(`Pull failed: ${JSON.parse(e.data).error}`)
    );

    es.addEventListener('pull-completed', (e) => {
      const { newTrades, ...st } = JSON.parse(e.data);

      setStatus((s) => ({ ...s, ...st }));

      setTrades((prev) => {
        const map = new Map(prev.map((t) => [t.tradeId, t]));
        newTrades.forEach((t) => map.set(t.tradeId, t));
        return [...map.values()].sort((a, b) =>
          b.timestamp.localeCompare(a.timestamp)
        );
      });

      setFresh(new Set(newTrades.map((t) => t.tradeId)));
      setToast(`${newTrades.length} new trade${newTrades.length === 1 ? '' : 's'} received`);

      setTimeout(() => {
        setFresh(new Set());
        setToast('');
      }, 8000);
    });

    return () => es.close();
  }, [loadStored]);

  const startPull = async () => {
    setError('');
    const res = await fetch(`${API_BASE}/api/pull`, { method: 'POST' });
    if (!res.ok && res.status !== 409) setError('Could not start pull');
  };

  const startFresh = async () => {
  if (!window.confirm('This will clear all stored trades and reset the dashboard. Continue?')) {
    return;
  }

  setError('');
  setToast('');
  setQuery('');
  setLimit(PAGE);
  setFresh(new Set());

  try {
    const res = await fetch(`${API_BASE}/api/reset`, { method: 'POST' });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error || 'Could not reset dashboard');
      return;
    }

    setTrades([]);
    setStatus({
      pulling: false,
      pull: null,
      lastPullAt: null,
      total: 0,
      lastNewCount: 0,
    });
  } catch {
    setError('Backend not reachable — could not reset dashboard');
  }
};

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return trades;
    return trades.filter((t) =>
      `${t.tradeId} ${t.client} ${t.symbol}`.toLowerCase().includes(q)
    );
  }, [trades, query]);

  const turnover = useMemo(
    () => trades.reduce((s, t) => s + t.quantity * t.price, 0),
    [trades]
  );

  return (
    <div className="page">
      <header>
        <div>
          <h1>BSE Trades Dashboard</h1>
          <p className="sub">
            Stored trades load instantly. New trades are pushed here when a pull completes.
          </p>
        </div>

        <div className="actions">
          <span className={`dot ${live ? 'on' : 'off'}`} title="Live connection" />
          <span className="livetxt">{live ? 'Live' : 'Reconnecting…'}</span>
          <button onClick={startPull} disabled={status.pulling}>
  {status.pulling ? 'Pull in progress…' : 'Pull from BSE'}
</button>

<button onClick={startFresh} disabled={status.pulling}>
  Start Fresh
</button>
        </div>
      </header>

      {/* Pull processing banner removed. Pull continues silently in the background. */}

      {toast && <div className="banner ok">✔ {toast}</div>}
      {error && <div className="banner err">{error}</div>}

      <section className="stats">
        <div className="card">
          <span>Trades stored</span>
          <b>{trades.length.toLocaleString()}</b>
        </div>

        <div className="card">
          <span>Total turnover</span>
          <b>₹{inr(turnover)}</b>
        </div>

        <div className="card">
          <span>Last pull completed</span>
          <b className="small">{fmtDateTime(status.lastPullAt)}</b>
        </div>
      </section>

      <div className="toolbar">
        <input
          placeholder="Search trade ID, client or symbol…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
        />
        <span className="muted">
          Showing {Math.min(limit, filtered.length).toLocaleString()} of {filtered.length.toLocaleString()}
        </span>
      </div>

      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Trade ID</th>
              <th>Client</th>
              <th>Symbol</th>
              <th className="r">Qty</th>
              <th className="r">Price (₹)</th>
              <th className="r">Value (₹)</th>
              <th>Timestamp</th>
            </tr>
          </thead>

          <tbody>
            {filtered.slice(0, limit).map((t) => (
              <tr key={t.tradeId} className={fresh.has(t.tradeId) ? 'new' : ''}>
                <td className="mono">{t.tradeId}</td>
                <td>{t.client}</td>
                <td><b>{t.symbol}</b></td>
                <td className="r">{t.quantity.toLocaleString('en-IN')}</td>
                <td className="r">{inr(t.price)}</td>
                <td className="r">{inr(t.quantity * t.price)}</td>
                <td>{fmtDateTime(t.timestamp)}</td>
              </tr>
            ))}

            {!filtered.length && (
              <tr>
                <td colSpan="7" className="empty">
                  {status.pulling
                    ? 'First pull in progress — trades will appear here when it completes.'
                    : 'No trades yet. Click “Pull from BSE”.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {limit < filtered.length && (
        <button className="more" onClick={() => setLimit((l) => l + PAGE)}>
          Show 100 more
        </button>
      )}
    </div>
  );
}
