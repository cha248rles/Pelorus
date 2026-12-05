"""Applications plus their interviews, events and offers."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Connection

from app.auth import current_user, own_application, own_child
from app.db import execute, fetch_all, fetch_one, get_db, next_id, update_columns
from app.routers.postings import skills_by_posting
from app.schemas import (
    ApplicationCreate, ApplicationUpdate, EventCreate, EventUpdate, InterviewCreate, InterviewUpdate,
    OfferCreate, OfferUpdate,
)

router = APIRouter(tags=["applications"])

# One row per application, joined with its posting, company and platform.
# last_updated = most recent status change (or the application date).
APPLICATION_ROW = """
    SELECT
        a.application_id, a.search_id, a.posting_id, a.application_date, a.application_status,
        COALESCE(
            (SELECT MAX(sh.change_time) FROM `Status History` sh WHERE sh.application_id = a.application_id),
            TIMESTAMP(a.application_date)
        ) AS last_updated,
        jp.job_title, jp.location, jp.salary_min, jp.salary_max, jp.salary_unit,
        jp.employment_type, jp.work_arrangement, jp.coop_type, jp.posting_url,
        c.company_id, c.company_name, c.industry,
        p.platform_id, p.platform_name
    FROM Applications a
    JOIN `Job Posting` jp ON jp.posting_id = a.posting_id
    JOIN Company c ON c.company_id = jp.company_id
    JOIN Platform p ON p.platform_id = jp.platform_id
"""

# Pay converted to an hourly figure so postings paid by month or year can be compared.
HOURLY_MAX = """
    CASE jp.salary_unit
        WHEN 'monthly' THEN jp.salary_max / 173
        WHEN 'yearly' THEN jp.salary_max / 2080
        ELSE jp.salary_max
    END
