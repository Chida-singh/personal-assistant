# Personal Assistant — Master TODO

> **Vision:** A fully self-hosted, all-in-one personal productivity hub —
> accessible from any device, always on, 100% under your control.

---

## 🏗️ Target Architecture (Locked In)

```
Your Phone / Laptop / Any device
          │
          │  HTTPS (free SSL via Let's Encrypt)
          ▼
 ┌─────────────────────────────────────┐
 │   Google Cloud e2-micro VM          │
 │   (free forever — us-west1)         │
 │                                     │
 │   Nginx  →  FastAPI  →  SQLite      │
 │                                     │
 │   All data lives here:              │
 │   • Habits & streaks                │
 │   • Todos & due dates               │
 │   • Calendar events                 │
 │   • Journal / mood logs             │
 │   • Notes                           │
 │   • Finance transactions            │
 │   • Vault (encrypted at rest)       │
 └─────────────────────────────────────┘
          │
          │  Gemini API (free tier) — AI fallback
          ▼
   Google Gemini Flash
   (used when Ollama not available)
```

**Key decisions:**
- ✅ Google Cloud e2-micro VM — free, 24/7, public IP, no Tailscale needed
- ✅ HTTPS via Caddy or Let's Encrypt — encrypted in transit
- ✅ JWT login — only you can access the app
- ✅ Vault encrypted with master password (Fernet) — safe even if VM is compromised
- ✅ Ollama on local PC only — for dev/testing, never required for production
- ✅ Gemini API (free tier) — AI in production on the VM
- ✅ Vercel — hosts the React frontend (free, global CDN)
- ❌ No Tailscale needed
- ❌ No VPS cost

---

## 🔴 PHASE 1 — Infrastructure (Do This First)

