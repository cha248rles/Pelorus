# API contract (frontend ↔ FastAPI)

The frontend calls these routes under `/api`. In development the Vite server
forwards `/api/*` to `http://localhost:8000`, so FastAPI routes should be
mounted under the `/api` prefix (for example `APIRouter(prefix="/api")`).

The backend in `../backend` implements every route below (its SQL is in
`backend/app/routers/`). Point the frontend at it with `VITE_API_MODE=http`
(see `.env.example`). Without that, the frontend runs in **mock mode**:
`src/api/mock/server.js` answers the same routes from in-browser tables that
mirror `init/01-schema.sql`. Keep the two in sync when a route changes.

## Conventions

- JSON in and out. Column names are the MySQL column names (`application_id`, `job_title`, ...).
- `DATE` → `"YYYY-MM-DD"`, `DATETIME` → `"YYYY-MM-DDTHH:MM:SS"`, `TIME` → `"HH:MM:SS"` (no time zone).
- `DECIMAL` values may be strings (`"25.00"`) or numbers; the frontend handles both.
- Errors: return a non-2xx status with FastAPI's usual `{"detail": "message"}`.
  The message is shown to the user. Use `404` for missing rows, `409` for duplicates, `422` for bad input.
- `PATCH` bodies contain only the fields being changed.
- **Sign-in:** every route except `GET /health` needs `Authorization: Bearer <Firebase ID token>`.
  The backend verifies the token and finds the `User` row with the token's (verified) email.
  - `401`: no token, or it's invalid or expired. The frontend signs the user out.
  - `403`: the email isn't verified, the account has no profile yet (`"No profile for this account yet"`),
    or a `/users/{user_id}` route names someone else.
  - Searches, applications, interviews, events and offers that belong to another user answer `404`,
    as if they didn't exist. Companies, platforms, postings and skills are shared by everyone.
- In mock mode the "token" is the demo account's email (see `src/lib/demoAuth.js`).

## The signed-in account

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/me` | | the signed-in user's `User` row; `404` if they haven't created a profile yet |
| POST | `/me` | `first_name, last_name, major?, graduation_year?, degree_level?, school?` | new `User` row with the account's email (`409` if one exists) |
| DELETE | `/me` | | deletes the user's profile, searches, applications (with interviews, events, offers, history) and skills; postings stay. `{"ok": true}` |

## Users and co-op searches

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/users/{user_id}` | | `User` row |
| PATCH | `/users/{user_id}` | any `User` columns except `user_id` and `email` (the email comes from the sign-in account; it is ignored) | updated `User` |
| GET | `/users/{user_id}/searches` | | `Coop Search` rows + `application_count`, newest `coop_number` first |
| POST | `/users/{user_id}/searches` | `coop_number, search_type, search_start_date, search_status, search_end_date?` | new row |
| PATCH | `/searches/{search_id}` | any `Coop Search` columns | updated row |

## Skills

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/skills` | | all `Skills`, sorted by name |
| POST | `/skills` | `skill_name, skill_category?` | new row, or the existing row if the name exists (case-insensitive) |
| GET | `/users/{user_id}/skills` | | `User Skills` JOIN `Skills`: `skill_id, skill_name, skill_category, proficiency_level, years_experience` |
| PUT | `/users/{user_id}/skills/{skill_id}` | `proficiency_level?, years_experience?` | upsert into `User Skills` |
| DELETE | `/users/{user_id}/skills/{skill_id}` | | `{ "ok": true }` |

## Companies, platforms, postings

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/companies` | | all `Company` rows, sorted by name |
| POST | `/companies` | `company_name, industry, company_website?` | new row |
| GET | `/platforms` | | all `Platform` rows |
| GET | `/postings` | query: `q?, work_arrangement?, company_id?` | see **Posting** below, newest `date_posted` first |
| GET | `/postings/{posting_id}` | | **Posting** |
| POST | `/postings` | every NOT NULL `Job Posting` column, plus optional `skills: [{skill_id, requirement_type, minimum_proficiency?}]` | **Posting** |

**Posting** = `Job Posting` JOIN `Company` JOIN `Platform`:
all `Job Posting` columns + `company_name, industry, company_website, platform_name`
+ `skills: [{skill_id, skill_name, skill_category, requirement_type, minimum_proficiency}]`.
`GET /postings` also returns `application_id`: the signed-in user's application to this posting (any of their searches), else `null`.
`q` matches `job_title`, `company_name` or `location` (case-insensitive substring).

