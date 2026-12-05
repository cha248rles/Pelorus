# Application Tracker: backend

FastAPI + MySQL. Every route lives under `/api` and matches the contract in [`../frontend/API.md`](../frontend/API.md).
Queries are written as plain SQL (SQLAlchemy `text()`), so each endpoint's SQL can be read directly in `app/routers/`.

## Run it

**Requirements:** [uv](https://docs.astral.sh/uv/) and the MySQL container from the repo root (`docker compose up -d`).

```bash
cd backend
uv sync                          # install dependencies into .venv
uv run python -m app.seed --reset   # optional: regenerate sample data with today's dates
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
```

## Sample data (Faker)

`app/seed.py` generates data for all 13 tables with [Faker](https://faker.readthedocs.io/). Faker supplies people, company names, cities, websites, dates, times and job descriptions. A custom Faker provider (`CoopProvider`) adds the co-op vocabulary Faker doesn't have: roles with their skills and pay bands, skills, job boards, majors, and interview notes.

With the defaults you get 30 students, 40 companies, 320 job postings, about 560 applications, and the status history, interviews, events and offers that go with them. Many students apply to the same postings. Dates are relative to today, so the dashboard always has recent activity and upcoming interviews.

User 1 is the student the frontend signs in as. Their data always includes a finished co-op search and an active one with applications at every stage, upcoming interviews, an open online assessment and a pending offer.

```bash
uv run python -m app.seed --reset                      # wipe all tables and regenerate
uv run python -m app.seed --reset --students 100       # bigger data set
uv run python -m app.seed --reset --seed 7             # different (but repeatable) data
uv run python -m app.seed --sql ../init/02-seed.sql    # write INSERTs to a file instead
```

The same `--seed` always produces the same data.

[`init/02-seed.sql`](../init/02-seed.sql) is a snapshot of the default data. MySQL loads it automatically when the database volume is first created, so `docker compose up` gives every teammate a populated database. Its dates are fixed at the day it was generated. To refresh them, run `--reset`, or regenerate the file with `--sql`.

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
