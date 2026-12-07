"""Per-search metrics for the dashboard: rates, funnel, weekly volume,
upcoming deadlines, and recent activity. The aggregation happens in SQL."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Connection

from app.auth import current_user, own_search
from app.db import fetch_all, fetch_one, get_db

router = APIRouter(tags=["analytics"])

STATUSES = ["Applied", "Online Assessment", "Interviewing", "Offer", "Rejected"]


def _column(status: str) -> str:
    """'Online Assessment' -> 'online_assessment', as in search_stats' column names."""
    return status.lower().replace(" ", "_")


def _ratio(n: int, d: int) -> float | None:
    return n / d if d else None


@router.get("/searches/{search_id}/stats")
def search_stats(search_id: int, conn: Connection = Depends(get_db),
        me: dict = Depends(current_user)):
    own_search(conn, search_id, me)
    p = {"sid": search_id}

    # Counts come from the search_stats stored procedure (init/03-routines.sql).
    row = fetch_one(conn, "CALL search_stats(:sid)", **p)
    total = row["total"]
    by_status = {s: row[f"now_{_column(s)}"] for s in STATUSES}
    reached = {s: row[f"reached_{_column(s)}"] for s in STATUSES if s != "Applied"}
    reached = {"Applied": total, **reached}  # every application starts as Applied
    response = {"responded": row["responded"], "avg_days": row["avg_days_to_response"]}
    interviewed = row["interviewed"]

    # Applications per Monday-start week, with empty weeks filled in.
    counts = {
        r["week_start"]: r["n"]
        for r in fetch_all(conn, """
            SELECT DATE_SUB(application_date, INTERVAL WEEKDAY(application_date) DAY) AS week_start, COUNT(*) AS n
            FROM Applications WHERE search_id = :sid GROUP BY week_start
        """, **p)
    }
    weekly = []
    if counts:
        today = date.today()
        week = min(counts)
        last = max(max(counts), today - timedelta(days=today.weekday()))
        while week <= last:
            weekly.append({"week_start": week, "count": counts.get(week, 0)})
            week += timedelta(days=7)

    responded = response["responded"]
    offers = reached["Offer"]
    avg_days = response["avg_days"]
    return {
        "total": total,
        "by_status": by_status,
        "reached": reached,
        "responded": responded,
        "interviewed": interviewed,
        "offers": offers,
        "response_rate": _ratio(responded, total),
        "interview_rate": _ratio(interviewed, total),
        "offer_rate": _ratio(offers, total),
        "rejection_rate": _ratio(by_status["Rejected"], total),
        "interview_to_offer_rate": _ratio(offers, interviewed),
        "avg_days_to_response": float(avg_days) if avg_days is not None else None,
        "weekly": weekly,
    }


@router.get("/searches/{search_id}/upcoming")
def upcoming(search_id: int, days: int = Query(30, ge=1, le=366), conn: Connection = Depends(get_db),
        me: dict = Depends(current_user)):
    """Scheduled interviews, open events (incl. overdue) and pending offer deadlines."""
    own_search(conn, search_id, me)
    today = date.today()
    p = {"sid": search_id, "start": today, "end": today + timedelta(days=days)}
    context = """
        a.application_id, a.application_status, c.company_name, jp.job_title
        FROM Applications a
        JOIN `Job Posting` jp ON jp.posting_id = a.posting_id
        JOIN Company c ON c.company_id = jp.company_id
    """
    items = []
    for r in fetch_all(conn, f"""
        SELECT i.interview_id AS id, i.interview_date AS date, i.interview_time AS time,
               i.interview_type, i.interview_round, {context}
        JOIN Interviews i ON i.application_id = a.application_id
        WHERE a.search_id = :sid AND i.interview_status = 'Scheduled'
          AND i.interview_date BETWEEN :start AND :end
    """, **p):
        title = r.pop("interview_type") or "Interview"
        rnd = r.pop("interview_round")
        items.append({"kind": "interview", "title": f"{title} · Round {rnd}" if rnd else title,
                      "notes": None, "overdue": False, **r})

    for r in fetch_all(conn, f"""
        SELECT e.event_id AS id, DATE(e.event_date) AS date, TIME(e.event_date) AS time,
               e.event_type AS title, e.event_notes AS notes, {context}
        JOIN Application_Events e ON e.application_id = a.application_id
        WHERE a.search_id = :sid AND e.event_status = 'Upcoming' AND e.event_date IS NOT NULL
          AND DATE(e.event_date) <= :end
    """, **p):
        items.append({"kind": "event", "overdue": r["date"] < today, **r})

    for r in fetch_all(conn, f"""
        SELECT o.offer_id AS id, DATE(o.decision_deadline) AS date, TIME(o.decision_deadline) AS time, {context}
        JOIN Offers o ON o.application_id = a.application_id
        WHERE a.search_id = :sid AND o.offer_status = 'Pending' AND DATE(o.decision_deadline) <= :end
    """, **p):
        items.append({"kind": "offer", "title": "Offer decision deadline", "notes": None,
                      "overdue": r["date"] < today, **r})

    return sorted(items, key=lambda i: (i["date"], i["time"] or ""))


@router.get("/searches/{search_id}/activity")
def activity(search_id: int, limit: int = Query(10, ge=1, le=100), conn: Connection = Depends(get_db),
        me: dict = Depends(current_user)):
    own_search(conn, search_id, me)
    return fetch_all(conn, """
        SELECT sh.*, c.company_name, jp.job_title
        FROM `Status History` sh
        JOIN Applications a ON a.application_id = sh.application_id
        JOIN `Job Posting` jp ON jp.posting_id = a.posting_id
        JOIN Company c ON c.company_id = jp.company_id
        WHERE a.search_id = :sid
        ORDER BY sh.change_time DESC, sh.history_id DESC
        LIMIT :limit
    """, sid=search_id, limit=limit)
