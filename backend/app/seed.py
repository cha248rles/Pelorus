"""Fill the database with realistic sample data (Faker + hand-picked lists).

    uv run python -m app.seed            # only if the database is empty
    uv run python -m app.seed --reset    # wipe every table first

User 1 is the student the frontend signs in as: two co-op searches (one
finished, one active) with applications at every stage, upcoming interviews,
an open assessment and a pending offer. A few more Faker students get their
own searches so the database has more than one user to query across.

Dates are relative to today, so the dashboard always has recent activity.
"""

from __future__ import annotations

import argparse
import random
import re
from datetime import date, datetime, timedelta

from faker import Faker
from sqlalchemy import Connection, text

from app.db import engine

SEED = 3200

PLATFORMS = [
    ("NUworks", "https://northeastern-csm.symplicity.com"),
    ("LinkedIn", "https://www.linkedin.com/jobs"),
    ("Greenhouse", "https://boards.greenhouse.io"),
    ("Lever", "https://jobs.lever.co"),
    ("Ashby", "https://jobs.ashbyhq.com"),
    ("Handshake", "https://joinhandshake.com"),
    ("Company Website", None),
]

# Fictional companies so the sample data never looks like real postings.
COMPANIES = [
    ("Harborline Robotics", "Robotics"), ("Northwind Analytics", "Data & Analytics"),
    ("Copperleaf Health", "Healthcare"), ("Bluefin Capital", "Finance"), ("Lumen Grid Energy", "Energy"),
    ("Kestrel Aerospace", "Aerospace"), ("Brightpath Learning", "Education"), ("Mosaic Commerce", "E-commerce"),
    ("Tidewater Insurance", "Insurance"), ("Quillstack Software", "Software"), ("Granite State Bank", "Finance"),
    ("Vireo Biotech", "Biotech"), ("Parcelpoint Logistics", "Logistics"), ("Summit Media Group", "Media"),
    ("Ironbark Security", "Cybersecurity"), ("Cobalt Cloud", "Software"), ("Fernway Games", "Gaming"),
    ("Atlas Civic Labs", "Government"),
]

SKILLS = [
    ("Python", "Programming Language"), ("Java", "Programming Language"), ("JavaScript", "Programming Language"),
    ("TypeScript", "Programming Language"), ("C++", "Programming Language"), ("C#", "Programming Language"),
    ("SQL", "Database"), ("MySQL", "Database"), ("PostgreSQL", "Database"), ("React", "Framework"),
    ("Node.js", "Framework"), ("FastAPI", "Framework"), ("Spring Boot", "Framework"), ("Pandas", "Data"),
    ("Machine Learning", "Data"), ("Data Analysis", "Data"), ("Tableau", "Data"), ("Excel", "Tools"),
    ("Git", "Tools"), ("Docker", "Tools"), ("AWS", "Cloud"), ("Linux", "Tools"), ("REST APIs", "Concepts"),
    ("Figma", "Design"), ("Communication", "Soft Skill"), ("Agile", "Soft Skill"),
]

