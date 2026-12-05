# Application Tracker: backend

FastAPI + MySQL. Every route lives under `/api` and matches the contract in [`../frontend/API.md`](../frontend/API.md).
Queries are written as plain SQL (SQLAlchemy `text()`), so each endpoint's SQL can be read directly in `app/routers/`.

## Run it

**Requirements:** [uv](https://docs.astral.sh/uv/) and the MySQL container from the repo root (`docker compose up -d`).

```bash
cd backend
uv sync                          # install dependencies into .venv
uv run python -m app.seed        # fill the database with sample data (first time only)
uv run fastapi dev app/main.py   # http://localhost:8000, interactive docs at /docs
```

Then point the frontend at it:

```bash
cd ../frontend
echo "VITE_API_MODE=http" > .env.local
npm run dev                      # http://localhost:5173
```

The defaults connect to `127.0.0.1:3307` as `tracker` / `trackerpassword`. To change that, copy `.env.example` to `.env`.

### Without installing Python

```bash
docker compose --profile api up -d   # from the repo root: MySQL + API on port 8000
docker exec coop-tracker-api python -m app.seed
```

## Sample data

`app/seed.py` generates the same kind of data as the frontend's mock mode, with dates relative to today:

- **User 1 (Jordan Rivera)**, the student the frontend signs in as. Two co-op searches: a finished one with an accepted offer, and an active one with 34 applications at every stage, upcoming interviews, open online assessments and a pending offer.
- **4 more students** with names from Faker, each with an active search.
- 18 fictional companies, 7 platforms, 26 skills, 111 postings.

```bash
uv run python -m app.seed --reset   # wipe all tables and reseed
```

## Tests

```bash
uv run pytest
```

The tests create a separate `tracker_test` database from `init/01-schema.sql` (as MySQL root), seed it, and run 22 end-to-end API tests. Your `tracker` data is never touched.

## Layout

```
app/
├── main.py              # FastAPI app, /api prefix, CORS, MySQL error → HTTP error mapping
├── db.py                # connection pool, one transaction per request, SQL helpers
├── schemas.py           # Pydantic request bodies (column names = MySQL columns)
├── seed.py              # sample data generator
└── routers/
    ├── users.py         # users, co-op searches, skills
    ├── postings.py      # companies, platforms, job postings
    ├── applications.py  # applications, interviews, events, offers
    └── analytics.py     # stats, upcoming deadlines, recent activity
tests/                   # pytest suite (TestClient against tracker_test)
```

## How it handles the current schema

- **IDs that aren't `AUTO_INCREMENT`** (`Applications`, `Company`, `Job Posting`, `Interviews`, `Application_Events`, `Platform`): `db.next_id()` takes `MAX(id) + 1` with `SELECT … FOR UPDATE` inside the request's transaction. If the schema gets `AUTO_INCREMENT`, remove those calls and use the INSERT's `lastrowid`.
- **Missing `ON DELETE CASCADE`** on `Interviews` and `Status History`: `DELETE /api/applications/{id}` removes the child rows first, in the same transaction.
- **Status history** is written by the API: one row when an application is created, and one for every status change.
- Each request runs in a single transaction, so a request that fails partway leaves no partial writes.
