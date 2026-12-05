# Application Tracker

A full-stack app for tracking co-op, internship, and job applications in one place.

Students in co-op programs apply through many different portals, such as Greenhouse, NUworks, Ashby, and Lever. Most end up tracking their applications by hand in Notion or Google Sheets, and those go out of date quickly. Application Tracker brings everything into a single MySQL database. Users can follow each application from submission to offer, store interview details, and see metrics about their own search.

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
- [x] Dockerized MySQL database
- [x] Sample data generated with Faker (`backend/app/seed.py`), loaded automatically from `init/02-seed.sql`
- [x] FastAPI backend, with an end-to-end test suite
- [x] ETL pipeline for job board APIs (`backend/etl/`: Greenhouse, Lever and Ashby)
- [x] React frontend and analytics views
- [x] Sign-in with Firebase Authentication (email/password and Google), with each user's data kept private

## Database design

- **13 normalized tables** covering students, companies, job platforms, postings, skills, applications, interviews, and offers
- **Referential integrity** through foreign keys, with `ON DELETE CASCADE` where child records shouldn't outlive their parent (for example, an application's interviews and offers)
- **Many-to-many skill matching:** the `User Skills` and `Job Skills` junction tables store proficiency levels, so a student's skills can be compared against a posting's requirements
- **Application history:** `Status History` and `Application_Events` record each change in an application's status over time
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

## Running the database

**Requirements:** [Docker Desktop](https://www.docker.com/products/docker-desktop/)

```bash
git clone https://github.com/cha248rles/coop-tracker-db.git
cd coop-tracker-db
docker compose up -d
```

On the first start, MySQL runs every `.sql` file in `init/` in alphabetical order to build the database.

### Connecting

| Setting | Value |
|---|---|
| Host | `127.0.0.1` |
| Port | `3307` |
| Database | `tracker` |
| User | `tracker` |
| Password | `trackerpassword` |

These are local development defaults. To change them, copy `.env.example` to `.env` and edit it.

Open a MySQL shell inside the container:

```bash
docker exec -it coop-tracker-db mysql -utracker -ptrackerpassword tracker
```

### Stopping and resetting

```bash
docker compose down       # stop the database and keep the data
docker compose down -v    # stop the database and delete all data; init/ runs again on the next start
```

Scripts in `init/` only run when the database is created, so after editing them, reset with `docker compose down -v && docker compose up -d`.

## Running the app

With the database running (see above):

```bash
# Backend: http://localhost:8000 (API docs at /docs)
cd backend
uv sync
uv run python -m app.seed --reset   # optional: fresh Faker data with today's dates
uv run python -m etl                # optional: import real internship postings from job boards
uv run fastapi dev app/main.py

# Frontend: http://localhost:5173 (in a second terminal)
cd frontend
npm install
cp .env.example .env.local          # set VITE_API_MODE=http
npm run dev
```

**Sign-in** uses Firebase Authentication. For local development, run the Firebase Auth emulator (no Firebase account needed) from the repo root:

```bash
npx firebase-tools emulators:start --only auth --project demo-application-tracker
```

Copy the emulator settings from `backend/.env.example` to `backend/.env` and from `frontend/.env.example` to `frontend/.env.local`. To use a real Firebase project instead, or to sign in as the sample student, see [Sign-in in the backend README](backend/README.md#sign-in-firebase).

Without `VITE_API_MODE=http`, the frontend runs on its own built-in sample data with simulated sign-in, so it can be developed without the backend. If you don't want to install Python, `docker compose --profile api up -d` runs the backend in a container.

More detail: [`backend/README.md`](backend/README.md), [`frontend/README.md`](frontend/README.md), and the API contract in [`frontend/API.md`](frontend/API.md).

## Project structure

```
coop-tracker-db/
├── docker-compose.yml   # MySQL 8.0 service, data volume, healthcheck
├── firebase.json        # Firebase Auth emulator settings (local sign-in)
├── .env.example         # Configurable credentials and port
├── init/
│   ├── 01-schema.sql    # Database schema (runs automatically)
│   └── 02-seed.sql      # Faker sample data (runs automatically)
├── backend/             # FastAPI app, ETL pipeline, seed script, tests
└── frontend/            # React + Vite app
    ├── API.md           # Contract between the frontend and the FastAPI backend
    └── src/
```
