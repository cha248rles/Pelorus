# Pelorus

A full-stack app for tracking co-op, internship, and job applications in one place.

Students in co-op programs apply through many different portals, such as Greenhouse, NUworks, Ashby, and Lever. Most end up tracking their applications by hand in Notion or Google Sheets, and those go out of date quickly. Pelorus brings everything into a single MySQL database. Users can follow each application from submission to offer, store interview details, and see metrics about their own search.

**Team:** Stasia Cheng, Huy Nguyen, Charles O'Connell, Matthew Kenville

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React + Vite (JavaScript) |
| Backend | Python + FastAPI |
| Database | MySQL 8.0 |
| Sign-in | Firebase Authentication |
| Infrastructure | Docker Compose, GitHub |
| Data | Job board APIs (such as Greenhouse), an ETL pipeline, and synthetic test data generated with Faker |

## Architecture

```mermaid
flowchart TD
    U[User] --> FE["Frontend<br/>React + Vite"]
    FE -- "sign in" --> FB["Firebase Authentication"]
    FE -- "HTTP / JSON + ID token" --> BE["Backend<br/>Python + FastAPI"]
    BE -. "verify token" .-> FB
    BE -- "SQL queries" --> DB[("MySQL database")]
    API["External job board APIs<br/>Greenhouse, Lever, Ashby"] -- "ETL: clean and standardize" --> BE
```

1. The backend pulls job postings from external APIs, standardizes the different data formats, and stores them in MySQL.
2. Users sign in with Firebase (email and password, or Google). The frontend sends Firebase's ID token with each request, and the backend verifies it and only returns that user's data.
3. User actions in the frontend (search, track, update) are sent to the backend as API requests.
4. The backend runs SQL queries and returns the results for the frontend to display.

When an API needs permission to use, the project falls back to manually entered records and synthetic data made with Python's Faker library.

## What users can do

- Track every application in one place
- Move applications through stages: Applied → Online Assessment → Interviewing → Offer or Rejected
- Filter applications by company, position, status, location, salary, and date applied
- Record interview dates, rounds, types, notes, and outcomes
- See their own response rates, interview conversion rates, and rejection rates
- Keep track of upcoming interviews, assessments, and follow-up dates
- Save job descriptions, pay, qualifications, and links to the original postings
- Keep a history of status changes and interactions with employers

## Project status

- [x] Relational schema design (13 tables)
- [x] Everything in Docker: MySQL, the FastAPI backend, the React app (nginx) and a Firebase Auth emulator
- [x] Sample data generated with Faker (`backend/app/seed.py`), loaded automatically from `init/02-seed.sql`
- [x] FastAPI backend, with an end-to-end test suite
- [x] ETL pipeline for job board APIs (`backend/etl/`: Greenhouse, Lever and Ashby)
- [x] React frontend and analytics views
- [x] Sign-in with Firebase Authentication (email/password and Google), with each user's data kept private, and account deletion
- [x] Tests: 71 backend tests (pytest) and 20 browser tests (Playwright), all runnable in Docker

## Database design

- **13 normalized tables** covering students, companies, job platforms, postings, skills, applications, interviews, and offers
- **Referential integrity** through foreign keys, with `ON DELETE CASCADE` where child records shouldn't outlive their parent (for example, an application's interviews and offers)
- **Many-to-many skill matching:** the `User Skills` and `Job Skills` junction tables store proficiency levels, so a student's skills can be compared against a posting's requirements
- **Application history:** `Status History` and `Application_Events` record each change in an application's status over time
- **Triggers:** status changes are logged to `Status History` automatically, recording an offer moves its application to `Offer`, and bad data (salary ranges, offer dates, search dates) is rejected before it's saved
- **Stored procedures:** `delete_application(id)` removes an application with all its records, and `search_stats(search_id)` returns the dashboard counts for a co-op search
- **Multiple co-op cycles:** each student can have several `Coop Search` records (one per co-op), each with its own applications
- **Reproducible setup:** Docker Compose builds and loads the schema automatically, so every team member gets an identical database

