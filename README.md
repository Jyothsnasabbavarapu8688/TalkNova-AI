# TalkNova AI

TalkNova AI is a full-stack **Speech Intelligence and Communication Coaching Platform** that helps individuals analyze, practice, and improve spoken communication through deterministic speech metrics, direct audio signal analysis, structured practice modes, AI coaching feedback, and long-term progress tracking.

---

## Key Features

- **Unified Speech Analysis Engine:** Measures fluency (WPM, fillers, pauses, repetitions), clarity (sentence structure, run-ons, readability), vocabulary (unique ratio, basic vs. advanced terms, repeated words), acoustic delivery (pitch variation, RMS energy, volume consistency, pauses, rhythm via NumPy/SoundFile with Librosa fallback for compressed codecs), and rule-based grammar patterns.
- **Honest Pronunciation & Intelligibility Indicator:** Provides an ASR-based intelligibility proxy derived from transcription clarity, segment timing, and audio quality while clearly noting it is not phoneme-level forced alignment.
- **Configurable 5-Pillar Scoring:** Weighted, deterministic scores out of 100 (`fluency`, `clarity`, `vocabulary`, `delivery`, `grammar`) with explainable calculation breakdowns and graceful handling for short recordings.
- **Structured AI Communication Coach:** Integrates with Google Gemini (`gemini-2.0-flash` by default) for validated JSON feedback including strengths, weaknesses, sentence corrections, vocabulary upgrades, natural rewrites, and practice drills. When Gemini is unavailable or unconfigured, a transcript-grounded deterministic fallback runs and is explicitly labeled.
- **Four Practice Modes:** Free Speech Analysis, Interview Practice (HR, Technical, General with separate content-structure scoring), Presentation Practice (curated or custom topics with target duration tracking), and Daily Speaking Practice (daily or random weakness-targeted prompts with completion streaks).
- **Analytics & Learning Progress:** Real database-backed Recharts dashboards, recurring weakness detection, recent-vs-previous comparisons, targeted exercise recommendations, and custom/recommended practice goals.
- **History & Comparison:** Search, mode filtering, date range filtering, sorting, pagination, inline audio playback (when retained), side-by-side comparison, safe deletion (including stored audio files), and branded ReportLab PDF reports.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite 5, Recharts, Lucide React, custom CSS design system (deep navy / teal / violet)
- **Backend:** Python 3.11, FastAPI, Pydantic v2, SQLAlchemy 2 (async)
- **Database:** SQLite (`aiosqlite`) for local development; PostgreSQL (`asyncpg`) for production
- **Speech & Audio:** OpenAI Whisper (via Hugging Face `transformers`), SoundFile, NumPy, Librosa (codec fallback)
- **AI Coaching:** Google Gemini REST API (`httpx` + Pydantic validation) with deterministic fallback
- **Reporting:** ReportLab PDF generation
- **Deployment:** Docker, Docker Compose, Nginx, PostgreSQL 16

---

## Application Architecture

```text
TalkNova AI/
├── backend/
│   └── app/
│       ├── api/routes.py              # REST API v1 endpoints
│       ├── config/                    # Env settings, scoring weights, structured logging
│       ├── database/                  # Async engine, additive migrations, CRUD helpers
│       ├── models/evaluation.py       # SQLAlchemy ORM models (evaluations, settings, goals, daily log)
│       ├── schemas/evaluation.py      # Pydantic request/response schemas
│       ├── services/
│       │   ├── audio_analysis.py      # Waveform acoustics (RMS, pauses, F0 pitch, rhythm, envelope)
│       │   ├── speech.py              # Whisper ASR transcription & segment timing
│       │   ├── scorer.py              # Deterministic 5-pillar scorer & weakness tagger
│       │   ├── llm.py                 # Gemini structured coach + grounded fallback
│       │   ├── practice.py            # Interview/presentation/daily libraries & content scoring
│       │   ├── analytics.py           # Real DB aggregations, trends, activity history
│       │   ├── learning.py            # Recurring weaknesses, drills, goals, streaks
│       │   └── pdf.py                 # Branded XML-safe ReportLab PDF compiler
│       └── main.py                    # FastAPI app, CORS, security headers, lifespan
├── frontend/
│   ├── src/
│   │   ├── components/                # Dashboard, Evaluation, Practice, Results, Analytics, History, Learning, Settings, UI
│   │   ├── lib/api.ts                 # Centralized typed API client
│   │   ├── types/api.ts               # Shared TypeScript interfaces
│   │   ├── App.tsx                    # Responsive shell & navigation
│   │   └── index.css                  # Design tokens & responsive layout system
│   ├── Dockerfile
│   ├── nginx.conf
│   └── vite.config.ts
├── tests/test_backend.py              # Automated backend unit & integration tests
├── Dockerfile                         # Backend container image
├── docker-compose.yml                 # PostgreSQL + backend + frontend stack
├── requirements.txt
└── .env.example
```

