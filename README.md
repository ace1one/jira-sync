# 📋 jiraConnect

A full-stack web app that connects to your **real Jira Cloud** site and shows your teammates' **project boards**, **task counts**, and **bug counts** at a glance — straight from the Jira REST API.

Built with **React (Vite)** + **Node.js (Express)**. The Express backend proxies Jira; your credentials are entered **once in the app** (first-run drawer), kept **in your browser's localStorage**, and never stored in the repo or on the server.

---

## ✨ Features

> **Team-first by design.** Everything is scoped to the teammates **you** add on the **Team** page — no company-wide noise. Stats are assignee-based (all projects), so the numbers on cards always match the personal reports. **You are always included** (your row is badged "you").

- **🏠 Dashboard** — one scrollable page with everything: your open work, **"what each teammate is doing"**, **overdue & due-soon** items, **recently finished** work, and the **recent activity** log. Best for a daily glance.
- **⏱️ Standup card (top of Dashboard)** — **"since your last visit"**: what changed per teammate since the timestamp you last marked as read (kept in your browser's localStorage) — **new**, **finished**, **in-progress (touched)** and **other activity**, with clickable issue links. One JQL call, cached 60 s.
- **🙋 My Work** — your OWN Jira report as its own page (sidebar → *My Work*): your stats, charts, every issue and CSV export — no need to add yourself to the team.
- **👥 Team** — **you + your team's** totals, charts, per-person report cards (grid or table view — click for the **wide personal report modal**), and CSV exports. The **📋 Ticket Report** panel below them is the **group-wise ticket list**: every ticket (task / bug / blocked / done…) per teammate under a collapsible group header with that person's counts — it follows the page's **date-range and member filters**, has an **Open/All** toggle, and exports to **Excel or PDF**. The **👥 member multi-select** narrows the whole page (cards, charts, totals, CSV) to the teammates you tick. The teammate setup panel lives here too: add teammates by searching your Jira directory (saved **in your browser's localStorage** — your team, your device; the server keeps no team).
- **🕒 Work Log** — a separate page for the team's Jira time entries, built to be read at a glance. **Calendar is the default view**: a month heat grid of hours per day with a big month total, plus an **"Hours by group (project)"** breakdown showing where the time went. Two filters — **members** (the shared 👥 multi-select, default: everyone) and **group** (one project or all, e.g. XP · XPI · BTE). Also: **List** (who logged what on which ticket, with comments, plus a group column) and **Summary** (totals per teammate + per group). Date-range filters for List/Summary (default: last 30 days; the calendar navigates month by month).
- **🔍 Browse** — board browser (column by column, with avatars) + a full **Tasks & Bugs** search with type/status/priority filters. Limited to your team's boards, "My team only" on by default. Read-only — click any issue to open it in Jira.
- **📊 Charts** — dependency-free SVG **donut** (bugs by status) and **bar charts** (open workload per teammate; bugs per teammate split by To Do / In Progress / Done). Also inside each personal report.
- **📅 Date filters + calendar picker** — *All time / 7d / 30d / 90d* presets **plus a 📅 calendar popup** (click a start day, then an end day) on Team, My Work, inside every personal report and on the Work Log — **one calendar design in every filter**. Ranges are applied server-side via JQL (`updated` inside the range), so they're exact and fast.
- **👥 Member filter (multi-select)** — a shared *"who am I looking at"* dropdown on **Dashboard, Team and Work Log**: tick/untick teammates to narrow every panel, card, chart, total and CSV export to just them. Default: **all members**; the trigger shows "All members" or "N of M", and the choice is **shared across those pages** for the session — pick people once, every relevant page follows.
- **Live connection status** — a banner shows who you're connected as, with a one-click refresh.
- **Auto status mapping** — Jira's custom workflows are bucketed into To Do / In Progress / Done using each status's *status category*, so it works regardless of how your Jira is configured. **`Declined` / `Rejected` / `Cancelled` / `Won't Fix` statuses get their own `Declined` bucket** — many Jira workflows place these in the "done" category, but they are *not* completed work, so they're never counted as **Done** (or as open work). They appear as a separate **Declined** count/column/chip. Other custom statuses (e.g. *Ready for Test*) are shown by name in bug breakdowns.

