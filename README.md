# BSE Trades Dashboard

A real-time trade monitoring dashboard built as a Software Engineer technical assessment. The project simulates an exchange API, processes trades asynchronously, stores incoming records, prevents duplicates, and updates the dashboard live without page refreshes or polling.

## Live Demo

| Service | Link |
|---|---|
| Dashboard | https://bse-frontend-iuzh.onrender.com |
| Backend API | https://bse-api-fjbj.onrender.com |
| Mock BSE API | https://bse-mock.onrender.com |

## Problem Statement

A full trade-data pull from the exchange can take up to 15 minutes, while the network may terminate HTTP connections held open longer than 30 seconds.

Waiting for a full response is therefore unreliable. The system needs to initiate a pull without blocking the user, and the dashboard must remain usable while the pull is in progress.

## Solution

The application uses an asynchronous pull architecture:

- The backend initiates a pull request to the Mock BSE API.
- The Mock BSE responds immediately with `202 Accepted` and a job ID.
- The mock service processes the request in the background.
- When processing finishes, trade data is delivered to the backend through a webhook.
- The backend stores only new trades and prevents duplicate records.
- The frontend receives completed-pull updates through Server-Sent Events (SSE).

This approach avoids keeping a long-running HTTP connection open.

## Features

- Pull trade data on demand.
- Asynchronous trade processing.
- Webhook-based data delivery.
- Real-time dashboard updates using SSE.
- Existing trades load when the dashboard opens.
- Duplicate trade prevention using trade IDs.
- Search by Trade ID, Client ID, or Symbol.
- Paginated trade table.
- Total stored trade count.
- Total turnover calculation.
- Automatic updates without refreshing the browser.
- Independent frontend, backend, and mock API services.

## Tech Stack

**Frontend**
- React
- Vite
- JavaScript
- CSS

**Backend**
- Node.js
- Express.js
- REST APIs
- Server-Sent Events (SSE)
- Webhooks

**Mock Exchange**
- Node.js
- Express
- Simulated trade data

**Deployment**
- GitHub
- Render

## Architecture

The system consists of three services:

1. **Frontend:** Displays stored trades, statistics, search, pagination, and pull status.
2. **Backend:** Handles API requests, initiates pulls, receives webhook data, stores trades, filters duplicates, and broadcasts events.
3. **Mock BSE:** Simulates the exchange, generates seeded trades, and delivers completed pulls to the backend.

### Data Flow

1. User clicks **Pull from BSE**.
2. Frontend sends a request to the backend.
3. Backend requests a trade pull from Mock BSE.
4. Mock BSE responds with `202 Accepted`.
5. The dashboard remains usable during processing.
6. Mock BSE sends completed trade data to the backend webhook.
7. Backend validates and stores new trade records.
8. Duplicate trade IDs are ignored.
9. Backend broadcasts a `pull-completed` event through SSE.
10. The dashboard updates automatically.

## Project Structure

```text
BSE_Trades/
└── bse-trades/
    ├── frontend/
    │   └── src/
    │       └── App.jsx
    ├── backend/
    │   ├── server.js
    │   └── data/
    ├── mock-bse/
    │   └── server.js
    └── docs/
```

## Trade Data

Each trade contains:

| Field | Description |
|---|---|
| `tradeId` | Unique trade identifier |
| `client` | Client identifier |
| `symbol` | Stock symbol |
| `quantity` | Number of shares traded |
| `price` | Price per share |
| `timestamp` | Trade timestamp |

Example:

```json
{
  "tradeId": "BSE-000001",
  "client": "CLT-1001",
  "symbol": "RELIANCE",
  "quantity": 250,
  "price": 2874.19,
  "timestamp": "2026-01-15T09:15:00.000Z"
}
```

Trade value is calculated as:

`Trade Value = Quantity × Price`

Total turnover is calculated by summing the value of all stored trades.

## API Endpoints

### Backend

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/trades` | Fetch stored trades |
| GET | `/api/status` | Retrieve pull and system status |
| POST | `/api/pull` | Start an exchange data pull |
| GET | `/api/events` | Receive live events through SSE |
| POST | `/webhooks/bse` | Receive completed trade data |

### Mock BSE

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/getTrades` | Initiate a trade pull |
| GET | `/jobs/:id` | Check processing job status |
| GET | `/health` | Health check |

## Local Installation

### Prerequisites

- Node.js
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/snehajaiswal2162-star/BSE_Trades.git
cd BSE_Trades/bse-trades
```

### 2. Start Mock BSE

```bash
cd mock-bse
npm install
npm start
```

### 3. Start Backend

Open a second terminal:

```bash
cd backend
npm install
npm start
```

Configure the backend `.env`:

```env
BSE_URL=http://localhost:4000
PUBLIC_URL=http://localhost:5000
WEBHOOK_SECRET=dev-secret
```

### 4. Start Frontend

Open a third terminal:

```bash
cd frontend
npm install
```

Create a `.env` file in the frontend directory:

```env
VITE_API_BASE_URL=http://localhost:5000
```

Start the frontend:

```bash
npm run dev
```

Open the local URL displayed by Vite.

## Environment Configuration

### Mock BSE

| Variable | Description |
|---|---|
| `PORT` | Service port |
| `PULL_DELAY_SECONDS` | Simulated processing time |
| `TOTAL_TRADES` | Maximum seeded trade pool |
| `INITIAL_TRADES` | Number of trades visible initially |
| `GROWTH_PER_PULL` | New trades added to the visible snapshot per pull |
| `WEBHOOK_SECRET` | Secret used for webhook authentication |

The pull delay is configurable. The assessment scenario uses a 15-minute delay (`900` seconds), while the deployed demo uses a shorter delay to make testing convenient.

### Backend

| Variable | Description |
|---|---|
| `BSE_URL` | Mock BSE service URL |
| `PUBLIC_URL` | Public backend URL used for callbacks |
| `WEBHOOK_SECRET` | Shared webhook authentication secret |

### Frontend

| Variable | Description |
|---|---|
| `VITE_API_BASE_URL` | Backend API URL |

## Duplicate Prevention

The backend uses trade IDs to identify unique records.

When trade data is received:

- New trade IDs are inserted.
- Already-stored trade IDs are ignored.
- Pull results count only newly added trades.

This allows the exchange to return overlapping trade snapshots without creating duplicate records.

## Real-Time Updates

The dashboard uses Server-Sent Events (SSE) to maintain a connection to the backend.

When a pull completes:

1. Backend stores the newly received trades.
2. Backend broadcasts a completion event.
3. Frontend receives the event.
4. The dashboard updates its data without a manual refresh.

No polling loop or cron-based job is used for dashboard updates.

## Deployment

The project is deployed as three separate services on Render:

| Service | Deployment |
|---|---|
| Frontend | Render Static Site |
| Backend | Render Web Service |
| Mock BSE | Render Web Service |

The services communicate through their deployed URLs and environment variables.

## Storage Note

Trade records are stored by the backend. Local storage is available during local development. The deployed backend uses Render's filesystem, which may be ephemeral; stored data should not be assumed to survive service restarts or redeployments unless persistent storage is configured.

## Limitations

- The exchange API is simulated and does not connect to the real BSE.
- Trade records are generated mock data.
- Production-grade persistent database storage is not configured.
- The mock trade pool is finite in its current implementation.

## Future Improvements

- Add PostgreSQL for durable trade storage.
- Add authenticated and HMAC-signed webhooks.
- Introduce Redis pub/sub for multi-instance event distribution.
- Add advanced trade filters and analytics.
- Improve monitoring, logging, and retry handling.

## Author

Developed as a Software Engineer technical assessment project.
