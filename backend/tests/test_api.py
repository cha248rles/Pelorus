"""End-to-end API tests against the seeded test database."""

from datetime import date, timedelta

TODAY = date.today().isoformat()


def new_posting(client, **overrides):
    body = {
        "company_id": 1, "platform_id": 2, "job_title": "Test Engineer Co-op", "job_description": "Testing things.",
        "date_posted": TODAY, "location": "Boston, MA", "salary_min": 25, "salary_max": 30,
        "employment_type": "Co-op", "posting_url": "https://example.com/job", "salary_unit": "hourly",
        "job_duration": "6 months", "coop_type": "Summer", "work_arrangement": "Hybrid",
        "skills": [{"skill_id": 1, "requirement_type": "Required"}], **overrides,
    }
    r = client.post("/api/postings", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def new_application(client, search_id=2, **overrides):
    posting = new_posting(client)
    r = client.post("/api/applications", json={
        "search_id": search_id, "posting_id": posting["posting_id"], "application_date": TODAY, **overrides,
    })
    assert r.status_code == 201, r.text
    return r.json()


# Users, searches, skills -------------------------------------------------------

def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_user_and_searches(client):
    user = client.get("/api/users/1").json()
    assert user["first_name"] and user["email"].endswith("@example.edu")
    searches = client.get("/api/users/1/searches").json()
    assert [s["coop_number"] for s in searches] == [2, 1]
    assert searches[0]["search_status"] == "Active"
    assert searches[0]["application_count"] == 34


def test_missing_user_is_404(client):
    r = client.get("/api/users/999")
    assert r.status_code == 404
    assert r.json()["detail"] == "User not found"


def test_update_user_and_duplicate_email(client):
    r = client.patch("/api/users/1", json={"major": "Data Science"})
    assert r.status_code == 200 and r.json()["major"] == "Data Science"
    other_email = client.get("/api/users/2").json()["email"]
    r = client.patch("/api/users/1", json={"email": other_email})
    assert r.status_code == 409


def test_create_and_update_search(client):
    r = client.post("/api/users/1/searches", json={
        "coop_number": 3, "search_type": "Co-op", "search_start_date": TODAY, "search_status": "Active",
    })
    assert r.status_code == 201
    sid = r.json()["search_id"]
    r = client.patch(f"/api/searches/{sid}", json={"search_status": "Paused"})
    assert r.json()["search_status"] == "Paused"


def test_skills_upsert_and_remove(client):
    skill = client.post("/api/skills", json={"skill_name": "Rust", "skill_category": "Programming Language"}).json()
    # Same name, different case: returns the existing skill.
    assert client.post("/api/skills", json={"skill_name": "rust"}).json()["skill_id"] == skill["skill_id"]

    r = client.put(f"/api/users/1/skills/{skill['skill_id']}", json={"proficiency_level": "Beginner",
                                                                     "years_experience": 0.5})
    assert r.json()["proficiency_level"] == "Beginner"
    # Updating one field keeps the other.
    r = client.put(f"/api/users/1/skills/{skill['skill_id']}", json={"proficiency_level": "Intermediate"})
    assert r.json()["proficiency_level"] == "Intermediate" and r.json()["years_experience"] == "0.5"

    names = [s["skill_name"] for s in client.get("/api/users/1/skills").json()]
    assert "Rust" in names
    client.delete(f"/api/users/1/skills/{skill['skill_id']}")
    assert "Rust" not in [s["skill_name"] for s in client.get("/api/users/1/skills").json()]


# Postings ----------------------------------------------------------------------

def test_postings_list_marks_tracked(client):
    postings = client.get("/api/postings", params={"user_id": 1}).json()
    assert all("skills" in p for p in postings)
    assert any(p["application_id"] for p in postings)
    assert any(p["application_id"] is None for p in postings)
    assert postings == sorted(postings, key=lambda p: (p["date_posted"], p["posting_id"]), reverse=True)


def test_posting_validation(client):
    r = client.post("/api/postings", json={"company_id": 1})
    assert r.status_code == 422
    r = client.post("/api/postings", json={
        "company_id": 1, "platform_id": 1, "job_title": "x", "job_description": "x", "date_posted": TODAY,
        "salary_min": 40, "salary_max": 30, "employment_type": "Co-op", "posting_url": "x",
        "salary_unit": "hourly", "job_duration": "x", "coop_type": "x", "work_arrangement": "x",
    })
    assert r.status_code == 422
    assert "salary_min" in r.json()["detail"][0]["msg"]


def test_create_company_and_posting(client):
    company = client.post("/api/companies", json={"company_name": "Testco", "industry": "Software"}).json()
    posting = new_posting(client, company_id=company["company_id"])
    assert posting["company_name"] == "Testco"
    assert posting["skills"][0]["skill_name"] == "Python"


# Applications ----------------------------------------------------------------------

def test_create_application_writes_history(client):
    app = new_application(client)
    detail = client.get(f"/api/applications/{app['application_id']}").json()
    assert detail["application_status"] == "Applied"
    assert [(h["old_status"], h["new_status"]) for h in detail["status_history"]] == [(None, "Applied")]
    assert detail["job_description"] == "Testing things."


def test_duplicate_application_is_409(client):
    app = new_application(client)
    r = client.post("/api/applications", json={
        "search_id": 2, "posting_id": app["posting_id"], "application_date": TODAY,
    })
    assert r.status_code == 409


def test_bad_status_is_422(client):
    app = new_application(client)
    r = client.patch(f"/api/applications/{app['application_id']}", json={"application_status": "Ghosted"})
    assert r.status_code == 422


def test_status_change_logs_history(client):
    app = new_application(client)
    aid = app["application_id"]
    client.patch(f"/api/applications/{aid}", json={"application_status": "Online Assessment"})
    client.patch(f"/api/applications/{aid}", json={"application_status": "Online Assessment"})  # no-op
    r = client.patch(f"/api/applications/{aid}", json={"application_status": "Interviewing"})
    assert r.json()["application_status"] == "Interviewing"
    history = client.get(f"/api/applications/{aid}").json()["status_history"]
    assert [h["new_status"] for h in history] == ["Applied", "Online Assessment", "Interviewing"]


def test_filters(client):
    rows = client.get("/api/applications", params={"search_id": 2, "status": "Interviewing,Offer"}).json()
    assert rows and {r["application_status"] for r in rows} <= {"Interviewing", "Offer"}

    rows = client.get("/api/applications", params={"search_id": 2, "min_hourly": 35}).json()
    assert all(float(r["salary_max"]) >= 35 for r in rows)

    rows = client.get("/api/applications", params={"search_id": 2, "q": "co-op"}).json()
    assert all("co-op" in (r["job_title"] + r["company_name"]).lower() for r in rows)

    week_ago = (date.today() - timedelta(days=7)).isoformat()
    rows = client.get("/api/applications", params={"search_id": 2, "date_from": week_ago}).json()
    assert all(r["application_date"] >= week_ago for r in rows)

    rows = client.get("/api/applications", params={"search_id": 2}).json()
    assert rows == sorted(rows, key=lambda r: (r["application_date"], r["application_id"]), reverse=True)


def test_child_records_crud(client):
    aid = new_application(client)["application_id"]

    iv = client.post(f"/api/applications/{aid}/interviews", json={
        "interview_date": TODAY, "interview_time": "10:30", "interview_type": "Technical", "interview_round": 1,
        "interview_status": "Scheduled",
    })
    assert iv.status_code == 201 and iv.json()["interview_time"] == "10:30:00"
    iv_id = iv.json()["interview_id"]
    r = client.patch(f"/api/interviews/{iv_id}", json={"interview_status": "Completed", "interview_result": "Passed"})
    assert r.json()["interview_result"] == "Passed"

    ev = client.post(f"/api/applications/{aid}/events", json={
        "event_type": "Follow-up", "event_date": f"{TODAY}T09:00:00", "event_status": "Upcoming",
    }).json()
    offer = client.post(f"/api/applications/{aid}/offers", json={
        "offer_date": TODAY, "decision_deadline": f"{TODAY}T17:00:00", "start_date": "2027-01-11",
        "end_date": "2027-06-25", "offer_status": "Pending",
    }).json()

    detail = client.get(f"/api/applications/{aid}").json()
    assert len(detail["interviews"]) == len(detail["events"]) == len(detail["offers"]) == 1

    client.delete(f"/api/interviews/{iv_id}")
    client.delete(f"/api/events/{ev['event_id']}")
    client.delete(f"/api/offers/{offer['offer_id']}")
    detail = client.get(f"/api/applications/{aid}").json()
    assert detail["interviews"] == detail["events"] == detail["offers"] == []


def test_child_of_missing_application_is_404(client):
    r = client.post("/api/applications/99999/interviews", json={"interview_date": TODAY, "interview_time": "10:00"})
    assert r.status_code == 404


def test_delete_application_with_children(client):
    """Interviews and Status History have no ON DELETE CASCADE; the API must still delete cleanly."""
    aid = new_application(client)["application_id"]
    client.patch(f"/api/applications/{aid}", json={"application_status": "Interviewing"})
    client.post(f"/api/applications/{aid}/interviews", json={"interview_date": TODAY, "interview_time": "10:00"})
    client.post(f"/api/applications/{aid}/events", json={"event_type": "Note"})

    assert client.delete(f"/api/applications/{aid}").status_code == 200
    assert client.get(f"/api/applications/{aid}").status_code == 404


# Analytics ---------------------------------------------------------------------

def test_stats_are_consistent(client):
    s = client.get("/api/searches/1/stats").json()  # the finished search; nothing else writes to it
    assert s["total"] == 22
    assert sum(s["by_status"].values()) == s["total"]
    assert s["reached"]["Applied"] == s["total"]
    assert s["offers"] == s["reached"]["Offer"] >= 1
    assert s["response_rate"] == s["responded"] / s["total"]
    assert s["interview_to_offer_rate"] == s["offers"] / s["interviewed"]
    weeks = [w["week_start"] for w in s["weekly"]]
    assert weeks == sorted(weeks)
    assert all(date.fromisoformat(w).weekday() == 0 for w in weeks)
    assert sum(w["count"] for w in s["weekly"]) == s["total"]


def test_stats_for_empty_search(client):
    sid = client.post("/api/users/1/searches", json={
        "coop_number": 9, "search_type": "Co-op", "search_start_date": TODAY, "search_status": "Active",
    }).json()["search_id"]
    s = client.get(f"/api/searches/{sid}/stats").json()
    assert s["total"] == 0 and s["response_rate"] is None and s["weekly"] == []


def test_upcoming(client):
    items = client.get("/api/searches/2/upcoming", params={"days": 30}).json()
    assert items, "the seed schedules interviews and deadlines"
    assert {i["kind"] for i in items} <= {"interview", "event", "offer"}
    keys = [(i["date"], i["time"]) for i in items]
    assert keys == sorted(keys)
    limit = (date.today() + timedelta(days=30)).isoformat()
    assert all(i["date"] <= limit for i in items)
    assert any(i["kind"] == "offer" for i in items)


def test_activity(client):
    rows = client.get("/api/searches/2/activity", params={"limit": 5}).json()
    assert len(rows) == 5
    times = [r["change_time"] for r in rows]
    assert times == sorted(times, reverse=True)
    assert all(r["company_name"] for r in rows)


def test_missing_search_is_404(client):
    assert client.get("/api/searches/999/stats").status_code == 404
