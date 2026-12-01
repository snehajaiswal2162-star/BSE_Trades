// Ingestion + push backend.
//  POST /api/pull       -> asks BSE to start a pull (returns in <1s, BSE answers 202)
//  POST /webhooks/bse   -> BSE calls us back when the 15-minute pull completes
//  GET  /api/trades     -> trades already stored (dashboard opens instantly)
//  GET  /api/events     -> Server-Sent Events: pushes pull-started / pull-completed to browsers
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.js';

const PORT = Number(process.env.PORT ?? 5000);
const BSE_URL = process.env.BSE_URL ?? 'http://localhost:4000';
const PUBLIC_URL = process.env.PUBLIC_URL ?? `http://localhost:${PORT}`;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? 'dev-secret';
const AUTO_PULL_ON_START = (process.env.AUTO_PULL_ON_START ?? 'true') === 'true';
const STALE_GRACE_MS = Number(process.env.STALE_GRACE_SECONDS ?? 120) * 1000;

store.load();

// ---------- SSE hub ----------
const clients = new Set();
function broadcast(event, data) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(frame);
}
// A pull whose webhook never arrived (e.g. we were down past BSE's retries) must not block forever.
// Evaluated lazily on read - no timer or scheduler involved.
const activePull = () => {
  const { pull } = store.getMeta();
  return pull && Date.now() < new Date(pull.expectedAt).getTime() + STALE_GRACE_MS ? pull : null;
};
const status = () => {
  const { lastPullAt, lastNewCount } = store.getMeta();
  const pull = activePull();
  return { pulling: Boolean(pull), pull, lastPullAt, lastNewCount, total: store.count() };
};

// ---------- pull orchestration ----------
async function startPull() {
  if (activePull()) return { started: false, reason: 'pull already in progress' };
  const callbackUrl = `${PUBLIC_URL}/webhooks/bse`;
  // This request is short-lived: BSE replies 202 immediately, so we never hold a connection > 30s.
  const res = await fetch(`${BSE_URL}/getTrades?callbackUrl=${encodeURIComponent(callbackUrl)}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status !== 202) throw new Error(`BSE returned ${res.status}`);
  const job = await res.json();
  const pull = { jobId: job.jobId, startedAt: new Date().toISOString(), expectedAt: job.estimatedCompletionAt };
  store.setMeta({ pull });
  broadcast('pull-started', status());
  console.log(`[api] pull started: job ${job.jobId}, expected ${job.estimatedCompletionAt}`);
  return { started: true, pull };
}

// ---------- http ----------
const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));

app.get('/api/trades', (_req, res) => res.json({ ...status(), trades: store.getAll() }));
app.get('/api/status', (_req, res) => res.json(status()));
// Reset dashboard data for a fresh demo
app.post('/api/reset', (_req, res) => {
  if (activePull()) {
    return res.status(409).json({ error: 'Cannot reset while a pull is in progress' });
  }

  store.reset();
  broadcast('status', status());

  res.json({
    success: true,
    message: 'Dashboard reset successfully',
    ...status(),
    trades: store.getAll(),
  });
});

app.post('/api/pull', async (_req, res) => {
  try {
    const out = await startPull();
    res.status(out.started ? 202 : 409).json({ ...out, ...status() });
  } catch (err) {
    console.error('[api] pull failed to start:', err.message);
    broadcast('pull-failed', { error: err.message });
    res.status(502).json({ error: err.message });
  }
});

app.post('/webhooks/bse', (req, res) => {
  const given = Buffer.from(String(req.get('X-Webhook-Secret') ?? ''));
  const wanted = Buffer.from(WEBHOOK_SECRET);
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) {
    return res.status(401).json({ error: 'bad signature' });
  }
  const { jobId, trades, completedAt } = req.body ?? {};
  if (!Array.isArray(trades)) return res.status(400).json({ error: 'trades[] required' });

  const fresh = store.upsertMany(trades); // idempotent: a retried webhook adds nothing twice
  store.setMeta({ pull: null, lastPullAt: completedAt ?? new Date().toISOString(), lastNewCount: fresh.length });
  store.save();
  console.log(`[api] job ${jobId} completed: ${trades.length} received, ${fresh.length} new, ${store.count()} total`);
  broadcast('pull-completed', { ...status(), newTrades: fresh });
  res.json({ ok: true, new: fresh.length });
});

app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 3000\n\n'); // browser auto-reconnects after 3s if any proxy cuts the stream
  res.write(`event: status\ndata: ${JSON.stringify(status())}\n\n`);
  clients.add(res);
  // comment frame only keeps proxies from idling the stream out; it carries no data
  const keepAlive = setInterval(() => res.write(': keep-alive\n\n'), 15_000);
  req.on('close', () => { clearInterval(keepAlive); clients.delete(res); });
});

// serve the built dashboard when it exists (npm run build)
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'frontend', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, () => {
  console.log(`[api] listening on :${PORT} | BSE at ${BSE_URL} | ${store.count()} trades already stored`);
  if (AUTO_PULL_ON_START && !activePull()) {
    startPull().catch((e) => console.error('[api] initial pull failed:', e.message));
  }
});
