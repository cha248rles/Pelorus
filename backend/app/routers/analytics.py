"""Per-search metrics for the dashboard: rates, funnel, weekly volume,
upcoming deadlines, and recent activity. The aggregation happens in SQL."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Connection

from app.db import fetch_all, fetch_one, get_db

router = APIRouter(tags=["analytics"])

STATUSES = ["Applied", "Online Assessment", "Interviewing", "Offer", "Rejected"]


def _require_search(conn: Connection, search_id: int) -> None:
    if not fetch_one(conn, "SELECT 1 FROM `Coop Search` WHERE search_id = :id", id=search_id):
        raise HTTPException(404, "Search not found")


def _ratio(n: int, d: int) -> float | None:
    return n / d if d else None


@router.get("/searches/{search_id}/stats")
def search_stats(search_id: int, conn: Connection = Depends(get_db)):
    _require_search(conn, search_id)
    p = {"sid": search_id}

    total = fetch_one(conn, "SELECT COUNT(*) AS n FROM Applications WHERE search_id = :sid", **p)["n"]

    # Where applications stand right now.
    by_status = dict.fromkeys(STATUSES, 0)
    for r in fetch_all(conn, """
        SELECT application_status, COUNT(*) AS n FROM Applications
        WHERE search_id = :sid GROUP BY application_status
    """, **p):
        by_status[r["application_status"]] = r["n"]

    # How far they got: every status each application has ever had.
    reached = dict.fromkeys(STATUSES, 0)
    for r in fetch_all(conn, """
        SELECT sh.new_status, COUNT(DISTINCT sh.application_id) AS n
        FROM `Status History` sh JOIN Applications a ON a.application_id = sh.application_id
        WHERE a.search_id = :sid GROUP BY sh.new_status
    """, **p):
        reached[r["new_status"]] = r["n"]
    reached["Applied"] = total  # every application starts as Applied

    # A "response" is the first status change after the initial row.
    response = fetch_one(conn, """
        SELECT COUNT(*) AS responded, AVG(DATEDIFF(first_reply, application_date)) AS avg_days
        FROM (
            SELECT a.application_id, a.application_date, MIN(sh.change_time) AS first_reply
            FROM Applications a
            JOIN `Status History` sh ON sh.application_id = a.application_id AND sh.old_status IS NOT NULL
            WHERE a.search_id = :sid
            GROUP BY a.application_id, a.application_date
        ) replies
    """, **p)

    interviewed = fetch_one(conn, """
        SELECT COUNT(*) AS n FROM Applications a
        WHERE a.search_id = :sid AND (
            EXISTS (SELECT 1 FROM `Status History` sh
                    WHERE sh.application_id = a.application_id AND sh.new_status = 'Interviewing')
            OR EXISTS (SELECT 1 FROM Interviews i WHERE i.application_id = a.application_id)
        )
    """, **p)["n"]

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
def upcoming(search_id: int, days: int = Query(30, ge=1, le=366), conn: Connection = Depends(get_db)):
    """Scheduled interviews, open events (incl. overdue) and pending offer deadlines."""
    _require_search(conn, search_id)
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
def activity(search_id: int, limit: int = Query(10, ge=1, le=100), conn: Connection = Depends(get_db)):
    _require_search(conn, search_id)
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