> **View-only by design.** You edit issues in Jira itself; this app is a clean reporting window. (Write-back can be added later if you want it.)

Dark, **minimal** UI — **Font Awesome icons everywhere** (no emoji), one solid indigo accent and neutral chips; color is only used where it carries meaning (status badges, charts, the calendar heat grid). Hover lifts and smooth transitions throughout.

## 🧭 Menu guide — what each page is for

The sidebar has **five pages in two small groups**. Start with Dashboard:

| Group | Page | Question it answers | What it's for |
| ----- | ---- | ------------------- | ------------- |
| **Start here** | 🏠 **Dashboard** | *"What's going on?"* | Your daily glance — **everything in one scroll**: your open work, what each teammate is doing, overdue & due-soon items, recently finished work, and recent activity. |
| | 🙋 **My Work** | *"What about MY tasks?"* | Your **full personal report** — your tasks & bugs, charts, and CSV export. |
| **Team & Jira** | 👥 **Team** | *"What is the team doing?"* | Team stats and charts, per-teammate report cards (grid or table view), **CSV exports**, and the **Ticket Report** — every ticket grouped by teammate, date/member filtered, with **Excel/PDF export**. The teammate setup panel lives here too. |
| | 🕒 **Work Log** | *"Where did the time go?"* | The team's **time entries on Jira tickets**. **Calendar** (default): hours per day for the month + an **hours-by-group (project)** breakdown. Filter by **selected members** (👥 multi-select) and by **group (project)**. Also **List** (every entry, with comments) and **Summary** (totals per teammate and per group). |
| | 🔍 **Browse** | *"Show me the real Jira data."* | Browse boards column by column, or search all tasks & bugs with filters (read-only). |

**The common confusion, answered:** *Dashboard* shows compact summaries of everything; *Team* is the page with the detailed numbers and exports. *My Work* is always about **you**; *Dashboard*'s "My work" panel is the same data in a short form.

## ⚡ Built for large Jira sites

On a real company instance (50 boards, **22,000+ issues**), naively loading everything would mean a ~15 MB payload and a frozen browser. This app avoids that:

- The **Open work** scope fetches only active issues (`statusCategory != done`) via JQL — on the sample instance that's ~2,400 issues instead of 22,700, and the dashboard payload is ~40 KB.
- Aggregation (per-teammate counts) happens **server-side**; the browser only receives compact summaries.
- Responses are **cached for 5 minutes** server-side, with a manual **↻ Refresh** button.
- The issues browser is **board-centric** (one board at a time), so it never tries to render tens of thousands of rows.

## 🔌 How the connection works

```
Browser ──(X-Jira-* headers)──►  Express backend  ──►  Jira REST API
(localStorage: site URL,         (proxies + caches        (f1softinternational
 email, API token)                responses)                .atlassian.net)
```

- On the **first visit** a settings drawer slides in from the right: enter your Jira site URL, email, and API token — they're saved to **localStorage** and sent to the backend as headers on every request.
- The backend authenticates to Jira with **Basic auth** (email + API token) and caches responses per account; it never writes your token to disk.
- Reopen the drawer any time via the **connection pill** at the top of the sidebar (or "Open Jira settings").
- The server has **no env fallback**: no headers → "not configured" → the drawer. A git-ignored `.env` exists only for the smoke test (it simulates a browser that already saved credentials — the app never reads it).
- Responses are cached for ~60s to respect Jira rate limits; use **↻ Refresh** to force a reload.

## 🔑 Setup

