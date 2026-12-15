# Personal Assistant

A self-hosted, privacy-first personal productivity hub built with **FastAPI + SQLite** and a **React (Vite)** frontend. Designed to run 24/7 on a free-tier cloud VM (1 GB RAM) with a Vercel-hosted frontend, using **Ollama** locally and **Google Gemini Flash** as a cloud fallback.

---

## Architecture

- **Frontend (`frontend/`)**: React + Vite SPA with client-side in-memory TTL caching, debounced search, and responsive mobile/desktop layout. Deployed on Vercel (`frontend/vercel.json` for SPA routing).
- **Backend (`backend/`)**: Single unified FastAPI process (`backend/main.py`) backed by **SQLite** via SQLModel (`backend/data/app.db`).
- **Authentication**: HMAC-SHA256 JWT tokens with PBKDF2 password hashing (`backend/core/auth.py`). All `/api/*` routes (except `/api/health` and `/api/auth/login`) require a valid bearer token.
- **AI Engine (`backend/core/llm.py`)**: Automatically uses local **Ollama** if reachable, falling back to **Google Gemini Flash** (`GEMINI_API_KEY`) in production.

---

## Modules

| Module | Route | Description |
|---|---|---|
| **Dashboard** | `/` | Daily overview: greeting, habits progress, priority/overdue tasks, upcoming events, monthly finance summary, and quick mood check-in |
| **Chat** | `/chat` | Conversational assistant with intent routing across tasks, calendar, notes, and finance |
| **Tasks** | `/todos` | Drag-and-drop Kanban board (High, Medium, Low, Done) with due dates, overdue badges, and tag filtering |
| **Habits** | `/habits` | Monthly habit matrix supporting checkboxes and numeric tracking with daily & monthly completion rates |
| **Journal** | `/journal` | Daily reflection log with 1–5 mood tracking, tags, and 30-day mood stats |
| **Finance** | `/finance` | CSV/PDF bank statement parser, rule-based + AI categorization, interactive charts, multi-account support, and spending insights |
| **Notes** | `/notes` | Quick key-value reference cards with instant search and inline double-click editing |
| **Calendar** | `/calendar` | Month view synced with Google Calendar OAuth (with automatic local SQLite fallback) |
| **Vault** | `/vault` | Password and credential manager with search, sorting, and one-click copy |
| **Settings** | `/settings` | Live backend health, active AI engine status (`ollama` / `gemini` / `offline`), and sign-out |

---

## Local Development

### 1. Prerequisites
- **Python 3.11+**
- **Node.js 18+**
- **Ollama** *(optional for local AI; otherwise set `GEMINI_API_KEY`)*

### 2. Configure Environment
Copy `.env.example` to `.env` in the project root and fill in your values:

```env
JWT_SECRET="change_this_to_a_long_random_secret"
AUTH_USERNAME="admin"
AUTH_PASSWORD="change_this_password"

# Optional: Gemini Flash fallback when Ollama is not running
GEMINI_API_KEY=""

# Optional: Google Calendar OAuth
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
GOOGLE_REDIRECT_URI="http://localhost:8000/api/calendar/auth/callback"
```

### 3. Install & Run
```bash
# Backend dependencies
python -m venv .venv
source .venv/bin/activate   # On Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt

# Frontend dependencies
cd frontend && npm install && cd ..

# Start both backend (:8000) and frontend (:5173)
python dev.py
```

---

## Production Deployment

- **Backend**: Runs on an Ubuntu `e2-micro` VM (1 GB RAM + 1 GB swap) via `systemd` (`uvicorn backend.main:app --host 127.0.0.1 --port 8000`) behind **Caddy** for automatic HTTPS.
- **Frontend**: Deployed on **Vercel** with Root Directory set to `frontend` and `VITE_API_BASE_URL` pointing to the HTTPS backend URL.

---

## Security Notes
- `.env`, `token.json`, `backend/data/*`, and local `*.gguf` model files are excluded via `.gitignore`.
- Never commit credentials, OAuth tokens, or API keys to version control.
