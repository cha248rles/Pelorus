"""ETL tests. They use small hand-written payloads in each board's real
format, so they run offline and don't depend on what's posted today."""

from datetime import date

import pytest

from etl.extract import Source, load_sources
from etl.transform import (
    coop_type, html_to_text, is_student_role, job_duration, looks_us, match_skills, parse_pay, qualifications,
    transform, work_arrangement,
)

SKILLS = ["Python", "SQL", "Java", "JavaScript", "React", "C++", "Go", "R", "Excel", "Machine Learning", "AWS"]


# Sample payloads (shapes copied from the real APIs) ---------------------------------

GREENHOUSE_JOB = {
    "id": 1, "title": "Software Engineering Intern (Summer 2027)",
    "location": {"name": "Boston, MA"},
    "absolute_url": "https://boards.greenhouse.io/acme/jobs/1",
    "first_published": "2026-11-20T10:00:00-05:00",
    "content": (
        "&lt;h2&gt;About the role&lt;/h2&gt;&lt;p&gt;Join us for a 12-week internship. This role is hybrid.&lt;/p&gt;"
        "&lt;h3&gt;What you&amp;#39;ll need&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;Experience with Python and SQL&lt;/li&gt;"
        "&lt;li&gt;Strong communication&lt;/li&gt;&lt;/ul&gt;"
        "&lt;h3&gt;Nice extras&lt;/h3&gt;&lt;p&gt;React experience is a plus.&lt;/p&gt;"
        "&lt;p&gt;The hourly range for this role is $30 - $36 per hour.&lt;/p&gt;"
    ),
}
GREENHOUSE_FULLTIME = {**GREENHOUSE_JOB, "id": 2, "title": "Senior Software Engineer",
                       "absolute_url": "https://boards.greenhouse.io/acme/jobs/2"}
GREENHOUSE_ABROAD = {**GREENHOUSE_JOB, "id": 3, "location": {"name": "Paris, France"},
                     "absolute_url": "https://boards.greenhouse.io/acme/jobs/3"}

LEVER_JOB = {
    "id": "abc", "text": "Data Analyst Co-op", "country": "US", "workplaceType": "onsite",
    "categories": {"commitment": "Internship", "location": "New York, NY"},
    "hostedUrl": "https://jobs.lever.co/acme/abc", "createdAt": 1764547200000,  # 2025-12-01
    "descriptionPlain": "A six month co-op on the analytics team.",
    "lists": [{"text": "Requirements", "content": "<li>SQL and Excel</li><li>Java or Go, or C++</li>"}],
    "additionalPlain": "Fall 2027 start.",
    "salaryRange": {"min": 25, "max": 30, "currency": "USD", "interval": "per-hour-wage"},
}

ASHBY_JOB = {
    "id": "x1", "title": " Machine Learning Intern ", "employmentType": "Intern", "location": "Remote (US)",
    "isRemote": True, "workplaceType": "Remote", "jobUrl": "https://jobs.ashbyhq.com/acme/x1",
    "publishedAt": "2026-10-01T12:00:00.000+00:00",
    "address": {"postalAddress": {"addressCountry": "USA"}},
    "descriptionPlain": "You have:\n• Python and machine learning experience\nWe offer great snacks.",
    "compensation": {"summaryComponents": [
        {"compensationType": "Salary", "interval": "1 MONTH", "currencyCode": "USD", "minValue": 9000,
         "maxValue": 9500},
    ]},
}

SOURCE_GH = Source("greenhouse", "acme", "Acme Test Co", "Software", "https://acme.example")


# Field-level rules ------------------------------------------------------------------

def test_html_to_text_unescapes_and_keeps_bullets():
    text = html_to_text(GREENHOUSE_JOB["content"])
    assert "What you'll need" in text
    assert "• Experience with Python and SQL" in text
    assert "<" not in text


@pytest.mark.parametrize("title,hint,expected", [
    ("Software Engineering Intern", None, True),
    ("Data Analyst Co-op", None, True),
    ("Finance Internship (Summer 2027)", None, True),
    ("Deployment Strategist", "Internship", True),
    ("International Tax Manager", None, False),
    ("Internal Tools Engineer", None, False),
    ("High School Internship, Software Engineering", None, False),
    ("Senior Software Engineer", "Full-time", False),
])
def test_is_student_role(title, hint, expected):
    assert is_student_role(title, hint) is expected