### 1.1 — Provision the Google Cloud VM
- [x] Create a Google Cloud account (requires credit card — won't be charged)
- [x] Create an e2-micro VM instance:
  - Region: `us-west1` (Oregon) — required for free tier
  - Machine type: `e2-micro`
  - Boot disk: 30 GB Standard persistent disk (HDD, not SSD)
  - OS: Ubuntu 22.04 LTS
- [x] Set up SSH key access (disable password login)
- [x] Configure firewall rules: allow ports 80, 443 (HTTP/HTTPS) only
- [x] Reserve a static external IP address (free while attached to running VM)
- [x] Point a domain or subdomain to the VM IP (optional — use free `.duckdns.org` if no domain)

### 1.2 — Set Up the VM Environment
- [x] SSH into VM and install: `python3`, `pip`, `git`, `nginx` or `caddy` (plus 1 GB swap)
- [x] Clone the repo onto the VM
- [x] Create Python virtual environment, `pip install -r backend/requirements.txt`
- [x] Set up **Caddy** (easiest HTTPS) — auto-renews Let's Encrypt SSL for free
  ```
  caddy reverse-proxy --from yourdomain.com --to localhost:8000
  ```
- [x] Create a `systemd` service for FastAPI — auto-starts on VM reboot:
  ```ini
  [Service]
  ExecStart=/path/to/.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000
  Restart=always
  ```
- [x] Set environment variables in `/etc/environment` or a `.env` file (not in repo):
  - `GEMINI_API_KEY`
  - `JWT_SECRET`
  - `AUTH_USERNAME` / `AUTH_PASSWORD`

### 1.3 — Migrate Data Storage: JSON → SQLite
> JSON files are fine for dev. SQLite is safer for production (concurrent writes, no corruption risk).

- [x] Add `sqlalchemy` / `sqlmodel` to `requirements.txt`
- [x] Create `backend/core/database.py` — SQLite engine pointing to `data/app.db`
- [x] Migrate each module to use SQLite tables instead of JSON files:
  - [x] `todos.json` → `todos` table
  - [x] `girlfriend.json` → `notes` table
  - [x] `habits.json` → `habits` & `habit_logs` tables
  - [x] `finance_ledger.json` → `transactions` table
  - [x] `vault.json` → `vault` table
  - [x] `events` (calendar) → `events` table
- [x] Write `migrate_json_to_sqlite.py` — one-time script to import existing JSON into SQLite
- [x] Keep JSON export working (for backups)

### 1.4 — Authentication (Only You Can Access It)
- [x] Add `python-jose` and `passlib` to `requirements.txt`
- [x] Create `backend/core/auth.py` — JWT token generation + verification
- [x] Add `POST /api/auth/login` endpoint (username + password → JWT token)
- [x] Store your credentials in `.env` (never hardcoded)
- [x] Add auth middleware — protect all `/api/*` routes except `/api/health` and `/api/auth/login`
- [x] Create `frontend/src/pages/LoginPage.jsx` — simple login form
- [x] Store JWT in `localStorage`, attach as `Authorization: Bearer <token>` header on all API calls
- [x] Add logout button in `SettingsPage.jsx`
- [x] Token expiry: 30 days (refresh on activity)

### 1.5 — Smart AI Fallback (Ollama → Gemini)
> Ollama won't run on the VM (not enough RAM). Gemini Flash free tier is the AI on production.

- [x] On startup, check if Ollama is reachable (`GET http://localhost:11434/api/tags`)
- [x] If Ollama available → use Ollama (local dev mode)
- [x] If Ollama unavailable → switch to **Gemini Flash API** automatically
- [x] Wrap both in a single `call_llm(prompt)` function in `backend/core/llm.py`
- [x] Update `/api/health` to return `{ llm_source: "ollama" | "gemini" | "offline" }`
- [x] Update `SettingsPage.jsx` to show which AI is active
- [x] Add `GEMINI_API_KEY` to `.env.example` with setup instructions

### 1.6 — Deploy Frontend to Vercel
- [x] Run `npm run build` in `/frontend` → generates `frontend/dist/`
- [x] Update `frontend/src/api.js` to use `VITE_API_BASE_URL` env variable
- [x] Create a Vercel account, connect GitHub repo
- [x] Set build output to `frontend/dist`, root to `frontend/`
- [x] Add environment variable in Vercel: `VITE_API_BASE_URL=https://yourdomain.com`
- [x] Every `git push` → Vercel auto-redeploys the frontend


---

## 🟡 PHASE 2 — New Modules

### 2.1 — Habit Tracker *(new feature)*
**Backend:**
- [x] Create `backend/routers/habits.py`
- [x] Habit model: `{ id, name, type, order, created_at }`
- [x] Log model: `{ habit_id, date, value, created_at }`
- [x] API endpoints:
  - `GET /api/habits` — list all habits
  - `POST /api/habits` — create habit
  - `POST /api/habits/logs` — mark done/undone for a date
  - `GET /api/habits/today` — today's habits + completion %
  - `GET /api/habits/logs` — monthly habit logs matrix
  - `DELETE /api/habits/{id}`

**Frontend:**
- [x] Create `frontend/src/pages/HabitsPage.jsx`
- [x] Today's habits with monthly completion grid and daily score %
- [x] Add to `App.jsx` routes and `Sidebar.jsx`

---

### 2.2 — Dashboard / Home Screen *(new feature)*
> Replace the AI chat as the default home screen. Chat moves to `/chat`.

- [x] Create `frontend/src/pages/DashboardPage.jsx`
- [x] Make Dashboard the default route `/`, move Chat to `/chat`
- [x] Dashboard widgets:
  - [x] 🕐 Date + greeting ("Good morning / evening, Chida")
  - [x] ✅ Habits due today (quick-check inline)
  - [x] 📋 Priority Todos due today + overdue alert
  - [x] 📅 Next 3 upcoming calendar events
  - [x] 💰 This month's spend, income, and net flow glance
  - [x] 📔 Daily reflection prompt + mood selector

---

### 2.3 — Journal / Daily Log *(new feature)*
**Backend:**
- [x] Create `backend/routers/journal.py`
- [x] Entry model: `{ id, date, mood: 1-5, content: str, tags: str, created_at, updated_at }`
- [x] API endpoints:
  - `GET /api/journal` — list entries (paginated)
  - `POST /api/journal` — create/update entry for a date
  - `GET /api/journal/{date}` — entry for a date
  - `GET /api/journal/stats` — mood trend & average mood last 30 days
  - `DELETE /api/journal/{id}`

**Frontend:**
- [x] Create `frontend/src/pages/JournalPage.jsx`
- [x] Today's entry textarea + auto-loaded per selected date
- [x] Mood picker (1–5 scale: Rough, Low, Neutral, Good, Great)
- [x] Past entries list with mood color accent & tags
- [x] 30-day mood summary statistics
- [x] Add to `App.jsx` routes and `Sidebar.jsx`

---

### 2.4 — Enhanced Todos (Upgrade Existing)
- [x] Add `due_date`, `tags` to todo model
- [x] `GET /api/todos/due-today` and `GET /api/todos/overdue` endpoints
- [x] Tag filtering pills in `TodoPage.jsx`
- [x] `TodoPage.jsx` — show due date badges + red highlight for overdue
- [x] Add date picker + tag input to create form

---

### 2.5 — Calendar Polish (Upgrade Existing)
- [x] Local calendar fallback (SQLite `Event` table) for when Google OAuth isn't configured
- [x] Click on day → event detail / create modal with time selectors
- [x] Mobile calendar view: compact square tiles, event dots, and selected-day agenda card below the grid
- [x] Fix Google OAuth for headless server (pre-generate refresh token, store in `.env` as `GOOGLE_REFRESH_TOKEN` with `token.json` fallback)
- [x] Add week view to `CalendarPage.jsx` (`GET /api/calendar/range` + Month/Week toggle)
- [x] Add recurring events (daily, weekly, monthly — Google Calendar `RRULE` + local SQLite expansion)

---

### 2.6 — Notes Upgrade (Upgrade Existing)
- [x] Full-text instant search filter in `NotesPage.jsx`
- [x] Microsoft Sticky Notes UX: draggable, resizable, color picker, copy, and double-click multi-line editing
- [x] Pin important notes to top
- [x] Markdown rendering in note body


---

---

### 2.7 — Client-Side Caching & Request Optimization *(new)*
- [x] In-memory API cache with configurable TTL (30s default) for `GET` requests in `frontend/src/api.js`
- [x] Automatic cache invalidation on mutations (`POST`, `PUT`, `PATCH`, `DELETE`)
- [x] Debounced search & filter inputs in `FinancePage.jsx` (send requests only after typing finishes)
- [x] Local client-side filtering for Notes and Tag pills (zero network calls)

---

## 🟢 PHASE 3 — Security & Polish

### 3.1 — Vault Encryption (High Priority)
> Vault currently stores passwords in plaintext. Fix this before going to production.

- [x] Add `cryptography` to `requirements.txt`
- [x] On vault read/write: encrypt/decrypt with Fernet using a key derived from master password (PBKDF2)
- [x] Master password key derived in memory only, never stored (canary check token `"VAULT_OK"` + random salt in `VaultConfig`)
- [x] `VaultPage.jsx` — add "Set Master Password" / "Unlock Vault" screen + Lock button
- [x] Add password strength indicator when adding entries
- [x] **Deploy Vault encryption to VM:**
  - [x] Commit & push Vault encryption changes to GitHub (auto-deploys Vercel)
  - [x] Pull & restart on VM: `gcloud compute ssh chidru11@free-tier-vm --zone=us-west1-b --command "cd /home/chidru11/personal-assistant && git pull origin main && .venv/bin/pip install -q -r backend/requirements.txt && sudo systemctl restart assistant"`
  - [x] Open Vault on live site and set master password once (imported encrypted entries from local `vault.json` over HTTPS)
- [x] Add TOTP/2FA code field support (RFC 6238, Fernet-encrypted at rest, live 30s countdown + copy)

### 3.2 — Progressive Web App (PWA)
> Install on phone home screen — feels like a native app.

- [x] Create `manifest.json` with app name, icon, theme colour (`display: standalone`, `#161616` dark grey)
- [x] Service Worker (`public/sw.js` v2) — cache static assets for offline shell, network-first for live sync
- [x] Add mobile & iOS PWA meta tags in `index.html` (`theme-color: #161616`)
- [x] Add "Install App" prompt button in `Sidebar.jsx` (fixed `Link` import)

### 3.3 — Finance Improvements
- [x] Fix: use rule-based keyword matching as primary categorisation, AI only for ambiguous
- [x] Add budget goals per category (e.g. Food: ₹5,000/month)
  - [x] `POST /api/finance/budgets`
  - [x] Budget vs actual bar chart on Finance dashboard
- [x] Export transactions to CSV from the UI
- [x] Recurring expense detection

### 3.4 — Backup & Export
- [x] `GET /api/backup/export` → returns a zip of all data as JSON
- [x] "Download Backup" button in `SettingsPage.jsx`
- [x] `POST /api/backup/import` → restore/merge from a backup zip
- [x] **Sync Workflow (Local → Online):**
  1. Run `models/run-qwen35-35b.bat` (or `run-gemma4-26b.bat`) + `python dev.py` locally to parse/categorize bank statements on RTX 5060 Ti.
  2. Go to local **Settings → Download Backup (.zip)**.
  3. Open Vercel **Settings → Import Backup** (with **Merge** selected) to sync new data to the GCP VM without overwriting mobile edits.
- [ ] Auto-backup: daily SQLite dump to a configured folder

### 3.5 — AI Chat Upgrade
- [ ] Cross-module queries: "What tasks do I have this week?" → query todos + calendar
- [ ] "How much did I spend this month?" → query finance module
- [ ] "What habits did I miss?" → query habits module
- [ ] Lightweight personal RAG (SQLite FTS5 + optional Gemini embeddings in SQLite — no heavy ChromaDB/PyTorch on 1 GB VM) for semantic search across Journal entries & Notes
- [ ] Voice input (Web Speech API) in `ChatPage.jsx`
- [ ] Chat history persistence in SQLite

### 3.6 — UI, Mobile & Bug Fixes *(Completed)*
- [x] **Mobile Bottom Navigation Bar** (`App.jsx`, `BottomNav.jsx`, `index.css`):
  - Replace hamburger drawer with a fixed bottom nav bar (`Home`, `Chat`, `Tasks`, `Calendar`, `More`)
  - `More` opens a clean bottom-sheet popup with `Habits`, `Journal`, `Finance`, `Notes`, `Vault`, `Settings`
  - Add bottom safe-area padding on `.page` and `.chat-input-bar` so content isn't hidden behind the bottom bar
- [x] **Multi-Screen Scaling (Phone / 24" / 38" Ultrawide)** (`index.css`):
  - Add ultrawide (`>= 1800px`) container/grid tuning so cards, forms, and text don't stretch across 38" screens awkwardly
  - Keep Kanban/Finance tables full-width while capping readable prose/cards cleanly
- [x] **Calendar Grid & Mobile Event Fit** (`CalendarPage.jsx`, `index.css`):
  - Expand `.calendar-grid` (`grid-auto-rows: minmax(76px, 1fr)`) to fill available height on mobile and desktop without clipping multiple events per day
- [x] **Todos: Drag-and-Drop + Mark Complete + Mobile Scroll** (`TodoPage.jsx`, `index.css`):
  - Add a **checkbox / Mark Done** button directly on every task card (currently only desktop drag-and-drop can complete a task)
  - Add tap-to-move priority controls for mobile touchscreens (HTML5 `draggable` doesn't work on iOS/Android)
  - Add visual drop-zone highlight when dragging on desktop
  - Fix mobile `.kanban-board` scroll clearance (`flex: 0 0 auto` + safe bottom padding) so the **Done** column isn't clipped by the bottom nav bar
- [x] **Chat Fixes** (`backend/routers/chat.py`, `backend/core/llm.py`):
  - Strip `<think>...</think>` blocks and extract JSON reliably from Qwen/Gemma/Gemini responses
  - Connect `check_calendar` & `create_event` intents to Google Calendar (`_get_google_service()`) instead of querying local SQLite only
  - Make `complete_todo`, `delete_todo`, `recall`, and `track_habit` case-insensitive (`ilike` / `.lower()`) instead of exact-match
  - Implement missing `habit_summary` intent handler (advertised in system prompt but missing in `_route_intent`)
  - Fix `KeyError: '"intent"'` in `build_system_prompt()` (use `.replace("{now}", ...)` instead of `.format()`)
- [x] Hide `.kanban-move-select` priority dropdown on desktop (`>= 768px`) where drag-and-drop Kanban is available

### 3.7 — Planned UI Changes
- [x] Improve UI for setting up new tasks (`TodoPage.jsx`) — quick-add bar + expandable options (priority pills, Today/Tomorrow quick-chips, date, tags)
- [ ] Improve UI for setting up new events in calendar (`CalendarPage.jsx`)

---

## 📱 Current State of the App

| Module | Backend | Frontend | Status |
|---|---|---|---|
| Dashboard | ✅ | ✅ | Working — Home overview with widgets |
| Chat / AI | ✅ | ✅ | Working — llama.cpp + Ollama + Gemini Flash fallback |
| Journal | ✅ | ✅ | Working — Reflections, mood tracking & stats |
| Finance | ✅ | ✅ | Working — CSV/PDF parsing & analytics |
| Todos | ✅ | ✅ | Working — Kanban with due dates & tags |
| Habits | ✅ | ✅ | Working — Daily checklists & matrix |
| Notes | ✅ | ✅ | Working — Dark cards with instant search |
| Calendar | ✅ | ✅ | Working — SQLite fallback + Google OAuth |
| Vault | ✅ | ✅ | Working — Fernet encrypted (master password) |
| Caching | ✅ | ✅ | In-memory TTL cache + debounced inputs |
| PWA | ✅ | ✅ | Standalone mobile app + `#161616` splash |

---

*Last updated: 2026-12-23*
