# Pelorus: backend

FastAPI + MySQL. Every route lives under `/api` and matches the contract in [`../frontend/API.md`](../frontend/API.md).
Queries are written as plain SQL (SQLAlchemy `text()`), so each endpoint's SQL can be read directly in `app/routers/`.

## Run it

The simplest way is the whole stack in Docker: `docker compose up -d --build` from the repo root (see the root README). The API is then at http://localhost:8000/docs, and the CLIs below run with `docker compose run --rm api python -m …`.

To work on the backend with hot reload (needs [uv](https://docs.astral.sh/uv/)):

```bash
docker compose up -d db firebase      # repo root: MySQL + sign-in emulator
docker compose stop api               # if the full stack is running (same port)
cd backend
cp .env.example .env                  # points at the emulator; edit for a real Firebase project
uv sync                               # install dependencies into .venv
uv run python -m app.seed --reset     # optional: regenerate sample data with today's dates
uv run fastapi dev app/main.py        # http://localhost:8000, interactive docs at /docs
```

Every route except `/api/health` needs a signed-in user (see Sign-in below). The defaults connect to `127.0.0.1:3307` as `pelorus` / `peloruspassword`.

## Sign-in (Firebase)

[Firebase Authentication](https://firebase.google.com/docs/auth) handles accounts: email and password, Google sign-in, email verification and password resets. The backend never sees a password.

1. The frontend signs in with the Firebase SDK and sends the user's ID token with every request (`Authorization: Bearer …`).
2. `app/auth.py` verifies the token with `firebase-admin`. It only needs the project id, not a service account.
3. The token's email must be verified. The backend finds the `User` row with that email (`User.email` is unique), so the schema needs no Firebase column.
4. If there's no row yet, `GET /api/me` returns 404 and the frontend asks for a profile (`POST /api/me`).
5. Every query is limited to the signed-in user's own searches, applications, interviews, events, offers and skills. Someone else's records answer 404.
6. `DELETE /api/me` deletes the user's profile and everything that belongs to it; the frontend then deletes the Firebase account.

### Option A: local emulator (no Firebase account)

The [Firebase Auth emulator](https://firebase.google.com/docs/emulator-suite) is the `firebase` container, which `docker compose up` starts. The "Option A" lines in `backend/.env.example` and `frontend/.env.example` point at it. Without Docker, run it with Node instead: `npx firebase-tools emulators:start --only auth --project demo-pelorus` from the repo root (uses `firebase.json`).

- The emulator doesn't send email. Verification and password-reset links are in `docker compose logs firebase`, and http://localhost:4000/auth lets you view, edit and verify accounts.
- In Docker, accounts are kept in the `firebase-data` volume. `docker compose down -v` deletes them.
- Emulator tokens aren't signed, so the backend refuses `FIREBASE_AUTH_EMULATOR_HOST` unless the project id starts with `demo-`. Never set it in production.

### Option B: a real Firebase project

1. Create a project at https://console.firebase.google.com (Google Analytics isn't needed).
2. **Build → Authentication → Get started**, then on **Sign-in method** enable **Email/Password** and **Google**.
3. **Project settings → Your apps → Web (`</>`)**: register an app and copy `apiKey`, `authDomain`, `projectId` and `appId` into `frontend/.env.local` (the "Option B" lines in `.env.example`, without the emulator line).
4. In `backend/.env`, set `FIREBASE_PROJECT_ID` to the project id and remove `FIREBASE_AUTH_EMULATOR_HOST`.
5. When you deploy, add the site's domain under **Authentication → Settings → Authorized domains**. `localhost` is already there.

Each teammate can use the same Firebase project. The web config isn't secret, but `.env.local` stays out of git anyway.

### Signing in as the sample student

The Faker users have made-up emails. To see the sample student's data, link user 1 to the email you sign in with:

```bash
docker compose run --rm api python -m app.link_account you@gmail.com   # or --user N for another profile
uv run python -m app.link_account you@gmail.com                        # the same, outside Docker
```

`app.seed --reset` recreates user 1 with a Faker email, so run it again after reseeding. Any other email starts a new, empty profile.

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

## ETL pipeline (real job postings)

`etl/` pulls live postings from the public job board APIs that many companies use, keeps the US internships and co-ops, and loads them into `Job Posting`, `Company`, `Platform` and `Job Skills`.

```bash
uv run python -m etl                          # every board in etl/sources.toml
uv run python -m etl --source stripe ramp     # only some boards
uv run python -m etl --dry-run --show 3       # fetch and transform, print samples, write nothing
uv run python -m etl --all-roles              # keep full-time roles too
uv run python -m etl --include-international  # keep postings outside the US
uv run python -m etl --raw-dir raw/           # also save the raw API JSON
```

The three stages:

- **Extract** (`extract.py`): downloads each board's postings from the [Greenhouse](https://developers.greenhouse.io/job-board.html), [Lever](https://github.com/lever/postings-api) and [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) public APIs, with retries. None of them need an API key. Boards are listed in [`etl/sources.toml`](etl/sources.toml); to add a company, add a `[[source]]` entry with its board name (the last part of its jobs page URL, such as `boards.greenhouse.io/stripe`).
- **Transform** (`transform.py`): converts each API's format to one record per posting.
  - Keeps internships and co-ops in the US (or remote in the US).
  - Turns HTML descriptions into plain text and pulls out the qualifications section.
  - Reads the pay range from the API's compensation fields or from the description text, and works out its unit (hourly, monthly or yearly).
  - Finds the season (Summer 2027 → `Summer`), the duration (12 weeks, 6 months), and whether the job is remote, hybrid or on-site.
  - Matches skills against the `Skills` table. A skill is `Required` if it appears in the qualifications section, otherwise `Preferred`.
- **Load** (`load.py`): matches companies and platforms by name and creates any that are missing. It upserts postings by `posting_url`, so running the pipeline again only changes postings that changed. It never deletes postings, because applications may point at them.

When a posting doesn't list something, the pipeline stores placeholders instead of guessing:

| Missing value | Stored as |
|---|---|
| Pay | `0`, `0`, `unspecified` (the frontend shows "Not listed") |
| Duration or season | `Not specified` |

Each board loads in its own transaction, so one failure doesn't undo the others. The schema's `utf8mb3` tables can't store emoji, so the pipeline removes them from the text first.

`app.seed --reset` clears every posting, including the imported ones. Run the ETL again afterwards.

## Tests

```bash
uv run pytest                                              # on your machine
docker compose --profile test run --rm backend-tests      # or in Docker, from the repo root
```

The tests create a separate `pelorus_test` database from `init/01-schema.sql` (as MySQL root), seed it, load the triggers and procedures from `init/03-routines.sql`, and run the end-to-end API tests. `tests/test_auth.py` checks sign-in and that one user can't read or change another's data. The tests replace Firebase with a stand-in where the token is the email; the real verifier is checked against bad tokens. `tests/test_etl.py` checks the ETL rules on sample API responses and loads them twice to confirm the second run changes nothing. `tests/test_routines.py` checks each trigger and procedure. Your `pelorus` data is never touched.

## Layout

```
app/
├── main.py              # FastAPI app, /api prefix, CORS, MySQL error → HTTP error mapping
├── auth.py              # Firebase ID token check, current user, ownership checks
├── link_account.py      # python -m app.link_account EMAIL: sign in as an existing profile
├── db.py                # connection pool, one transaction per request, SQL helpers
├── schemas.py           # Pydantic request bodies (column names = MySQL columns)
├── seed.py              # sample data generator
└── routers/
    ├── me.py            # GET/POST /me: the signed-in user's profile
    ├── users.py         # users, co-op searches, skills
    ├── postings.py      # companies, platforms, job postings
    ├── applications.py  # applications, interviews, events, offers
    └── analytics.py     # stats, upcoming deadlines, recent activity
etl/
├── sources.toml         # job boards to import
├── extract.py           # Greenhouse / Lever / Ashby API clients
├── transform.py         # filtering, HTML → text, pay, season, skills
├── load.py              # upsert into MySQL
└── __main__.py          # python -m etl
tests/                   # pytest suite (TestClient against pelorus_test)
```

## How it handles the current schema

- **IDs that aren't `AUTO_INCREMENT`** (`Applications`, `Company`, `Job Posting`, `Interviews`, `Application_Events`, `Platform`): `db.next_id()` takes `MAX(id) + 1` with `SELECT … FOR UPDATE` inside the request's transaction. If the schema gets `AUTO_INCREMENT`, remove those calls and use the INSERT's `lastrowid`.
- **Missing `ON DELETE CASCADE`** on `Interviews` and `Status History`: `DELETE /api/applications/{id}` calls the `delete_application` procedure, which removes the child rows first, in the request's transaction.
- **Status history** is written by triggers in `init/03-routines.sql`: one row when an application is created, and one for every status change. The API doesn't insert into `Status History` itself.
- **Offers:** adding one moves the application to `Offer` (the `offers_mark_application` trigger).
- **Dashboard counts** come from the `search_stats` procedure; the API works out the rates and the weekly chart.
- **Validation triggers** reject bad salary ranges and dates with MySQL error 1644; `app/main.py` returns those as a 422 with the trigger's message.
- Each request runs in a single transaction, so a request that fails partway leaves no partial writes.