### Schema

```mermaid
erDiagram
    User ||--o{ CoopSearch : "runs"
    User ||--o{ UserSkills : "has"
    Skills ||--o{ UserSkills : ""
    Skills ||--o{ JobSkills : ""
    Company ||--o{ JobPosting : "posts"
    Platform ||--o{ JobPosting : "lists"
    JobPosting ||--o{ JobSkills : "requires"
    JobPosting ||--o{ Applications : "receives"
    CoopSearch ||--o{ Applications : "includes"
    Applications ||--o{ Interviews : "has"
    Applications ||--o{ Offers : "results in"
    Applications ||--o{ StatusHistory : "tracks"
    Applications ||--o{ ApplicationEvents : "logs"
```

| Table | Purpose |
|---|---|
| `User` | Student profile: name, email, major, graduation year, school |
| `Coop Search` | One co-op cycle per student: co-op number, type, dates, status |
| `Company` | Employers and their industries |
| `Platform` | Where a posting was found (for example NUworks or LinkedIn) |
| `Job Posting` | Role details: salary range, location, work arrangement, duration |
| `Skills` | Master list of skills, grouped by category |
| `User Skills` | A student's skills, with proficiency and years of experience |
| `Job Skills` | A posting's required and preferred skills, with minimum proficiency |
| `Applications` | Links a co-op search to a job posting, with its current status |
| `Status History` | Log of each application status change, with timestamps |
| `Application_Events` | Other events on an application (follow-ups, assessments, etc.) |
| `Interviews` | Interview rounds: type, date and time, result, notes |
| `Offers` | Offer details: start and end dates, decision deadline, status |

The full DDL is in [`init/01-schema.sql`](init/01-schema.sql).

### Triggers and stored procedures

These are in [`init/03-routines.sql`](init/03-routines.sql). It runs after the seed data, so the sample data's own history isn't logged twice.

| Name | Kind | What it does |
|---|---|---|
| `applications_log_first_status` | `AFTER INSERT` on `Applications` | Writes the first `Status History` row (old status `NULL`) |
| `applications_log_status_change` | `AFTER UPDATE` on `Applications` | Writes a `Status History` row whenever `application_status` changes, including edits made directly in MySQL |
| `offers_mark_application` | `AFTER INSERT` on `Offers` | Moves the application to `Offer`; that update fires the trigger above, so it's logged too |
| `job_posting_check_insert` / `_update` | `BEFORE` on `Job Posting` | Rejects `salary_min > salary_max` |
| `offers_check_insert` / `_update` | `BEFORE` on `Offers` | Rejects a decision deadline before the offer date, or an end date before the start date |
| `coop_search_check_insert` / `_update` | `BEFORE` on `Coop Search` | Rejects a search that ends before it starts |
| `delete_application(id)` | Procedure | Deletes an application's interviews, status history, events and offers, then the application |
| `search_stats(search_id)` | Procedure | One row of dashboard counts: total, by current status, stages reached, responses, average days to a response, interviews |

The validation triggers raise `SQLSTATE '45000'`, which the API returns as a 422 with the trigger's message. Try them from MySQL:

```sql
CALL search_stats(1);
UPDATE Applications SET application_status = 'Interviewing' WHERE application_id = 1;
SELECT * FROM `Status History` WHERE application_id = 1;
```

## Running it