## Applications

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/applications` | query: see filters | list of **ApplicationRow**, newest `application_date` first |
| POST | `/applications` | `search_id, posting_id, application_date, application_status?` (default `Applied`) | **ApplicationRow** (409 if this search already tracks the posting) |
| GET | `/applications/{id}` | | **ApplicationDetail** |
| PATCH | `/applications/{id}` | `application_status?, application_date?` | **ApplicationRow** |
| DELETE | `/applications/{id}` | | `{ "ok": true }` |

Filters for `GET /applications` (all optional, combined with AND):

| Param | Meaning |
|---|---|
| `search_id` | only this co-op search |
| `status` | comma-separated list, e.g. `Interviewing,Offer` |
| `q` | substring of `company_name` or `job_title` |
| `location` | substring of `location` |
| `platform_id` | exact |
| `work_arrangement` | exact |
| `min_hourly` | `salary_max` converted to hourly ≥ this (monthly ÷ 173, yearly ÷ 2080) |
| `date_from`, `date_to` | `application_date` between (inclusive) |

**ApplicationRow**: `application_id, search_id, posting_id, application_date, application_status, last_updated`
(latest `Status History.change_time`), plus from the posting: `job_title, location, salary_min, salary_max, salary_unit,
employment_type, work_arrangement, coop_type, posting_url, company_id, company_name, industry, platform_id, platform_name`.

**ApplicationDetail**: **ApplicationRow** + `job_description, qualification, date_posted, job_duration, company_website`, plus
`skills` (as in Posting), `status_history` (oldest first), `events` (by `event_date`), `interviews` (by date and time), `offers`.

**Status history is written by database triggers** (`init/03-routines.sql`). Creating an application adds a row with
`old_status = NULL`; every change to `application_status` adds `(old_status, new_status, NOW())`.

**Deleting:** `Interviews` and `Status History` have no `ON DELETE CASCADE`, so the backend calls the
`delete_application` procedure, which deletes those rows first.

## Interviews, events, offers

Same pattern for each. `POST` creates under an application, `PATCH`/`DELETE` address the row by its own id.

| Resource | Create | Update / delete | Required on create |
|---|---|---|---|
| Interviews | `POST /applications/{id}/interviews` | `/interviews/{interview_id}` | `interview_date, interview_time` |
| Application_Events | `POST /applications/{id}/events` | `/events/{event_id}` | `event_type` |
| Offers | `POST /applications/{id}/offers` | `/offers/{offer_id}` | `offer_date, decision_deadline, start_date, end_date` |

Bodies use the table's column names. Responses are the full row.

Creating an offer moves its application to `Offer` (logged in its status history). Offers are rejected with 422 if
the decision deadline is before the offer date or the end date is before the start date. Co-op searches are rejected
with 422 if they end before they start.

## Analytics (per co-op search)

### `GET /searches/{search_id}/stats`

```json
{
  "total": 34,
  "by_status": { "Applied": 13, "Online Assessment": 2, "Interviewing": 5, "Offer": 1, "Rejected": 13 },
  "reached":   { "Applied": 34, "Online Assessment": 10, "Interviewing": 9, "Offer": 1, "Rejected": 13 },
  "responded": 21,
  "interviewed": 9,
  "offers": 1,
  "response_rate": 0.62,
  "interview_rate": 0.26,
  "offer_rate": 0.03,
  "rejection_rate": 0.38,
  "interview_to_offer_rate": 0.11,
  "avg_days_to_response": 8.9,
  "weekly": [{ "week_start": "2026-09-14", "count": 3 }]
}
```

- `by_status`: current status counts.
- `reached`: applications that *ever* had each status (from `Status History`).
- `responded`: applications with at least one status change after the first row. `avg_days_to_response` is the mean days from `application_date` to that first change.
- `interviewed`: reached `Interviewing` or has an `Interviews` row.
- Rates are fractions of `total` (`interview_to_offer_rate` is `offers / interviewed`); use `null` when dividing by zero.
- `weekly`: every Monday-start week from the first application through today, including zero weeks.

### `GET /searches/{search_id}/upcoming?days=30`

Items sorted by date and time:

```json
{ "kind": "interview" | "event" | "offer", "id": 12, "date": "2026-12-08", "time": "13:45:00",
  "title": "Technical · Round 2", "notes": null, "overdue": false,
  "application_id": 45, "company_name": "...", "job_title": "...", "application_status": "Interviewing" }
```

- interviews with `interview_status = 'Scheduled'` dated today through today + `days`
- events with `event_status = 'Upcoming'` dated up to today + `days`, including past ones, which are flagged `overdue`
- offers with `offer_status = 'Pending'`: the `decision_deadline`, same window and overdue rule as events

### `GET /searches/{search_id}/activity?limit=8`

Latest `Status History` rows for the search, newest first, each with `company_name` and `job_title`.

## Vocabularies

These are VARCHAR columns. The frontend offers these values (see `src/lib/constants.js`):

- `application_status`: Applied, Online Assessment, Interviewing, Offer, Rejected
- `interview_status`: Scheduled, Completed, Cancelled, Rescheduled · `interview_result`: Pending, Passed, Failed
- `event_type`: Follow-up, Online Assessment, Recruiter Contact, Referral, Info Session, Note · `event_status`: Upcoming, Done, Missed
- `offer_status`: Pending, Accepted, Declined, Rescinded
- `work_arrangement`: On-site, Hybrid, Remote · `salary_unit`: hourly, monthly, yearly, or `unspecified` (with both salaries 0) for postings imported without pay; `job_duration` and `coop_type` may be `Not specified` for imported postings
- `proficiency_level` / `minimum_proficiency`: Beginner, Intermediate, Advanced, Expert · `requirement_type`: Required, Preferred
- `search_status`: Active, Completed, Paused
