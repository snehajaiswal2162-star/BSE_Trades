// Tiny durable trade store (JSON file, atomic writes). Swap for Postgres/Mongo in production.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const FILE = path.join(DIR, 'trades.json');

const trades = new Map(); // tradeId -> trade
let meta = { lastPullAt: null, lastNewCount: 0, pull: null };

export function load() {
  fs.mkdirSync(DIR, { recursive: true });
  if (!fs.existsSync(FILE)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const t of raw.trades ?? []) trades.set(t.tradeId, t);
    meta = { ...meta, ...(raw.meta ?? {}) };
  } catch (err) {
    console.error('[store] could not read data file, starting empty:', err.message);
  }
}

function persist() {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ meta, trades: [...trades.values()] }));
  fs.renameSync(tmp, FILE); // atomic swap -> never a half-written file
}

/** Idempotent upsert. Returns only the trades that were not already stored. */
export function upsertMany(incoming) {
  const fresh = [];
  for (const t of incoming) {
    if (!trades.has(t.tradeId)) fresh.push(t);
    trades.set(t.tradeId, t);
  }
  return fresh;
}

export const getAll = () => [...trades.values()].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
export const count = () => trades.size;
export const getMeta = () => meta;
export function setMeta(patch) { meta = { ...meta, ...patch }; persist(); }
export const save = persist;

export function reset() {
  trades.clear();
  meta = { lastPullAt: null, lastNewCount: 0, pull: null };
  persist();
}
