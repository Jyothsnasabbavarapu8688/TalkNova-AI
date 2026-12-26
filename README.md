# TalkNova AI

**Live Demo:** [https://talknova-ai.onrender.com](https://talknova-ai.onrender.com)

TalkNova AI is an AI-powered speech intelligence and communication coaching platform that helps users analyze their speaking skills, practice different communication scenarios, and track their improvement over time.

It combines speech recognition, audio analysis, deterministic scoring, and AI-generated coaching feedback to provide actionable insights into spoken communication.

## Key Features

- **Speech Analysis:** Analyzes speaking speed, pauses, filler words, repetitions, sentence structure, vocabulary, pitch, and voice delivery.
- **Five-Pillar Evaluation:** Evaluates communication across Fluency, Clarity, Vocabulary, Delivery, and Grammar, with individual scores and an overall score.
- **AI Communication Coach:** Uses Google Gemini (`gemini-3-flash-preview` by default) to generate personalized feedback, identify strengths and weaknesses, suggest sentence improvements, and recommend speaking exercises. A rule-based fallback is available when Gemini is unavailable.
- **Practice Modes:** Supports Free Speech, Interview Practice, Presentation Practice, and Daily Speaking Practice.
- **Progress Tracking:** Tracks performance trends, recurring weaknesses, practice activity, and learning progress.
- **Evaluation History:** Allows users to search, filter, review, and compare previous evaluations.
- **PDF Reports:** Generates downloadable PDF reports containing evaluation scores and coaching feedback.

## Screenshots

### Dashboard
![TalkNova AI Dashboard](docs/screenshots/dashboard.png)

### Speech Evaluation
![TalkNova AI Speech Evaluation](docs/screenshots/evaluation.png)

### Analytics and Learning Progress
![TalkNova AI Analytics](docs/screenshots/analytics.png)

## Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, Recharts |
| Backend | Python 3.11, FastAPI, Pydantic |
| Database | SQLite, SQLAlchemy (PostgreSQL supported in production) |
| Speech Recognition | Faster-Whisper (INT8), CTranslate2 |
| Audio Processing | NumPy, SoundFile, FFmpeg |
| AI Coaching | Google Gemini API (`gemini-3-flash-preview`) |
| PDF Generation | ReportLab |
| Deployment | Docker, Docker Compose, Nginx |

## Installation and Setup

### Prerequisites

- Python 3.11
- Node.js 18 or later
- npm
- FFmpeg support for audio processing

### 1. Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd TalkNova-AI
```

### 2. Backend Setup

Create and activate a virtual environment:

**Windows:**

```powershell
python -m venv .venv
.venv\Scripts\activate
```

**macOS / Linux:**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

Install the dependencies:

```bash
pip install -r requirements.txt
```

### 3. Frontend Setup

```bash
cd frontend
npm install
cd ..
```

### 4. Environment Configuration

Copy `.env.example` to `.env` and configure the required values.

```bash
copy .env.example .env
```

For macOS / Linux:

```bash
cp .env.example .env
```

Add your Google Gemini API key to enable AI-powered coaching.

```env
GEMINI_API_KEY=your_api_key_here
GEMINI_MODEL=gemini-3-flash-preview
```

Keep your API keys and environment files private. Never commit `.env` to GitHub.

## Running Locally

Start the backend server from the project root:

```bash
python -m uvicorn backend.app.main:app --reload --port 8000
```

Start the frontend in a separate terminal:

```bash
cd frontend
npm run dev
```

Open the application in your browser:

```text
http://localhost:5173
```

## Running with Docker

If Docker is configured, start the application using:

```bash
docker compose up --build -d
```

Refer to the project's Docker configuration for the available application services and ports.

## License

This project is licensed under the MIT License.
