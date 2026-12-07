"""Triggers and stored procedures from init/03-routines.sql."""


import pytest
from sqlalchemy.exc import OperationalError

from app.db import engine, execute, fetch_all, scalar
from tests.test_api import TODAY, new_application, new_posting

OFFER = {"offer_date": TODAY, "decision_deadline": f"{TODAY}T17:00:00", "start_date": "2027-01-11",
         "end_date": "2027-06-25", "offer_status": "Pending"}


def history(client, aid):
    return [(h["old_status"], h["new_status"]) for h in client.get(f"/api/applications/{aid}").json()["status_history"]]


# Status history triggers ------------------------------------------------------

def test_status_logged_even_outside_the_api(client):
    """An UPDATE typed straight into MySQL is logged too."""
    aid = new_application(client)["application_id"]
    with engine.begin() as conn:
        execute(conn, "UPDATE Applications SET application_status = 'Rejected' WHERE application_id = :id", id=aid)
        execute(conn, "UPDATE Applications SET application_date = application_date WHERE application_id = :id", id=aid)
    assert history(client, aid) == [(None, "Applied"), ("Applied", "Rejected")]


def test_offer_moves_application_to_offer(client):
    aid = new_application(client)["application_id"]
    client.patch(f"/api/applications/{aid}", json={"application_status": "Interviewing"})
    assert client.post(f"/api/applications/{aid}/offers", json=OFFER).status_code == 201

    assert client.get(f"/api/applications/{aid}").json()["application_status"] == "Offer"
    assert history(client, aid) == [(None, "Applied"), ("Applied", "Interviewing"), ("Interviewing", "Offer")]

    # A second offer doesn't log another change.
    client.post(f"/api/applications/{aid}/offers", json=OFFER)
    assert len(history(client, aid)) == 3


# Validation triggers ----------------------------------------------------------

@pytest.mark.parametrize("changes, message", [
    ({"end_date": "2027-01-01"}, "end date"),
    ({"decision_deadline": "2000-01-01T12:00:00"}, "decision deadline"),
])
def test_offer_dates_must_be_in_order(client, changes, message):
    aid = new_application(client)["application_id"]
    r = client.post(f"/api/applications/{aid}/offers", json={**OFFER, **changes})
    assert r.status_code == 422 and message in r.json()["detail"]
    # Rejected as a whole: no offer, and the status didn't move either.
    detail = client.get(f"/api/applications/{aid}").json()
    assert detail["offers"] == [] and detail["application_status"] == "Applied"


def test_offer_update_is_checked(client):
    aid = new_application(client)["application_id"]
    offer_id = client.post(f"/api/applications/{aid}/offers", json=OFFER).json()["offer_id"]
    r = client.patch(f"/api/offers/{offer_id}", json={"end_date": "2026-01-01"})
    assert r.status_code == 422


def test_search_cant_end_before_it_starts(client):
    r = client.post("/api/users/1/searches", json={
        "coop_number": 7, "search_type": "Co-op", "search_start_date": "2027-01-10",
        "search_status": "Completed", "search_end_date": "2027-01-01",
    })
    assert r.status_code == 422 and "end before it starts" in r.json()["detail"]


def test_posting_salary_checked_in_the_database(client):
    """The API checks this too; the trigger covers writes that skip the API."""
    posting_id = new_posting(client)["posting_id"]
    with pytest.raises(OperationalError, match="salary_min"):
        with engine.begin() as conn:
            execute(conn, "UPDATE `Job Posting` SET salary_min = 99 WHERE posting_id = :id", id=posting_id)


# Procedures -------------------------------------------------------------------

def test_delete_application_procedure_leaves_nothing(client):
    aid = new_application(client)["application_id"]
    client.patch(f"/api/applications/{aid}", json={"application_status": "Interviewing"})
    client.post(f"/api/applications/{aid}/interviews", json={"interview_date": TODAY, "interview_time": "10:00"})
    client.post(f"/api/applications/{aid}/events", json={"event_type": "Note"})
    client.post(f"/api/applications/{aid}/offers", json=OFFER)

    with engine.begin() as conn:
        execute(conn, "CALL delete_application(:id)", id=aid)
        for table in ("Applications", "Interviews", "`Status History`", "Application_Events", "Offers"):
            assert scalar(conn, f"SELECT COUNT(*) FROM {table} WHERE application_id = :id", id=aid) == 0


def test_search_stats_procedure_matches_the_tables(client):
    with engine.connect() as conn:
        (row,) = fetch_all(conn, "CALL search_stats(1)")
        by_status = {r["application_status"]: r["n"] for r in fetch_all(conn, """
            SELECT application_status, COUNT(*) AS n FROM Applications WHERE search_id = 1 GROUP BY application_status
        """)}
    assert row["total"] == sum(by_status.values())
    assert row["now_rejected"] == by_status.get("Rejected", 0)
    assert row["now_online_assessment"] == by_status.get("Online Assessment", 0)
    assert row["reached_offer"] >= row["now_offer"]
    assert row["responded"] <= row["total"]
