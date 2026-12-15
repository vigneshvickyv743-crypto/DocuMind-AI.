# DocuMind AI

Intelligent document processing and knowledge extraction. Upload PDF, DOCX or TXT files and get summaries,
key facts, categories, natural-language search, document Q&A and comparisons, powered by Claude.

**Stack:** React 18 + TypeScript + Tailwind · FastAPI · PostgreSQL 16 · Claude API · JWT

## Features

| Area | What it does |
|---|---|
| Accounts | Registration, login (bcrypt + JWT), rate-limited auth endpoints, roles (user / admin) |
| Upload | PDF, DOCX, TXT; 20 MB limit; file-signature validation; background processing with live status |
| AI analysis | Summary, key takeaways, category (12 types), tags, and extracted people, organizations, dates, amounts, facts and action items |
| Ask | Conversational Q&A grounded in one document, with persisted history |
| Compare | Semantic comparison by Claude (differences ranked by impact) plus an exact line-level text diff |
| Search | Natural-language query is turned into terms by Claude, then ranked with PostgreSQL full-text search (GIN index) |
| Management | Filter, sort, paginate, retry failed documents, delete, download the original |
| Export | Summary and extracted data as Markdown, Word or JSON |
| Admin | Usage stats, create / edit / deactivate / delete users, role changes (admins cannot read users' documents) |

## Quick start with Docker

```bash
cp .env.example .env        # set SECRET_KEY and ANTHROPIC_API_KEY
docker compose up --build
```
Open http://localhost:8080 and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`, or register a new account.
API docs: http://localhost:8080/api/docs

## Local development

**1. Database**
```bash
docker run -d --name documind-db -p 5432:5432 -e POSTGRES_USER=documind \
  -e POSTGRES_PASSWORD=documind -e POSTGRES_DB=documind postgres:16-alpine
```

**2. Backend** (Python 3.11+)
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # fill in SECRET_KEY and ANTHROPIC_API_KEY
uvicorn app.main:app --reload --port 8000
```
Tables are created on startup and the admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` is seeded if missing.

**3. Frontend** (Node 18+)
```bash
cd frontend
npm install
npm run dev                     # http://localhost:5173, proxies /api to :8000
```

## Configuration (backend `.env`)

| Variable | Default | Notes |
|---|---|---|
| `SECRET_KEY` | required | 32+ characters; signs JWTs |
| `ANTHROPIC_API_KEY` | required | |
| `CLAUDE_MODEL` | `claude-sonnet-5-5` | Any Claude model that supports tool use |
| `DATABASE_URL` | local Postgres | `postgresql+psycopg://user:pass@host:5432/db` |
| `MAX_UPLOAD_MB` | 20 | |
| `AI_CONTEXT_CHARS` | 150000 | Text sent to Claude per call; longer documents keep their start and end |
| `ALLOW_REGISTRATION` | true | Set false for invite-only (admins add users) |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma separated |

## Security notes

- Passwords hashed with bcrypt; JWTs expire (default 8 h); inactive users are rejected on every request.
- Login and registration are rate limited per IP; unknown emails take the same time as wrong passwords.
- Uploads are streamed to disk under random names, size-limited, and checked by file signature, not just extension.
- Every document query is scoped to its owner. Document text is passed to Claude as data inside tags with instructions to ignore commands found in it.
- Search highlights are rendered without `innerHTML`; security headers are set by the API and nginx.

## Production checklist

- Serve behind HTTPS (terminate TLS at your load balancer or nginx).
- Replace `create_all` with Alembic migrations once your schema starts changing.
- Document processing runs in-process (FastAPI background tasks) and is retryable. For multiple API replicas or heavy load, move it to a queue (Celery, RQ, or ARQ) and store uploads in S3-compatible storage.
- The token is kept in `localStorage`. If your threat model requires it, switch to httpOnly cookies with CSRF protection.
- Scanned or image-only PDFs have no text layer and are rejected with a clear message; add OCR if you need them.

## Project layout

```
backend/app/   main.py · models.py · schemas.py · security.py · deps.py
               routers/ (auth, documents, admin) · services/ (ai, extract, export)
frontend/src/  pages/ · components/ · lib/ (api client, auth)
```
