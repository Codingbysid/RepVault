# RepVault

RepVault turns saved fitness Instagram Reels, YouTube Shorts, TikToks, and workout screenshots into a structured, equipment-aware exercise library and runnable workout tracker.

## Architecture

- **Frontend (`frontend/`)**: Next.js 16 (App Router), TypeScript, Tailwind CSS, Lucide Icons, PWA manifest + Service Worker Share Target.
- **Backend (`backend/`)**: FastAPI, `google-genai` (Gemini 2.5 Flash), `yt-dlp`, Supabase JWT authentication, per-user rate limiting, and host/upload validation.
- **Database & Auth (`supabase/migrations/`)**: PostgreSQL + Supabase Auth + Row Level Security (`user_equipment`, `workouts`, `exercises`, `exercise_logs`, `workout_sessions`).

## Local Setup

### 1. Database Migrations
Run the SQL files in order inside your Supabase SQL Editor:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_workout_sessions.sql`

### 2. Backend
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Fill in GEMINI_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_ORIGINS
uvicorn main:app --reload --port 8000
```

### 3. Frontend
```bash
cd frontend
npm install
cp .env.example .env.local
# Fill in NEXT_PUBLIC_API_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev
```

## Verification & Tests

```bash
# Backend unit tests
cd backend && venv/bin/python -m unittest discover -s tests -v

# Frontend tests, typecheck, lint, and production build
cd frontend && node --test lib/equipment.test.mjs && npx tsc --noEmit && npm run lint && npm run build
```

## Deployment
- **Backend**: `backend/Dockerfile` deploys cleanly to Google Cloud Run (`PORT=8080`). Set `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `ALLOWED_ORIGINS`.
- **Frontend**: Deploy `frontend/` on Vercel with `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Configure your Vercel URL in Supabase Auth URL Configuration.