@pytest.mark.parametrize("location,expected", [
    ("Boston, MA", True), ("New York, NY; London, UK", True), ("United States", True), ("Remote", True),
    ("San Francisco, California", True), ("Paris, France", False), ("Toronto, ON", False), (None, False),
])
def test_looks_us(location, expected):
    assert looks_us(location) is expected


@pytest.mark.parametrize("text,expected", [
    ("The hourly range is $24.65 - $29 per hour", (24.65, 29.0, "hourly")),
    ("US Zone 1: $30 - $36 per hour\nUS Zone 2: $28 - $33 per hour", (28.0, 36.0, "hourly")),
    ("Salary: $85,000 – $110,000 USD annually", (85000.0, 110000.0, "yearly")),
    ("Base pay $120K-$150K", (120000.0, 150000.0, "yearly")),
    ("Hourly Rate\n$54—$60 USD", (54.0, 60.0, "hourly")),
    ("We pay $45/hr.", (45.0, 45.0, "hourly")),
    ("A $1,500 relocation stipend.", None),
    ("No pay listed here.", None),
])
def test_parse_pay(text, expected):
    assert parse_pay(text) == expected


def test_season_duration_arrangement():
    assert coop_type("Software Intern (Summer 2027)", "") == "Summer"
    assert coop_type("Data Co-op", "Starts in the Autumn of 2027") == "Fall"
    assert coop_type("Data Co-op", "no season") == "Not specified"
    assert job_duration("a 12-week program") == "12 weeks"
    assert job_duration("a six month co-op, 6 months long") == "6 months"
    assert job_duration("2+ years or 3 months of experience") == "3 months"
    assert job_duration("nothing here") == "Not specified"
    assert work_arrangement("onsite", "New York, NY") == "On-site"
    assert work_arrangement(None, "Remote - US") == "Remote"
    assert work_arrangement(None, "Boston, MA", "This role is hybrid.") == "Hybrid"


def test_qualifications_section_and_required_skills():
    text = html_to_text(GREENHOUSE_JOB["content"])
    qual = qualifications(text)
    assert qual.startswith("What you'll need")
    assert "Python and SQL" in qual and "React" not in qual
    assert match_skills(text, qual, SKILLS) == [("Python", "Required"), ("SQL", "Required"), ("React", "Preferred")]


def test_ambiguous_skill_names():
    text = "Know C++, Go, or R. Our R&D team uses Excel. Let's go to the store."
    found = dict(match_skills(text, None, SKILLS))
    assert {"C++", "Go", "R", "Excel"} <= set(found)
    assert "Java" not in found  # "JavaScript" must not count as Java, and vice versa
    assert dict(match_skills("JavaScript only", None, SKILLS)).keys() == {"JavaScript"}
    assert "R" not in dict(match_skills("Our R&D team", None, SKILLS))
    assert "Go" not in dict(match_skills("Let's go outside", None, SKILLS))


# Whole-posting transforms ----------------------------------------------------------------

def test_greenhouse_transform_filters_and_maps():
    t = transform(SOURCE_GH, [GREENHOUSE_JOB, GREENHOUSE_FULLTIME, GREENHOUSE_ABROAD, GREENHOUSE_JOB], SKILLS)
    assert (t.skipped_role, t.skipped_location, t.duplicates) == (1, 1, 1)
    [r] = t.records
    assert r.company_name == "Acme Test Co" and r.platform_name == "Greenhouse"
    assert r.date_posted == date(2026, 11, 20)
    assert (r.salary_min, r.salary_max, r.salary_unit) == (30.0, 36.0, "hourly")
    assert (r.employment_type, r.coop_type, r.job_duration, r.work_arrangement) == (
        "Internship", "Summer", "12 weeks", "Hybrid")

    everything = transform(SOURCE_GH, [GREENHOUSE_JOB, GREENHOUSE_FULLTIME, GREENHOUSE_ABROAD], SKILLS,
                           all_roles=True, include_international=True)
    assert len(everything.records) == 3


