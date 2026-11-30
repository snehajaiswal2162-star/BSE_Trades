# Architecture Note

![Architecture](architecture.svg)

## The problem
* A full BSE pull takes up to **15 minutes**.
* The network kills any HTTP connection held open longer than **30 seconds**.
* The dashboard must open **instantly**, keep working during a pull, and show new trades **without a refresh, polling loop or cron/scheduler**.

A normal "call the API and wait" cannot work: the connection would be cut after 30 seconds, long before BSE answers.

## The design: async job + webhook + server push

```mermaid
sequenceDiagram
    participant UI as Dashboard (React)
    participant API as Backend (Express)
    participant BSE as Mock BSE API
    UI->>API: GET /api/trades (stored trades, instant)
    UI->>API: GET /api/events (SSE, stays open)
    UI->>API: POST /api/pull (button / startup)
    API->>BSE: GET /getTrades?callbackUrl=/webhooks/bse
    BSE-->>API: 202 Accepted + jobId (under 1 second)
    API-->>UI: SSE pull-started (banner appears)
    Note over BSE: ...15 minutes of work, no connection open...
    BSE->>API: POST /webhooks/bse {trades} + secret header
    API->>API: verify, idempotent upsert, save to disk
    API-->>UI: SSE pull-completed {newTrades}
    UI->>UI: merge rows into open table, highlight them
```

1. **Short request to start the pull.** The backend calls `GET /getTrades?callbackUrl=...`. BSE answers `202 Accepted` straight away, so no long-lived connection exists (limit: 10s client timeout, far below 30s).
2. **BSE calls us back** (webhook) when the 15 minutes are over. It is a brand new short request, so the 30s rule is irrelevant. Nothing on our side waits, polls or runs on a timer.
3. **Store first.** The backend writes trades to a durable store. `GET /api/trades` reads from it, so the dashboard opens instantly with everything already pulled, even mid-pull.
4. **Push to the browser with Server-Sent Events.** When the webhook lands the backend broadcasts `pull-completed` with the new trades; React merges them into the open table. No refresh, no polling.

## Why this design
| Choice | Reason |
|---|---|
| Async job + webhook | Only way to survive a 15-minute task behind a 30-second connection limit without polling. |
| SSE instead of WebSocket | Updates only flow server to browser. SSE is plain HTTP, auto-reconnects, needs no extra library. |
| Persist before broadcast | Dashboard is correct on first paint and after reconnects or restarts. |
| Idempotent upsert on `tradeId` | BSE retries failed webhooks; duplicates are harmless, "new" counts stay accurate. |
| Shared-secret header (constant-time compare) | Only BSE can inject trades. |
| Resync on SSE reconnect | If a proxy cuts the stream, the browser reconnects (`retry: 3000`) and refetches stored trades, so nothing is missed. |
| Lazy stale-pull check | If a webhook never arrives, the pull is treated as expired after `expectedAt + grace`, evaluated when read, so no scheduler is needed. |

## What is *not* used
No cron, no scheduler, no `setInterval` polling of data, no client polling. The only timer is a 15s SSE keep-alive comment frame that carries no data. The pull itself is started by a button click (and once at server start), never on a schedule.

## Production notes
* Replace the JSON file store with Postgres or MongoDB.
* Put the webhook behind a public HTTPS URL and use HMAC signatures.
* With several backend instances, fan SSE out through Redis pub/sub.
