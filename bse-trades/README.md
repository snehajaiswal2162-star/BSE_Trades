# BSE Trades – Mock Exchange API + Live Dashboard

Pulls trades from a slow (15 min) mock BSE API behind a 30-second connection limit, and shows them on a dashboard that opens instantly and updates itself, with **no polling, no cron, no refresh**.

Read the design in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Stack
Node.js + Express (mock API and backend), React + Vite (dashboard), Server-Sent Events, webhook callback.

## Setup
Requires Node.js 18+.

```bash
npm install          # installs all three packages (npm workspaces)
npm run start:demo   # BSE delay = 30s, quick to try
# or
npm start            # BSE delay = 15 minutes (the real scenario)
```
Open **http://localhost:5173**.

| Service | Port | Purpose |
|---|---|---|
| Mock BSE API | 4000 | `GET /getTrades`, configurable delay |
| Backend | 5000 | webhook receiver, store, SSE push |
| Dashboard | 5173 | React UI (proxies `/api` to 5000) |

## Try it
1. Start with `npm run start:demo`. The backend triggers one pull on startup and the dashboard shows a "Pull in progress" banner with the expected time.
2. After ~30s the trades appear on the open page, with no refresh.
3. Click **Pull from BSE** again: the table stays usable during the pull, then 250 new trades appear highlighted in green (the mock exchange reveals more trades on each pull, up to 3000).
4. Stop and restart the backend: stored trades load instantly because they are persisted in `backend/data/trades.json`.

## Configuration (env vars)
| Var | Default | Where |
|---|---|---|
| `PULL_DELAY_SECONDS` | `900` (15 min) | mock-bse |
| `TOTAL_TRADES` / `INITIAL_TRADES` / `GROWTH_PER_PULL` | `3000` / `2000` / `250` | mock-bse |
| `WEBHOOK_SECRET` | `dev-secret` | both |
| `BSE_URL`, `PUBLIC_URL` | `http://localhost:4000`, `http://localhost:5000` | backend |
| `AUTO_PULL_ON_START` | `true` | backend |
| `STALE_GRACE_SECONDS` | `120` | backend |

Example: `PULL_DELAY_SECONDS=900 npm run start:bse`.

## API
* **Mock BSE** `GET /getTrades?callbackUrl=<url>` replies `202 {jobId, estimatedCompletionAt}` immediately, then POSTs `{jobId, count, trades[]}` to the callback after the delay. Without `callbackUrl` it behaves like the legacy synchronous API and holds the connection for the full delay (this is the call a 30s network limit would kill).
* **Backend** `GET /api/trades`, `GET /api/status`, `POST /api/pull`, `POST /webhooks/bse`, `GET /api/events` (SSE).

Trade shape: `{ tradeId, client, symbol, quantity, price, timestamp }`.

## Production build
`npm run build` then `npm run start:api` serves the dashboard from http://localhost:5000.