"""


def application_row(conn: Connection, application_id: int) -> dict:
    row = fetch_one(conn, APPLICATION_ROW + " WHERE a.application_id = :id", id=application_id)
    if not row:
        raise HTTPException(404, "Application not found")
    return row


def log_status(conn: Connection, application_id: int, old: str | None, new: str, at: str = "NOW()", **params) -> None:
    execute(conn, f"""
        INSERT INTO `Status History` (application_id, old_status, new_status, change_time)
        VALUES (:application_id, :old, :new, {at})
    """, application_id=application_id, old=old, new=new, **params)


@router.get("/applications")
def list_applications(
    search_id: int | None = None,
    status: str | None = Query(None, description="Comma-separated statuses, e.g. Interviewing,Offer"),
    q: str | None = None,
    location: str | None = None,
    platform_id: int | None = None,
    work_arrangement: str | None = None,
    min_hourly: float | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    conn: Connection = Depends(get_db),
    me: dict = Depends(current_user),
):
    # Only the signed-in user's applications.
    where = ["a.search_id IN (SELECT search_id FROM `Coop Search` WHERE user_id = :uid)"]
    params = {"uid": me["user_id"]}
    if search_id is not None:
        where.append("a.search_id = :search_id")
        params["search_id"] = search_id
    if status:
        statuses = [s for s in status.split(",") if s]
        names = [f"s{i}" for i in range(len(statuses))]
        where.append(f"a.application_status IN ({', '.join(':' + n for n in names)})")
        params.update(zip(names, statuses))
    if q:
        where.append("(c.company_name LIKE :q OR jp.job_title LIKE :q)")
        params["q"] = f"%{q}%"
    if location:
        where.append("jp.location LIKE :location")
        params["location"] = f"%{location}%"
    if platform_id is not None:
        where.append("p.platform_id = :platform_id")
        params["platform_id"] = platform_id
    if work_arrangement:
        where.append("jp.work_arrangement = :work_arrangement")
        params["work_arrangement"] = work_arrangement
    if min_hourly is not None:
        where.append(f"{HOURLY_MAX} >= :min_hourly")
        params["min_hourly"] = min_hourly
    if date_from:
        where.append("a.application_date >= :date_from")
        params["date_from"] = date_from
    if date_to:
        where.append("a.application_date <= :date_to")
        params["date_to"] = date_to

    sql = APPLICATION_ROW + " WHERE " + " AND ".join(where)
    sql += " ORDER BY a.application_date DESC, a.application_id DESC"
    return fetch_all(conn, sql, **params)


@router.post("/applications", status_code=201)
def create_application(body: ApplicationCreate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    if not fetch_one(conn, "SELECT 1 FROM `Coop Search` WHERE search_id = :id AND user_id = :u",
                     id=body.search_id, u=me["user_id"]):
        raise HTTPException(422, "Unknown search_id")
    if not fetch_one(conn, "SELECT 1 FROM `Job Posting` WHERE posting_id = :id", id=body.posting_id):
        raise HTTPException(422, "Unknown posting_id")
    if fetch_one(conn, "SELECT 1 FROM Applications WHERE search_id = :s AND posting_id = :p",
                 s=body.search_id, p=body.posting_id):
        raise HTTPException(409, "You already track this posting in this co-op search")

    application_id = next_id(conn, "Applications", "application_id")
    execute(conn, """
        INSERT INTO Applications (application_id, posting_id, application_date, application_status, search_id)
        VALUES (:application_id, :posting_id, :application_date, :application_status, :search_id)
    """, application_id=application_id, **body.model_dump())
    # First history row: the date applied, at the current time of day.
    log_status(conn, application_id, None, body.application_status,
               at="TIMESTAMP(:applied_on, CURTIME())", applied_on=body.application_date)
    return application_row(conn, application_id)


@router.get("/applications/{application_id}")
def get_application(application_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_application(conn, application_id, me)
    app = application_row(conn, application_id)
    extra = fetch_one(conn, """
        SELECT jp.job_description, jp.qualification, jp.date_posted, jp.job_duration, c.company_website
        FROM `Job Posting` jp JOIN Company c ON c.company_id = jp.company_id
        WHERE jp.posting_id = :id
    """, id=app["posting_id"])
    app.update(extra)
    app["skills"] = skills_by_posting(conn, [app["posting_id"]]).get(app["posting_id"], [])
    by_app = {"id": application_id}
    app["status_history"] = fetch_all(conn, """
        SELECT * FROM `Status History` WHERE application_id = :id ORDER BY change_time, history_id
    """, **by_app)
    app["events"] = fetch_all(conn, """
        SELECT * FROM Application_Events WHERE application_id = :id ORDER BY event_date IS NULL, event_date, event_id
    """, **by_app)
    app["interviews"] = fetch_all(conn, """
        SELECT * FROM Interviews WHERE application_id = :id ORDER BY interview_date, interview_time, interview_id
    """, **by_app)
    app["offers"] = fetch_all(conn, """
        SELECT * FROM Offers WHERE application_id = :id ORDER BY offer_date, offer_id
    """, **by_app)
    return app


@router.patch("/applications/{application_id}")
def update_application(application_id: int, body: ApplicationUpdate, conn: Connection = Depends(get_db),
                       me: dict = Depends(current_user)):
    own_application(conn, application_id, me)
    current = fetch_one(conn, "SELECT application_status FROM Applications WHERE application_id = :id FOR UPDATE",
                        id=application_id)
    if not current:
        raise HTTPException(404, "Application not found")
    changes = body.changes()
    new_status = changes.get("application_status")
    if new_status and new_status != current["application_status"]:
        log_status(conn, application_id, current["application_status"], new_status)
    update_columns(conn, "Applications", "application_id", application_id, changes)
    return application_row(conn, application_id)


@router.delete("/applications/{application_id}")
def delete_application(application_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_application(conn, application_id, me, lock=True)
    # Interviews and Status History have no ON DELETE CASCADE in the schema,
    # so remove every child row first (all in this request's transaction).
    for table in ("Interviews", "`Status History`", "Application_Events", "Offers"):
        execute(conn, f"DELETE FROM {table} WHERE application_id = :id", id=application_id)
    execute(conn, "DELETE FROM Applications WHERE application_id = :id", id=application_id)
    return {"ok": True}


# Child records ----------------------------------------------------------------

def _insert(conn: Connection, table: str, key: str, values: dict, auto_increment: bool) -> dict:
    cols = list(values)
    if not auto_increment:
        values = {key: next_id(conn, table, key), **values}
        cols = [key, *cols]
    result = execute(conn, f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join(':' + c for c in cols)})",
                     **values)
    new_id = values[key] if not auto_increment else result.lastrowid
    return fetch_one(conn, f"SELECT * FROM {table} WHERE {key} = :id", id=new_id)


def _update(conn: Connection, table: str, key: str, row_id: int, changes: dict, noun: str, me: dict) -> dict:
    own_child(conn, table, key, row_id, me, noun)
    update_columns(conn, table, key, row_id, changes)
    return fetch_one(conn, f"SELECT * FROM {table} WHERE {key} = :id", id=row_id)


@router.post("/applications/{application_id}/interviews", status_code=201, tags=["interviews"])
def add_interview(application_id: int, body: InterviewCreate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_application(conn, application_id, me)
    return _insert(conn, "Interviews", "interview_id", {"application_id": application_id, **body.model_dump()},
                   auto_increment=False)


@router.patch("/interviews/{interview_id}", tags=["interviews"])
def update_interview(interview_id: int, body: InterviewUpdate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    return _update(conn, "Interviews", "interview_id", interview_id, body.changes(), "Interview", me)


@router.delete("/interviews/{interview_id}", tags=["interviews"])
def delete_interview(interview_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_child(conn, "Interviews", "interview_id", interview_id, me, "Interview")
    execute(conn, "DELETE FROM Interviews WHERE interview_id = :id", id=interview_id)
    return {"ok": True}


@router.post("/applications/{application_id}/events", status_code=201, tags=["events"])
def add_event(application_id: int, body: EventCreate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_application(conn, application_id, me)
    return _insert(conn, "Application_Events", "event_id", {"application_id": application_id, **body.model_dump()},
                   auto_increment=False)


@router.patch("/events/{event_id}", tags=["events"])
def update_event(event_id: int, body: EventUpdate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    return _update(conn, "Application_Events", "event_id", event_id, body.changes(), "Event", me)


@router.delete("/events/{event_id}", tags=["events"])
def delete_event(event_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_child(conn, "Application_Events", "event_id", event_id, me, "Event")
    execute(conn, "DELETE FROM Application_Events WHERE event_id = :id", id=event_id)
    return {"ok": True}


@router.post("/applications/{application_id}/offers", status_code=201, tags=["offers"])
def add_offer(application_id: int, body: OfferCreate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_application(conn, application_id, me)
    return _insert(conn, "Offers", "offer_id", {"application_id": application_id, **body.model_dump()},
                   auto_increment=True)


@router.patch("/offers/{offer_id}", tags=["offers"])
def update_offer(offer_id: int, body: OfferUpdate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    return _update(conn, "Offers", "offer_id", offer_id, body.changes(), "Offer", me)


@router.delete("/offers/{offer_id}", tags=["offers"])
def delete_offer(offer_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_child(conn, "Offers", "offer_id", offer_id, me, "Offer")
    execute(conn, "DELETE FROM Offers WHERE offer_id = :id", id=offer_id)
    return {"ok": True}