**Requirements:** [Docker Desktop](https://www.docker.com/products/docker-desktop/). Nothing else: no Python, Node or Firebase account.

```bash
git clone https://github.com/cha248rles/Pelorus.git
cd Pelorus
docker compose up -d --build
```

Open **http://localhost:8080** and create an account. The first build takes a few minutes.

| Container | What it is | On your machine |
|---|---|---|
| `db` | MySQL 8.0 with the schema and Faker sample data | `127.0.0.1:3307` |
| `firebase` | Firebase Auth emulator: local sign-in, no Firebase account | http://localhost:4000/auth (accounts) |
| `api` | FastAPI backend | http://localhost:8000/docs |
| `web` | The React app, served by nginx, which also forwards `/api` and sign-in to the containers above | http://localhost:8080 |

**Signing up:** the emulator doesn't send email. To verify a new account, open http://localhost:4000/auth and mark it verified, or copy the link from `docker compose logs firebase`. Then click **I've verified my email** in the app.

**To see the sample student's data**, sign up, then link your email to user 1:

```bash
docker compose run --rm api python -m app.link_account you@example.com
```

### Everyday commands

```bash
docker compose ps                                       # what's running
docker compose logs -f api                              # follow a container's logs
docker compose up -d --build                            # rebuild after pulling or changing code
docker compose run --rm api python -m etl               # import real internship postings
docker compose run --rm api python -m app.seed --reset  # fresh Faker data with today's dates
docker compose down                                     # stop everything, keep data
docker compose down -v                                  # stop and delete all data and accounts
```

Scripts in `init/` only run when the database is created, so after editing them, reset with `docker compose down -v && docker compose up -d`.

### Tests

```bash
docker compose --profile test run --rm backend-tests   # pytest: API, sign-in, privacy, ETL (71 tests)
docker compose --profile test run --rm e2e             # Playwright: the app in a real browser (20 tests)
```

The browser tests need the stack running (`docker compose up -d`). They sign up fresh accounts through the emulator and delete them at the end. See [`e2e/README.md`](e2e/README.md).

### Connecting to MySQL

| Setting | Value |
|---|---|
| Host | `127.0.0.1` |
| Port | `3307` |
| Database | `pelorus` |
| User | `pelorus` |
| Password | `peloruspassword` |

These are local development defaults. To change them (or any port above), copy `.env.example` to `.env` and edit it.

```bash
docker exec -it pelorus-db mysql -upelorus -ppeloruspassword pelorus
```

### Developing with hot reload

The containers run built code. While changing code, run only the database and emulator in Docker and the app on your machine (needs [uv](https://docs.astral.sh/uv/) and Node):

```bash
docker compose up -d db firebase
docker compose stop api web   # if the full stack is running (they use the same ports)

cd backend && cp .env.example .env && uv sync && uv run fastapi dev app/main.py   # http://localhost:8000
cd frontend && cp .env.example .env.local && npm install && npm run dev         # http://localhost:5173
```

Set `VITE_API_MODE=http` in `frontend/.env.local` to use the backend. Without it, the frontend runs on built-in sample data with simulated sign-in, which needs no backend at all.

### Using a real Firebase project

The emulator is for local development. To use real Firebase Authentication (needed to deploy), create a project as described in [Sign-in in the backend README](backend/README.md#sign-in-firebase), then put its settings in `.env` and rebuild:

```bash
FIREBASE_PROJECT_ID=your-project
FIREBASE_AUTH_EMULATOR_HOST=
VITE_FIREBASE_API_KEY=AIza...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_APP_ID=1:1234567890:web:abc123
VITE_FIREBASE_AUTH_EMULATOR_URL=
```

More detail: [`backend/README.md`](backend/README.md), [`frontend/README.md`](frontend/README.md), and the API contract in [`frontend/API.md`](frontend/API.md).

## Project structure

```
Pelorus/
├── docker-compose.yml   # db, firebase, api, web; backend-tests and e2e under the "test" profile
├── .env.example         # credentials, ports, and real-Firebase settings
├── firebase.json        # Firebase Auth emulator settings for running it outside Docker
├── init/
│   ├── 01-schema.sql    # Database schema (runs automatically)
│   ├── 02-seed.sql      # Faker sample data (runs automatically)
│   └── 03-routines.sql  # Triggers and stored procedures (runs automatically)
├── backend/             # FastAPI app, sign-in, ETL pipeline, seed script, pytest suite (Dockerfile)
├── frontend/            # React + Vite app, nginx config (Dockerfile)
│   ├── API.md           # Contract between the frontend and the FastAPI backend
│   └── src/
├── firebase/            # Firebase Auth emulator image
└── e2e/                 # Playwright browser tests
```