# (title, skills it asks for, hourly pay range)
ROLES = [
    ("Software Engineering Co-op", ["Java", "Git", "SQL", "REST APIs", "Agile"], (24, 38)),
    ("Full Stack Developer Co-op", ["JavaScript", "React", "Node.js", "SQL", "Git"], (25, 40)),
    ("Frontend Engineering Co-op", ["JavaScript", "TypeScript", "React", "Figma", "Git"], (24, 36)),
    ("Backend Engineering Co-op", ["Python", "FastAPI", "PostgreSQL", "Docker", "AWS"], (26, 42)),
    ("Data Analyst Co-op", ["SQL", "Excel", "Tableau", "Data Analysis", "Communication"], (20, 30)),
    ("Data Science Co-op", ["Python", "Pandas", "Machine Learning", "SQL"], (26, 40)),
    ("Machine Learning Co-op", ["Python", "Machine Learning", "Pandas", "Linux", "Git"], (30, 45)),
    ("DevOps / Cloud Co-op", ["AWS", "Docker", "Linux", "Python", "Git"], (25, 38)),
    ("Embedded Software Co-op", ["C++", "Linux", "Git", "Python"], (24, 36)),
    ("QA Automation Co-op", ["Python", "JavaScript", "Git", "Agile"], (20, 30)),
    ("Business Intelligence Co-op", ["SQL", "MySQL", "Tableau", "Excel"], (21, 31)),
    ("Software Developer Intern", ["C#", "SQL", "Git", "REST APIs"], (24, 36)),
    ("Security Engineering Co-op", ["Python", "Linux", "Docker", "Communication"], (25, 38)),
    ("Platform Engineering Co-op", ["Java", "Spring Boot", "Docker", "AWS"], (27, 41)),
]

CITIES = ["Boston, MA", "Boston, MA", "Cambridge, MA", "Waltham, MA", "Burlington, MA", "New York, NY",
          "Providence, RI", "Hartford, CT", "Seattle, WA", "San Francisco, CA", "Remote"]

INTERVIEW_NOTES = [
    "Recruiter call: walked through resume, asked about team preferences.",
    "Two LeetCode-style questions (arrays, hash maps). Finished both with time left.",
    "Behavioral: STAR stories about teamwork and a project that failed.",
    "Pair programming on a small React component. Interviewer was friendly.",
    "Talked through the database design for a class project. Asked about indexing.",
    "Met the hiring manager. Asked a lot about the co-op team structure.",
    None,
]

OA_NOTES = ["HackerRank, 90 minutes, 3 questions.", "CodeSignal General Coding Assessment.", "Take-home SQL exercise."]

TABLES_CHILD_FIRST = [
    "Status History", "Application_Events", "Interviews", "Offers", "Applications", "Job Skills",
    "User Skills", "Job Posting", "Coop Search", "Skills", "Platform", "Company", "User",
]


def description(title: str, company: str) -> str:
    role = re.sub(r" (Co-op|Intern)$", "", title)
    kind = "intern" if title.endswith("Intern") else "co-op"
    return (
        f"{company} is looking for a {role} {kind} to join the team for a full cycle. "
        "You will work alongside full-time engineers on production projects, take part in code reviews and "
        "planning, and present your work at the end of the term.\n\n"
        "What you'll do:\n• Build and ship features used by real customers\n• Write tests and documentation\n"
        "• Collaborate with design, product, and data teams"
    )


def qualification(skills: list[str]) -> str:
    return (
        "Currently enrolled in a Bachelor's or Master's program in Computer Science, Data Science, or a related "
        f"field. Experience with {', '.join(skills[:-1])} and {skills[-1]}. Available for a full co-op cycle."
    )