### 1. Create a Jira API token
1. Go to **https://id.atlassian.com/manage-profile/security/api-tokens**.
2. Click **Create API token**, label it (e.g. `jira-board-tracker`), and **copy it** (shown once).

### 2. Install & run
```bash
npm install
```

### 3. Connect in the app

**Development** (hot reload — Vite on `:5173`, API on `:4000`):
```bash
npm run dev
```
Open **http://localhost:5173**.

**Production** (single server on `:4000`):
```bash
npm run build
npm start
```
Open **http://localhost:4000**.

On first open, the **Connect Jira** drawer appears on the right: enter your site URL, Atlassian email, and the API token from step 1, then **Test & save**. That's it — the drawer is the only way to connect, locally and in production. (For `npm test` only, `cp .env.example .env` and fill it in — the smoke test reads it to simulate a connected browser.)

## 🚀 Deploy (free)

Both options below host the built React app *and* the Jira proxy API from this repo, and **neither needs environment variables**: Jira credentials are entered in the app on first visit and stay in each visitor's browser (as does the team list).

### Option A — Vercel (recommended)

The included [`vercel.json`](vercel.json) uses Vercel **Services** — one project, two services: `client` (the Vite build of the React app) and `server` (the Express API running as a function, entrypoint [`server/app.js`](server/app.js)). Top-level rewrites send `/api/*` to the server service and everything else to the client service.

