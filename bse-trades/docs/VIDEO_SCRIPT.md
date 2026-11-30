# Video Walkthrough Script (about 4 minutes)

**Before recording:** run `npm install`, then `npm run start:demo` (30s delay). Delete `backend/data/trades.json` first so the first pull is visible. Record with any screen recorder (OBS, Loom, Win+G) with your mic on.

1. **Intro (15s).** "This is my solution to the BSE trades assessment: a mock exchange API and a dashboard that updates live, with no polling."
2. **Problem (20s).** "A pull takes up to 15 minutes but the network kills connections after 30 seconds, so we can't just wait for the response."
3. **Architecture (45s).** Show `docs/architecture.svg`. "Backend starts the pull with a short request and BSE answers 202 immediately. When done, BSE calls our webhook. The backend saves trades and pushes them to the browser over Server-Sent Events."
4. **Code tour (60s).** `mock-bse/server.js` (202 + delayed webhook, `PULL_DELAY_SECONDS`), `backend/server.js` (`/api/pull`, `/webhooks/bse`, SSE hub), `frontend/src/App.jsx` (`EventSource`, merge on `pull-completed`).
5. **Live demo (75s).** Open the dashboard, show the "pull in progress" banner and that the page is already usable. Wait for completion and point out the rows appearing without refresh. Click **Pull from BSE** again and show 250 new highlighted rows. Open the browser Network tab to show the `events` stream and no repeated requests.
6. **Resilience (20s).** Restart the backend and refresh: trades load instantly from the store.
7. **Wrap-up (15s).** "Production next steps: Postgres, HMAC-signed webhooks, Redis pub/sub for multiple instances."