class Builder:
    """Collects rows per table in memory, then inserts them in one go."""

    def __init__(self, today: date):
        self.today = today
        self.rng = random.Random(SEED)
        self.fake = Faker()
        Faker.seed(SEED)
        self.rows: dict[str, list[dict]] = {t: [] for t in TABLES_CHILD_FIRST}
        self.ids = {k: 0 for k in ("user", "search", "posting", "app", "history", "event", "interview", "offer")}

    # small random helpers
    def pick(self, seq):
        return self.rng.choice(seq)

    def int(self, lo: int, hi: int) -> int:
        return self.rng.randint(lo, hi)

    def chance(self, p: float) -> bool:
        return self.rng.random() < p

    def time(self) -> str:
        return f"{self.int(9, 16):02d}:{self.pick(['00', '15', '30', '45'])}:00"

    def next(self, kind: str) -> int:
        self.ids[kind] += 1
        return self.ids[kind]

    def days(self, n: int) -> date:
        return self.today + timedelta(days=n)

    # reference data ------------------------------------------------------------
    def reference(self):
        for i, (name, site) in enumerate(PLATFORMS, 1):
            self.rows["Platform"].append({"platform_id": i, "platform_name": name, "platform_website": site})
        for i, (name, industry) in enumerate(COMPANIES, 1):
            slug = re.sub(r"[^a-z]", "", name.lower())
            self.rows["Company"].append({"company_id": i, "company_name": name, "industry": industry,
                                         "company_website": f"https://www.{slug}.com"})
        for i, (name, category) in enumerate(SKILLS, 1):
            self.rows["Skills"].append({"skill_id": i, "skill_name": name, "skill_category": category})
        self.skill_id = {s["skill_name"]: s["skill_id"] for s in self.rows["Skills"]}

    def user(self, first, last, email, major, year, skills) -> int:
        uid = self.next("user")
        self.rows["User"].append({
            "user_id": uid, "first_name": first, "last_name": last, "email": email, "major": major,
            "graduation_year": year, "degree_level": "Bachelor's", "school": "Northeastern University",
        })
        for name, level, years in skills:
            self.rows["User Skills"].append({"user_id": uid, "skill_id": self.skill_id[name],
                                             "proficiency_level": level, "years_experience": years})
        return uid

    def search(self, user_id, number, start, status, end=None) -> int:
        sid = self.next("search")
        self.rows["Coop Search"].append({
            "search_id": sid, "user_id": user_id, "coop_number": number, "search_type": "Co-op",
            "search_start_date": start, "search_status": status, "search_end_date": end,
        })
        return sid

    def posting(self, date_posted: date, coop_type: str) -> dict:
        company = self.pick(self.rows["Company"])
        title, skills, (lo, hi) = self.pick(ROLES)
        location = self.pick(CITIES)
        salary_min = self.int(lo, hi - 4)
        pid = self.next("posting")
        intern = title.endswith("Intern")
        p = {
            "posting_id": pid, "company_id": company["company_id"],
            "platform_id": self.pick(self.rows["Platform"])["platform_id"],
            "job_title": title, "job_description": description(title, company["company_name"]),
            "date_posted": date_posted, "location": location,
            "salary_min": salary_min, "salary_max": salary_min + self.int(2, 8),
            "employment_type": "Internship" if intern else "Co-op", "qualification": qualification(skills),
            "posting_url": f"{company['company_website']}/careers/{pid}", "salary_unit": "hourly",
            "job_duration": "12 weeks" if intern else "6 months", "coop_type": coop_type,
            "work_arrangement": "Remote" if location == "Remote" else self.pick(["On-site", "Hybrid", "Hybrid"]),
        }
        self.rows["Job Posting"].append(p)
        for i, name in enumerate(skills):
            self.rows["Job Skills"].append({
                "posting_id": pid, "skill_id": self.skill_id[name],
                "requirement_type": "Required" if i < 3 else "Preferred",
                "minimum_proficiency": self.pick(["Intermediate", "Beginner"]) if i < 2 else None,
            })
        return p

    # applications ----------------------------------------------------------------
    def history(self, app_id, old, new, on: date):
        self.rows["Status History"].append({
            "history_id": self.next("history"), "application_id": app_id, "old_status": old,
            "new_status": new, "change_time": f"{on} {self.time()}",
        })

    def interview(self, app_id, on: date, rnd, status, result):
        self.rows["Interviews"].append({
            "interview_id": self.next("interview"), "application_id": app_id, "interview_date": on,
            "interview_time": self.time(),
            "interview_notes": self.pick(INTERVIEW_NOTES) if status == "Completed" else None,
            "interview_status": status, "interview_round": rnd,
            "interview_type": "Phone Screen" if rnd == 1 else self.pick(["Technical", "Behavioral", "Technical",
                                                                            "Final Round"]),
            "interview_result": result,
        })

    def event(self, app_id, kind, on: date, status, notes=None):
        self.rows["Application_Events"].append({
            "event_id": self.next("event"), "application_id": app_id, "event_type": kind,
            "event_date": f"{on} {self.time()}", "event_status": status, "event_notes": notes,
        })

    def application(self, search_id: int, applied: date, current: bool, forced: float | None = None):
        """One application walked through a random path of stages (same logic as the frontend mock)."""
        today = self.today
        posting = self.posting(applied - timedelta(days=self.int(1, 14)), "Summer" if current else "Spring")
        app_id = self.next("app")
        app = {"application_id": app_id, "posting_id": posting["posting_id"], "application_date": applied,
               "application_status": "Applied", "search_id": search_id}
        self.rows["Applications"].append(app)
        self.history(app_id, None, "Applied", applied)

        limit = today - timedelta(days=1) if current else applied + timedelta(days=60)
        state = {"status": "Applied", "date": applied, "round": 0}

        def move(new, lo, hi) -> bool:
            d = state["date"] + timedelta(days=self.int(lo, hi))
            if d > limit:
                return False
            self.history(app_id, state["status"], new, d)
            state.update(status=new, date=d)
            return True

        r = forced if forced is not None else self.rng.random()
        if r < 0.36:
            if self.chance(0.45):
                fu = applied + timedelta(days=14)
                self.event(app_id, "Follow-up", fu, "Done" if fu < today else "Upcoming",
                           "Email the recruiter to check on application status.")
        elif r < 0.58:
            move("Rejected", 6, 28)
        elif r < 0.78:
            if move("Online Assessment", 2, 9):
                due = (self.days(self.int(2, 6)) if forced is not None and current
                       else state["date"] + timedelta(days=self.int(3, 7)))
                is_open = due >= today
                self.event(app_id, "Online Assessment", due, "Upcoming" if is_open else "Done", self.pick(OA_NOTES))
                if not is_open:
                    state["date"] = due
                    if self.chance(0.5):
                        move("Rejected", 4, 12)
                    elif move("Interviewing", 3, 10):
                        iv = state["date"] + timedelta(days=4)
                        done = iv < today
                        state["round"] += 1
                        self.interview(app_id, iv, state["round"], "Completed" if done else "Scheduled",
                                       ("Passed" if current else "Failed") if done else "Pending")
                        if not current:
                            state["date"] = iv
                            move("Rejected", 3, 8)
                        elif done:
                            state["round"] += 1
                            self.interview(app_id, self.days(self.int(1, 12)), state["round"], "Scheduled", "Pending")
        elif move("Interviewing", 5, 18):
            first = state["date"] + timedelta(days=self.int(2, 6))
            state["round"] += 1
            if first >= today:
                self.interview(app_id, first, state["round"], "Scheduled", "Pending")
            else:
                self.interview(app_id, first, state["round"], "Completed", "Passed")
                state["date"] = first
                outcome = "offer" if forced is not None else (
                    self.pick(["rejected", "pending", "pending"]) if current else "rejected")
                second = state["date"] + timedelta(days=self.int(5, 10))
                state["round"] += 1
                if outcome == "pending" or second >= today or (
                        outcome == "rejected" and second > today - timedelta(days=8)):
                    on = second if second >= today else self.days(self.int(1, 9))
                    self.interview(app_id, on, state["round"], "Scheduled", "Pending")
                else:
                    self.interview(app_id, second, state["round"], "Completed",
                                   "Passed" if outcome == "offer" else "Failed")
                    state["date"] = second
                    if outcome == "offer" and move("Offer", 3, 8):
                        self.rows["Offers"].append({
                            "offer_id": self.next("offer"), "offer_date": state["date"],
                            "decision_deadline": f"{self.days(self.int(4, 10)) if current else state['date'] + timedelta(days=10)} 17:00:00",
                            "start_date": date(2027, 1, 11) if current else state["date"] + timedelta(days=40),
                            "end_date": date(2027, 6, 25) if current else state["date"] + timedelta(days=220),
                            "offer_status": "Pending" if current else "Accepted",
                            "offer_notes": ("Offer includes a $1,500 housing stipend. Waiting to hear from other "
                                            "interviews.") if current else "Accepted! Relocation not needed.",
                            "application_id": app_id,
                        })
                    elif outcome == "rejected":
                        move("Rejected", 2, 7)
        app["application_status"] = state["status"]

    # the whole data set --------------------------------------------------------------
    def build(self):
        self.reference()
        today = self.today

        # User 1: the student the frontend signs in as.
        main = self.user("Jordan", "Rivera", "jordan.rivera@example.edu", "Computer Science", 2028, [
            ("Python", "Advanced", 3), ("Java", "Intermediate", 2), ("JavaScript", "Intermediate", 1.5),
            ("React", "Intermediate", 1), ("SQL", "Advanced", 2), ("MySQL", "Intermediate", 1),
            ("Git", "Advanced", 3), ("Pandas", "Intermediate", 1), ("Docker", "Beginner", 0.5),
            ("Communication", "Advanced", 4), ("Excel", "Intermediate", 2),
        ])
        first = self.search(main, 1, self.days(-460), "Completed", self.days(-345))
        current = self.search(main, 2, self.days(-80), "Active")
        for i in range(22):
            self.application(first, self.days(-455 + i * 4 + self.int(0, 3)), False, 0.95 if i == 6 else None)
        forced = {4: 0.95, 29: 0.7, 31: 0.65}  # one live offer and two open assessments
        for i in range(34):
            self.application(current, self.days(-74 + int(i * 2.15) + self.int(0, 1)), True, forced.get(i))

        # A few more students (names from Faker), each with an active search.
        majors = ["Computer Science", "Data Science", "Computer Engineering", "Information Science"]
        for _ in range(4):
            fn, ln = self.fake.first_name(), self.fake.last_name()
            skills = self.rng.sample(SKILLS, 6)
            uid = self.user(fn, ln, f"{fn}.{ln}.{self.int(10, 99)}@example.edu".lower(), self.pick(majors),
                            self.int(2026, 2029),
                            [(name, self.pick(["Beginner", "Intermediate", "Advanced"]), self.int(1, 6) / 2)
                             for name, _ in skills])
            sid = self.search(uid, 1, self.days(-60), "Active")
            for i in range(self.int(8, 14)):
                self.application(sid, self.days(-56 + i * 4 + self.int(0, 2)), True)

        # Postings nobody has applied to yet, for the Job Postings page.
        for _ in range(14):
            self.posting(self.days(-self.int(0, 20)), "Summer")
        return self.rows


def insert_all(conn: Connection, rows: dict[str, list[dict]]) -> None:
    for table in reversed(TABLES_CHILD_FIRST):  # parents first
        data = rows[table]
        if not data:
            continue
        cols = list(data[0])
        sql = f"INSERT INTO `{table}` ({', '.join(f'`{c}`' for c in cols)}) VALUES ({', '.join(':' + c for c in cols)})"
        conn.execute(text(sql), data)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--reset", action="store_true", help="delete all existing rows first")
    args = parser.parse_args()

    rows = Builder(date.today()).build()
    with engine.begin() as conn:
        existing = conn.execute(text("SELECT COUNT(*) FROM `User`")).scalar()
        if existing and not args.reset:
            raise SystemExit("The database already has data. Run with --reset to replace it.")
        if args.reset:
            for table in TABLES_CHILD_FIRST:
                conn.execute(text(f"DELETE FROM `{table}`"))
        insert_all(conn, rows)

    counts = ", ".join(f"{len(v)} {k}" for k, v in rows.items() if v)
    print(f"Seeded at {datetime.now():%Y-%m-%d %H:%M}: {counts}")


if __name__ == "__main__":
    main()