1. Push this folder to a **GitHub repo** — keeping it **private** is still a good idea for a personal project, but note the repo contains **no team data and no credentials** (the team lives in each browser's localStorage).
2. On [vercel.com](https://vercel.com) → **Add New… → Project** → import the repo. Vercel detects both services from `vercel.json` (build commands live there, not in the dashboard form) — click **Deploy**. From a terminal instead: `npx vercel`.
3. Open your `https://….vercel.app` URL. Deep links (`/work-log`, `/team`, …) work — the client service falls back to `index.html`.

**Free-tier notes:** functions scale to zero when idle — the next request just pays a short cold start (no 30–60 s wake like Render's free tier). The server service gets up to **60 s** per request (`functions.maxDuration` in `vercel.json`); the heaviest endpoints (team work logs, summaries on a cold cache) fan out to Jira, so give big teams a moment on first load. Nothing is stored server-side: credentials *and* team lists live in each visitor's localStorage, so they survive every deploy.

### Option B — Render (single Node service)

One Node service hosts everything here: Express serves the **built React app** *and* the **Jira proxy API**, so a single free Render web service is all you need.

1. Push this folder to a **GitHub repo** — keeping it **private** is still a good idea for a personal project, but note the repo contains **no team data and no credentials** (the team lives in each browser's localStorage).
2. On [render.com](https://render.com) → **New → Web Service** → connect the repo. The included [`render.yaml`](render.yaml) blueprint pre-fills the rest (or set manually):
   - **Build command:** `npm install && npm run build`
   - **Start command:** `npm start`
3. **No environment variables needed** — Jira credentials are entered in the app on first visit and stay in each visitor's browser.
4. Deploy → open your `https://….onrender.com` URL. Deep links (`/work-log`, `/team`, …) work — Express has the SPA fallback.

**Free-tier notes:** the service sleeps after ~15 min idle and takes ~30–60 s to wake on the next visit; 512 MB RAM; the server disk is **ephemeral** — which is fine, because nothing is stored there: your Jira credentials *and* your team list live in **your browser's localStorage**, so they survive every deploy/restart. Each visitor connects their own Jira account in the drawer and manages their own team, so a public URL exposes neither your token nor your teammates.

#### Keep the free service awake (optional — Render only)

Render stops a free web service after **~15 min without an incoming request**, and the next visitor waits ~30–60 s for a cold wake. To keep it hot around the clock for free, have an **external** scheduler ping the built-in health endpoint:

```
https://<your-service>.onrender.com/api/health
```

Two things people get wrong:

- **The ping must come from outside the service.** A timer *inside* Express can't help: when Render stops the idle instance, your `setInterval` stops with the whole process — it can never wake itself up.
- **The interval must be < 15 min.** Pinging "once an hour" is too late — the service has already slept long before the next ping lands. Use **10 minutes**.

**Recommended: [cron-job.org](https://cron-job.org)** (free account, no card, no repo changes):

1. Sign up → **Create a cronjob**.
2. **URL:** `https://<your-service>.onrender.com/api/health` · **Method:** GET.
3. **Schedule:** every **10 minutes** (minutes field `*/10`).
4. Save. `/api/health` answers instantly and never calls Jira, so the pings are free.

Alternative: a [UptimeRobot](https://uptimerobot.com) free monitor (5-min interval, plus downtime email alerts).

> **Why not a GitHub Actions workflow?** Scheduled workflows on **private** repos burn the 2,000 free Actions-minutes/month — a `*/10` ping needs ~4,300 min and would die mid-month. On a **public** repo, Actions minutes are unlimited, so a tiny `curl` workflow on a schedule works fine there. (Not needed on Vercel — serverless functions don't sleep.)

## 🧪 Tests

A jsdom runtime smoke test mounts the real app against the live backend:
```bash
# with the server running (npm start):
npm test
```

## 📁 Project structure

```
jira-report/
├── package.json          # root scripts + npm workspaces
├── .env.example          # TEST-ONLY credential source for `npm test` (the app never reads .env)
├── server/
│   ├── index.js          # Express routes (/api/jira/* + /api/team)
│   ├── jira.js           # Jira REST client, normalizers, aggregation
│   ├── requestCreds.js   # per-request credentials (X-Jira-* headers → AsyncLocalStorage)
│   ├── requestTeam.js    # per-request team (X-Team-Members header → AsyncLocalStorage)
│   └── data/             # runtime dir (git-ignored; team.json = one-time legacy migration only)
├── client/
│   ├── src/
│   │   ├── App.jsx       # routes + Jira connection context
│   │   ├── jiraApi.js    # Jira endpoint client
│   │   ├── teamApi.js    # Team endpoint client
│   │   ├── credentials.js # localStorage credential store + X-Jira-* header injection
│   │   ├── teamStore.js  # localStorage team store + X-Team-Members header
│   │   ├── components/   # Layout, ConnectBanner, SettingsDrawer, AddMemberModal, UserReportModal, …
│   │   └── pages/        # Dashboard, MyReport, MyTeam (Team), Browse
│   └── vite.config.js    # dev proxy → :4000
└── test/smoke.mjs        # jsdom runtime smoke test
```

## 🔌 Backend API

> Every `/api/jira/*` and `/api/team/*` call may carry the visitor's credentials as
> `X-Jira-Base-Url` / `X-Jira-Email` / `X-Jira-Api-Token` headers (the client does
> this automatically from localStorage). Without headers the server reports
> `configured: false` (the app shows the connect drawer) — there is no env
> fallback. The smoke test reads `.env` only to simulate a connected browser.

### Jira (read-only)
| Method | Endpoint                    | Description                                  |
| ------ | --------------------------- | -------------------------------------------- |
| GET    | `/api/jira/status`          | Connection status + current user (no token)  |
| GET    | `/api/jira/config`          | Config presence (no secrets)                 |
| GET    | `/api/jira/me`              | Current Jira user                            |
| GET    | `/api/jira/boards`          | All accessible boards (fast, no issues)      |
| GET    | `/api/jira/boards/:id/issues?scope=` | Open (default) or all issues on a board |
| GET    | `/api/jira/summary?scope=`  | **Compact dashboard payload**: boards+counts, per-teammate, totals (`scope=open`\|`all`) |
| GET    | `/api/jira/stats`           | Per-teammate + overall counts                |
| GET    | `/api/jira/search?q=`       | Search issues by text                        |
| GET    | `/api/jira/my-report?scope=` | **My Work**: the logged-in user's own stats + issues (one call) |
| GET    | `/api/jira/team-insights`  | **Dashboard insights**: recently completed, overdue & due-soon issues for you + team |
| GET    | `/api/jira/team-worklogs`  | **Team work log**: time entries on team tickets (author, ticket, spent, comment, **project key/name**; `days`/`from`/`to`, `me=1`, `limit`) |
| GET    | `/api/jira/standup?since=` | **Standup**: changes since an ISO timestamp — `created`/`finished`/`active`/`other` buckets + per-teammate counts (needs the team header; defaults to 24 h) |
| GET    | `/api/jira/user/issues?accountId=&scope=` | All issues assigned to a user (per-user report) |
| GET    | `/api/jira/activity?days=&from=&to=` | Recently updated issues (activity log) |
| GET    | `/api/jira/users/search?q=` | Search Jira users (for adding team members)  |
| POST   | `/api/jira/refresh`         | Clear cache and reload                       |

> **Date ranges on `/api/team/stats`, `/api/jira/user/issues` and `/api/jira/activity`:**
> `days=N` = updated in the last N days, or a custom inclusive range `from=YYYY-MM-DD&to=YYYY-MM-DD`
> (custom wins over `days`; malformed dates return `400`).
>
> **`me=1` on `/api/team/stats` and `/api/team/boards`:** also include the logged-in
> Jira user (the account entered in the app's connection drawer) — Dashboard and Team
> use this so they always count you too.

### Team
| Method | Endpoint                | Description                                  |
| ------ | ----------------------- | -------------------------------------------- |
| GET    | `/api/team`             | **Legacy** one-time migration seed (old server-side team.json); empty on deployments |
| GET    | `/api/team/stats?scope=&days=&from=&to=&me=` | Per-member stats across all projects (tasks + bugs with status breakdown; `all`\|`open`, optional date range, `me=1` includes the logged-in user) |
| GET    | `/api/team/report?scope=&days=&from=&to=&me=` | **Grouped ticket report**: every ticket (tasks + bugs) assigned to each team member, grouped per member with stats — same scope/range semantics as `/api/team/stats` |
| GET    | `/api/team/boards?me=`  | Boards where team members have open work ("my assigned boards"; `me=1` includes you) |

> Team membership is managed **client-side** (localStorage via `teamStore.js`) —
> there are no add/remove endpoints anymore. Team-dependent endpoints
> (`/api/team/stats`, `/api/team/boards`, `/api/jira/team-*`) read the caller's
> team from the `X-Team-Members` header (base64 JSON) the client attaches.

## 🔒 Security notes

- The API token you enter lives **only in your browser's localStorage** and is sent to this app's own server (over HTTPS) as a header on each request; the server proxies Jira but **never stores the token on disk** and never logs it.
- Caveat of localStorage: anyone with access to your browser profile / an XSS on the page could read it — treat the token like a password. ("Remove saved credentials" in the drawer wipes it; revoking at Atlassian kills it everywhere.)
- The server reads no credentials from the environment. A git-ignored `.env` exists only for the smoke test — never commit it.
- **No team data on the server or in the repo** — each visitor's team lives in their own browser's localStorage and travels with the `X-Team-Members` header; the server keeps nothing on disk.
- You can revoke the token anytime at the Atlassian security page and create a new one.
- The token inherits **your** Jira permissions — the app can only see what you can see.

## 🩹 Troubleshooting

- **"Jira authentication failed"** → open the settings drawer and check the email matches the account that owns the token, and the token isn't revoked.
- **"Not configured" / "Jira not set up"** → click the connection pill in the sidebar (or "Open Jira settings") and save your credentials. On a fresh server with no `.env`, every visitor enters their own.
- **Empty boards/issues** → your account may not have access to any boards, or boards may have no issues. Try the Jira search endpoint or check permissions in Jira.
