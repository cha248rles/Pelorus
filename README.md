# Co-op Tracker Database

A relational MySQL database for tracking a student's co-op job search, from job postings and applications through interviews, offers, and status changes. It runs in Docker, so anyone can start the full schema with one command.

Built as a group project for CS 3200 (Database Design) at Northeastern University.

**Tech:** MySQL 8.0 · Docker Compose · SQL (DDL, constraints, indexing)

## Features

- **13 normalized tables** covering students, companies, job platforms, postings, skills, applications, interviews, and offers
- **Referential integrity** through foreign keys, with `ON DELETE CASCADE` where child records shouldn't outlive their parent (for example, an application's interviews and offers)
- **Many-to-many skill matching:** the `User Skills` and `Job Skills` junction tables store proficiency levels, so a student's skills can be compared against a posting's requirements
- **Application history:** `Status History` and `Application_Events` record each change in an application's status over time
- **Multiple co-op cycles:** each student can have several `Coop Search` records (one per co-op), each with its own applications
- **Reproducible setup:** Docker Compose builds and loads the schema automatically, so every team member gets an identical database

## Schema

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

## Getting started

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

## Project structure

```
coop-tracker-db/
├── docker-compose.yml   # MySQL 8.0 service, data volume, healthcheck
├── .env.example         # Configurable credentials and port
└── init/
    └── 01-schema.sql    # Database schema (runs automatically)
```
