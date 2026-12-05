"""Sign-in and ownership: each user sees and changes only their own data.

Firebase itself is replaced by a fake in conftest.py (the token is the email);
test_real_verifier_* run the real Firebase verifier on bad tokens.
"""

import pytest
from fastapi.testclient import TestClient

from tests.conftest import auth

NEW_EMAIL = "new.student@example.com"
PROFILE = {"first_name": "Nia", "last_name": "Okafor", "major": "Computer Science",
           "graduation_year": 2028, "degree_level": "Bachelor's", "school": "Northeastern University"}


@pytest.fixture(scope="module")
def newbie(app):
    """A brand-new Firebase account that creates its profile."""
    with TestClient(app, headers=auth(NEW_EMAIL)) as c:
        assert c.get("/api/me").status_code == 404
        r = c.post("/api/me", json=PROFILE)
        assert r.status_code == 201, r.text
        c.user = r.json()
        yield c


def test_requires_sign_in(anon):
    for path in ("/api/me", "/api/applications", "/api/postings", "/api/users/1", "/api/searches/2/stats"):
        assert anon.get(path).status_code == 401, path
    assert anon.get("/api/health").status_code == 200


def test_unverified_email_is_rejected(app):
    with TestClient(app, headers=auth("unverified:someone@example.com")) as c:
        r = c.get("/api/me")
    assert r.status_code == 403 and "Verify" in r.json()["detail"]


def test_me_is_the_seeded_student(client, user1_email):
    me = client.get("/api/me").json()
    assert me["user_id"] == 1 and me["email"] == user1_email


def test_email_match_is_case_insensitive(app, user1_email):
    with TestClient(app, headers=auth(user1_email.upper())) as c:
        assert c.get("/api/me").json()["user_id"] == 1


def test_no_profile_until_created(app):
    with TestClient(app, headers=auth("nobody.yet@example.com")) as c:
        assert c.get("/api/me").status_code == 404
        # Everything else needs a profile.
        r = c.get("/api/postings")
        assert r.status_code == 403 and r.json()["detail"] == "No profile for this account yet"


def test_create_profile(newbie):
    assert newbie.user["email"] == NEW_EMAIL and newbie.user["first_name"] == "Nia"
    assert newbie.get("/api/me").json()["user_id"] == newbie.user["user_id"]
    assert newbie.post("/api/me", json=PROFILE).status_code == 409
    assert newbie.get(f"/api/users/{newbie.user['user_id']}/searches").json() == []


def test_profile_validation(app):
    with TestClient(app, headers=auth("bad.profile@example.com")) as c:
        assert c.post("/api/me", json={"first_name": ""}).status_code == 422


def test_cannot_see_other_users_data(newbie, client):
    app_id = client.get("/api/applications", params={"search_id": 2}).json()[0]["application_id"]
    detail = client.get(f"/api/applications/{app_id}").json()

    assert newbie.get("/api/users/1").status_code == 403
    assert newbie.get("/api/users/1/searches").status_code == 403
    assert newbie.get("/api/users/1/skills").status_code == 403
    assert newbie.get("/api/searches/2/stats").status_code == 404
    assert newbie.get("/api/searches/2/upcoming").status_code == 404
    assert newbie.get("/api/searches/2/activity").status_code == 404
    assert newbie.get(f"/api/applications/{app_id}").status_code == 404
    # Filters can't reach past the ownership check.
    assert newbie.get("/api/applications").json() == []
    assert newbie.get("/api/applications", params={"search_id": 2}).json() == []
    # Postings are shared, but "tracked" reflects only your own applications.
    assert all(p["application_id"] is None for p in newbie.get("/api/postings").json())
    assert newbie.get(f"/api/postings/{detail['posting_id']}").status_code == 200


def test_cannot_change_other_users_data(newbie, client):
    rows = client.get("/api/applications", params={"search_id": 2, "status": "Interviewing"}).json()
    app_id = rows[0]["application_id"]
    detail = client.get(f"/api/applications/{app_id}").json()

    assert newbie.patch("/api/users/1", json={"major": "Hacked"}).status_code == 403
    assert newbie.post("/api/users/1/searches", json={
        "coop_number": 9, "search_type": "Co-op", "search_start_date": "2027-01-01", "search_status": "Active",
    }).status_code == 403
    assert newbie.put("/api/users/1/skills/1", json={"proficiency_level": "Expert"}).status_code == 403
    assert newbie.delete("/api/users/1/skills/1").status_code == 403
    assert newbie.patch("/api/searches/2", json={"search_status": "Paused"}).status_code == 404
    assert newbie.patch(f"/api/applications/{app_id}", json={"application_status": "Rejected"}).status_code == 404
    assert newbie.delete(f"/api/applications/{app_id}").status_code == 404
    assert newbie.post("/api/applications", json={
        "search_id": 2, "posting_id": detail["posting_id"], "application_date": "2026-12-01",
        "application_status": "Applied",
    }).status_code == 422
    assert newbie.post(f"/api/applications/{app_id}/events", json={"event_type": "Note"}).status_code == 404
    for kind, key in (("interviews", "interview_id"), ("events", "event_id"), ("offers", "offer_id")):
        for row in detail[kind]:
            assert newbie.patch(f"/api/{kind}/{row[key]}", json={}).status_code == 404
            assert newbie.delete(f"/api/{kind}/{row[key]}").status_code == 404

    # Nothing changed for the owner.
    after = client.get(f"/api/applications/{app_id}").json()
    assert after["application_status"] == "Interviewing"
    assert len(after["events"]) == len(detail["events"])
    assert client.get("/api/users/1").json()["major"] != "Hacked"