Existing SQLite databases are upgraded non-destructively at startup via additive `ALTER TABLE` migrations.

---

## Installation and Setup

### Prerequisites
- Python **3.11**
- Node.js **18+** (tested with Node 24)
- `ffmpeg` (recommended for decoding `.webm`, `.m4a`, and `.mp3` audio uploads)

### 1. Backend Setup
```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
source .venv/bin/activate

pip install -r requirements.txt
```

### 2. Frontend Setup
```bash
cd frontend
npm install
cd ..
```

### 3. Environment Setup
Copy `.env.example` to `.env` and customize values as needed:
```bash
cp .env.example .env
```

---

## Running Locally

Start the backend API server (port `8000`):
```bash
python -m uvicorn backend.app.main:app --reload --port 8000
```

Start the frontend development server (port `5173`, proxies `/api` to `http://localhost:8000`):
```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser.

### Running Tests & Production Build
```bash
# Backend automated tests (mocks Whisper & Gemini external calls)
python -m unittest tests/test_backend.py -v

# Frontend TypeScript check & production build
cd frontend
npm run build
```

---

## Environment Variables

See [`.env.example`](.env.example) for the complete template.

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_ENV` | `development` | `development`, `test`, or `production` |
| `DEBUG` | `false` | Enables API docs in production when `true` |
| `SECRET_KEY` | *(required in prod)* | Secret key for application security |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Comma-separated allowed browser origins |
| `DATABASE_URL` | `sqlite:///./data/talknova.db` | SQLite locally or `postgresql+asyncpg://...` in prod |
| `AUDIO_UPLOAD_DIR` | `static/uploads` | Directory for uploaded/retained audio files |
| `MAX_CONTENT_LENGTH` | `20971520` | Max upload size in bytes (20 MB) |
| `WHISPER_MODEL_NAME` | `tiny` | Hugging Face Whisper model (`tiny`, `base`, `small`, etc.) |
| `PRELOAD_WHISPER` | `false` | Set `true` to load Whisper eagerly on startup |
| `GEMINI_API_KEY` | *(empty)* | Google Gemini API key (optional; uses labeled fallback if unset) |
| `GEMINI_MODEL` | `gemini-2.0-flash` | Gemini model identifier |
| `WEIGHT_FLUENCY` / `CLARITY` / `VOCABULARY` / `DELIVERY` / `GRAMMAR` | `0.22 / 0.22 / 0.16 / 0.22 / 0.18` | Configurable scoring weights (auto-normalized) |
| `LOG_LEVEL` / `LOG_FORMAT` | `INFO` / `text` | Use `json` for structured production logs |
| `VITE_API_BASE_URL` | *(empty)* | Frontend API origin if hosted separately from backend |

---

## Screenshots

Screenshots are not yet committed to this repository. After running the app locally, capture and add images for:
- Dashboard & KPI Overview
- Speech Evaluation Studio & Scorecard
- Analytics Trends & Practice Modes

---

## Deployment

### Docker Compose (Recommended Self-Hosted Setup)
Includes PostgreSQL 16 with persistent volumes for database, uploads, and Whisper model cache, plus Nginx serving the built frontend and proxying `/api/` to FastAPI:

```bash
docker compose up --build -d
```

- Frontend: `http://localhost:8080`
- Backend health check: `http://localhost:8000/api/v1/health`

### Cloud / PaaS Notes
- **Backend:** Deploy using the root `Dockerfile` or `Procfile` (`uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT`). Supply a managed PostgreSQL `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS`, and optional `GEMINI_API_KEY`.
- **Frontend:** Build `frontend/` (`npm run build`) and deploy `frontend/dist` to any static host (Vercel, Netlify, Cloudflare Pages) with `VITE_API_BASE_URL` pointing to your backend API origin.
- **Persistent Storage:** Local SQLite files and container temp directories do **not** persist across redeploys on ephemeral PaaS hosts — use PostgreSQL and either disable audio retention (`retainAudio: false` in Settings) or mount persistent object/disk storage.
- **Note:** This repository has not been deployed to a live cloud URL automatically.

---

## License

MIT License.
