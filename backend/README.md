# OFFERTRUST NEXUS — FastAPI Backend

Separately deployable Python 3.11+ FastAPI backend integrated with Supabase PostgreSQL, Supabase Auth, Private Supabase Storage (`offer-documents`), PyMuPDF, EasyOCR, NetworkX, and Ed25519 cryptography.

## Required Environment Variables

Configure these server-side environment variables (never expose service-role keys in frontend `VITE_*` vars):

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_JWT_SECRET`
- `DATABASE_URL` (optional direct Postgres connection string)
- `ALLOWED_ORIGINS` (comma-separated frontend origins, e.g. `https://your-app.run.app,http://localhost:3000`)
- `SIGNED_URL_TTL_SECONDS` (default `120`)

## Database Setup

Apply the migrations in `/supabase/migrations/` in order:
1. `001_initial_schema.sql` (17 relational tables + immutable `audit_logs` trigger)
2. `002_rls_policies.sql` (Row Level Security across all 17 tables)
3. `003_storage_bucket.sql` (Private `offer-documents` bucket)

## Local Run & Tests

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
pytest -v
```