def test_new_user_can_track_applications(newbie):
    uid = newbie.user["user_id"]
    search = newbie.post(f"/api/users/{uid}/searches", json={
        "coop_number": 1, "search_type": "Co-op", "search_start_date": "2026-12-01", "search_status": "Active",
    }).json()
    posting = newbie.get("/api/postings").json()[0]
    r = newbie.post("/api/applications", json={
        "search_id": search["search_id"], "posting_id": posting["posting_id"],
        "application_date": "2026-12-02", "application_status": "Applied",
    })
    assert r.status_code == 201
    assert newbie.get(f"/api/searches/{search['search_id']}/stats").json()["total"] == 1
    tracked = {p["posting_id"]: p["application_id"] for p in newbie.get("/api/postings").json()}
    assert tracked[posting["posting_id"]] == r.json()["application_id"]


# The real Firebase verifier ----------------------------------------------------

def test_real_verifier_rejects_bad_tokens(monkeypatch):
    from fastapi import HTTPException

    from app import auth as auth_module

    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo-application-tracker")
    monkeypatch.delenv("FIREBASE_AUTH_EMULATOR_HOST", raising=False)
    auth_module.firebase_app.cache_clear()
    for token in ("not-a-jwt", "a.b.c", "eyJhbGciOiJSUzI1NiJ9.e30.c2ln"):
        with pytest.raises(HTTPException) as exc:
            auth_module.verify_token(token)
        assert exc.value.status_code == 401


def test_emulator_only_with_demo_project(monkeypatch):
    from app import auth as auth_module

    monkeypatch.setenv("FIREBASE_PROJECT_ID", "my-real-project")
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")
    auth_module.firebase_app.cache_clear()
    with pytest.raises(RuntimeError, match="demo-"):
        auth_module.firebase_app()
    auth_module.firebase_app.cache_clear()


def test_delete_account_removes_only_own_data(app, client):
    from app.db import engine, scalar

    email = "leaving.soon@example.com"
    with TestClient(app, headers=auth(email)) as c:
        uid = c.post("/api/me", json=PROFILE).json()["user_id"]
        search = c.post(f"/api/users/{uid}/searches", json={
            "coop_number": 1, "search_type": "Co-op", "search_start_date": "2026-12-01", "search_status": "Active",
        }).json()
        posting_id = c.get("/api/postings").json()[0]["posting_id"]
        app_id = c.post("/api/applications", json={
            "search_id": search["search_id"], "posting_id": posting_id,
            "application_date": "2026-12-02", "application_status": "Applied",
        }).json()["application_id"]
        assert c.patch(f"/api/applications/{app_id}", json={"application_status": "Interviewing"}).status_code == 200
        assert c.post(f"/api/applications/{app_id}/interviews",
                      json={"interview_date": "2026-12-10", "interview_time": "10:00"}).status_code == 201
        assert c.post(f"/api/applications/{app_id}/events", json={"event_type": "Note"}).status_code == 201
        assert c.post(f"/api/applications/{app_id}/offers", json={
            "offer_date": "2026-12-12", "decision_deadline": "2026-12-20T17:00:00",
            "start_date": "2027-01-11", "end_date": "2027-06-25", "offer_status": "Pending",
        }).status_code == 201
        assert c.put(f"/api/users/{uid}/skills/1", json={"proficiency_level": "Beginner"}).status_code == 200
        with engine.connect() as conn:  # everything exists before the delete
            for table in ("Interviews", "Offers", "Application_Events", "`Status History`"):
                assert scalar(conn, f"SELECT COUNT(*) FROM {table} WHERE application_id = :a", a=app_id) >= 1, table
        before_user1 = len(client.get("/api/applications").json())

        assert c.delete("/api/me").json() == {"ok": True}
        assert c.get("/api/me").status_code == 404
        assert c.delete("/api/me").status_code == 404

    with engine.connect() as conn:
        for table, col, value in (("`User`", "user_id", uid), ("`Coop Search`", "user_id", uid),
                                  ("`User Skills`", "user_id", uid), ("Applications", "application_id", app_id),
                                  ("Interviews", "application_id", app_id), ("Offers", "application_id", app_id),
                                  ("`Status History`", "application_id", app_id),
                                  ("Application_Events", "application_id", app_id)):
            assert scalar(conn, f"SELECT COUNT(*) FROM {table} WHERE {col} = :v", v=value) == 0, table
        assert scalar(conn, "SELECT COUNT(*) FROM `Job Posting` WHERE posting_id = :p", p=posting_id) == 1
    assert len(client.get("/api/applications").json()) == before_user1
