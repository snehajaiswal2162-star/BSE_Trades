// Mock BSE Exchange API.
// GET /getTrades is SLOW by design (default 15 min). Two behaviours:
//   1. ?callbackUrl=<url>  -> 202 Accepted immediately; trades are POSTed to the callback
//                             when the "pull" finishes (webhook). This is what our backend uses.
//   2. no callbackUrl       -> legacy synchronous mode: the connection is held open for the whole
//                             delay (this is the call a 30s network limit would kill).
import express from 'express';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT ?? 4000);
const PULL_DELAY_SECONDS = Number(process.env.PULL_DELAY_SECONDS ?? 5); // 5 seconds
const TOTAL_TRADES = Number(process.env.TOTAL_TRADES ?? 3000);
const INITIAL_TRADES = Number(process.env.INITIAL_TRADES ?? 2000);
const GROWTH_PER_PULL = Number(process.env.GROWTH_PER_PULL ?? 250);
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? 'dev-secret';

// ---------- deterministic seeded data ----------
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SYMBOLS = {
  RELIANCE: 2900, TCS: 4100, HDFCBANK: 1650, INFY: 1850, ICICIBANK: 1180,
  SBIN: 820, ITC: 470, LT: 3600, BHARTIARTL: 1500, HINDUNILVR: 2400,
  AXISBANK: 1120, KOTAKBANK: 1780, MARUTI: 12500, SUNPHARMA: 1700, TITAN: 3400,
};
const CLIENTS = Array.from({ length: 40 }, (_, i) => `CLT-${1001 + i}`);
function generateTrades(n) {
  const rand = mulberry32(42);
  const symbols = Object.keys(SYMBOLS);
  let ts = Date.UTC(2026, 0, 15, 3, 45, 0); // 09:15 IST
  return Array.from({ length: n }, (_, i) => {
    const symbol = symbols[Math.floor(rand() * symbols.length)];
    ts += Math.floor(rand() * 14000) + 1000;
    return {
      tradeId: `BSE-${String(i + 1).padStart(6, '0')}`,
      client: CLIENTS[Math.floor(rand() * CLIENTS.length)],
      symbol,
      quantity: (Math.floor(rand() * 500) + 1) * 10,
      price: Number((SYMBOLS[symbol] * (0.98 + rand() * 0.04)).toFixed(2)),
      timestamp: new Date(ts).toISOString(),
    };
  });
}
const ALL_TRADES = generateTrades(TOTAL_TRADES);

// ---------- jobs ----------
const jobs = new Map();
let pullCount = 0;

function snapshot() {
  const visible = Math.min(TOTAL_TRADES, INITIAL_TRADES + pullCount * GROWTH_PER_PULL);
  pullCount += 1; // the exchange keeps trading: each pull sees a few more trades
  return ALL_TRADES.slice(0, visible);
}

async function deliver(callbackUrl, payload, attempt = 1) {
  try {
    const res = await fetch(callbackUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Secret': WEBHOOK_SECRET },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    console.log(`[mock-bse] job ${payload.jobId} delivered (${payload.count} trades)`);
  } catch (err) {
    if (attempt >= 4) return console.error(`[mock-bse] giving up on ${payload.jobId}: ${err.message}`);
    const wait = 2 ** attempt * 1000;
    console.warn(`[mock-bse] delivery failed (${err.message}); retry in ${wait}ms`);
    setTimeout(() => deliver(callbackUrl, payload, attempt + 1), wait);
  }
}

const app = express();

app.get('/getTrades', (req, res) => {
  const { callbackUrl } = req.query;
  const trades = snapshot();
  const jobId = crypto.randomUUID();
  const delayMs = PULL_DELAY_SECONDS * 1000;
  const completesAt = new Date(Date.now() + delayMs).toISOString();

  if (callbackUrl) {
    try { new URL(String(callbackUrl)); } catch { return res.status(400).json({ error: 'invalid callbackUrl' }); }
    jobs.set(jobId, { status: 'running', count: trades.length, completesAt });
    setTimeout(() => {
      jobs.set(jobId, { status: 'completed', count: trades.length, completesAt });
      deliver(String(callbackUrl), {
        jobId, status: 'completed', completedAt: new Date().toISOString(), count: trades.length, trades,
      });
    }, delayMs);
    console.log(`[mock-bse] job ${jobId} accepted, completes in ${PULL_DELAY_SECONDS}s`);
    return res.status(202).json({ jobId, status: 'accepted', delaySeconds: PULL_DELAY_SECONDS, estimatedCompletionAt: completesAt });
  }

  console.log(`[mock-bse] sync pull: holding connection for ${PULL_DELAY_SECONDS}s`);
  const timer = setTimeout(() => res.json({ jobId, count: trades.length, trades }), delayMs);
  req.on('close', () => clearTimeout(timer));
});

app.get('/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'unknown job' });
  res.json({ jobId: req.params.id, ...job });
});

app.get('/health', (_req, res) => res.json({ ok: true, pullDelaySeconds: PULL_DELAY_SECONDS, totalTrades: TOTAL_TRADES }));

app.listen(PORT, () => console.log(`[mock-bse] listening on :${PORT} (pull delay ${PULL_DELAY_SECONDS}s, ${TOTAL_TRADES} seeded trades)`));