def test_lever_transform():
    [r] = transform(Source("lever", "acme", "Acme", "Software"), [LEVER_JOB], SKILLS).records
    assert r.employment_type == "Co-op"
    assert (r.salary_min, r.salary_max, r.salary_unit) == (25.0, 30.0, "hourly")
    assert r.date_posted == date(2025, 12, 1)
    assert r.coop_type == "Fall" and r.work_arrangement == "On-site"
    assert ("SQL", "Required") in r.skills and ("Go", "Required") in r.skills


def test_ashby_transform():
    [r] = transform(Source("ashby", "acme", "Acme", "Software"), [ASHBY_JOB], SKILLS).records
    assert r.job_title == "Machine Learning Intern"
    assert (r.salary_min, r.salary_max, r.salary_unit) == (9000.0, 9500.0, "monthly")
    assert r.work_arrangement == "Remote" and r.employment_type == "Internship"
    assert ("Python", "Required") in r.skills and ("Machine Learning", "Required") in r.skills


def test_missing_fields_get_defaults():
    bare = {"id": 9, "title": "Design Intern", "location": {"name": "Austin, TX"},
            "absolute_url": "https://boards.greenhouse.io/acme/jobs/9", "content": ""}
    [r] = transform(SOURCE_GH, [bare], SKILLS).records
    assert (r.salary_min, r.salary_max, r.salary_unit) == (0.0, 0.0, "unspecified")
    assert r.job_description == "Design Intern"
    assert r.coop_type == r.job_duration == "Not specified"
    assert r.date_posted == date.today()


def test_emoji_are_removed_for_utf8mb3():
    job = {**GREENHOUSE_JOB, "title": "🚀 Rocket Intern", "content": "&lt;h3&gt;✅ You Have...&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;Experience writing Python 🧠&lt;/li&gt;&lt;/ul&gt;"}
    [r] = transform(SOURCE_GH, [job], SKILLS).records
    assert r.job_title == "Rocket Intern"
    assert all(ord(ch) <= 0xFFFF for ch in r.job_description + (r.qualification or ""))
    assert ("Python", "Required") in r.skills


def test_malformed_job_is_skipped():
    t = transform(SOURCE_GH, [{"title": "Intern"}], SKILLS)  # no URL
    assert t.records == [] and t.skipped_invalid == 1


def test_sources_file_is_valid():
    sources = load_sources()
    assert sources and {s.platform for s in sources} <= {"greenhouse", "lever", "ashby"}
    assert len({s.label for s in sources}) == len(sources)


# Loading into MySQL (uses the pelorus_test database from conftest.py) ---------------------

def test_load_inserts_then_updates_idempotently(client):
    from app.db import engine, fetch_all, fetch_one
    from etl.load import load

    skill_names = ["Python", "SQL", "React"]
    records = transform(SOURCE_GH, [GREENHOUSE_JOB], skill_names).records

    with engine.begin() as conn:
        first = load(conn, SOURCE_GH, records)
    assert (first.inserted, first.updated, first.unchanged) == (1, 0, 0)

    with engine.begin() as conn:
        again = load(conn, SOURCE_GH, records)
    assert (again.inserted, again.updated, again.unchanged) == (0, 0, 1)

    records[0].salary_max = 40.0
    with engine.begin() as conn:
        changed = load(conn, SOURCE_GH, records)
        posting = fetch_one(conn, "SELECT * FROM `Job Posting` WHERE posting_url = :u", u=records[0].posting_url)
        company = fetch_one(conn, "SELECT * FROM Company WHERE company_id = :id", id=posting["company_id"])
        skills = fetch_all(conn, """
            SELECT s.skill_name, js.requirement_type FROM `Job Skills` js JOIN Skills s USING (skill_id)
            WHERE js.posting_id = :p ORDER BY s.skill_name
        """, p=posting["posting_id"])
    assert (changed.inserted, changed.updated) == (0, 1)
    assert posting["salary_max"] == "40.00"
    assert company["company_name"] == "Acme Test Co" and company["industry"] == "Software"
    assert skills == [{"skill_name": "Python", "requirement_type": "Required"},
                      {"skill_name": "React", "requirement_type": "Preferred"},
                      {"skill_name": "SQL", "requirement_type": "Required"}]

    # The imported posting is visible through the API, with pay shown as unspecified where missing.
    found = client.get("/api/postings", params={"q": "Acme Test Co"}).json()
    assert [p["posting_url"] for p in found] == [records[0].posting_url]
