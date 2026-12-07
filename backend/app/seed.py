"""Generate sample data for every table with Python's Faker library.

    uv run python -m app.seed                      # fill an empty database
    uv run python -m app.seed --reset              # wipe all tables, then fill
    uv run python -m app.seed --students 50        # more students
    uv run python -m app.seed --sql ../init/02-seed.sql   # write INSERTs to a file instead

Faker supplies the people, companies, cities, websites, dates, times and
descriptions. Faker has no providers for co-op roles, skills or job boards,
so `CoopProvider` below adds them (fake.job_role(), fake.skill_level(), ...).

Everything comes from one seed, so the same arguments always produce the same
data. Dates are relative to today, so there is always recent activity.

User 1 is the student the frontend signs in as. Their data is shaped so
every screen has something to show: a finished co-op search with an accepted
offer, and an active one with applications at every stage, upcoming
interviews, open assessments and a pending offer.
"""

from __future__ import annotations

import argparse
import re
from datetime import date, datetime, timedelta
from pathlib import Path

from faker import Faker
from faker.providers import BaseProvider
from pymysql.converters import escape_item
from sqlalchemy import Connection, text

from app.db import engine

DEFAULT_SEED = 3200

TABLES_CHILD_FIRST = [
    "Status History", "Application_Events", "Interviews", "Offers", "Applications", "Job Skills",
    "User Skills", "Job Posting", "Coop Search", "Skills", "Platform", "Company", "User",
]


class CoopProvider(BaseProvider):
    """Faker provider for the co-op/job-search vocabulary Faker doesn't ship with."""

    platforms = (
        ("NUworks", "https://northeastern-csm.symplicity.com"),
        ("LinkedIn", "https://www.linkedin.com/jobs"),
        ("Greenhouse", "https://boards.greenhouse.io"),
        ("Lever", "https://jobs.lever.co"),
        ("Ashby", "https://jobs.ashbyhq.com"),
        ("Handshake", "https://joinhandshake.com"),
        ("Indeed", "https://www.indeed.com"),
        ("Company Website", None),
    )

    skills = (
        ("Python", "Programming Language"), ("Java", "Programming Language"),
        ("JavaScript", "Programming Language"), ("TypeScript", "Programming Language"),
        ("C++", "Programming Language"), ("C#", "Programming Language"), ("Go", "Programming Language"),
        ("R", "Programming Language"), ("SQL", "Database"), ("MySQL", "Database"), ("PostgreSQL", "Database"),
        ("MongoDB", "Database"), ("React", "Framework"), ("Node.js", "Framework"), ("FastAPI", "Framework"),
        ("Django", "Framework"), ("Spring Boot", "Framework"), ("Pandas", "Data"), ("NumPy", "Data"),
        ("Machine Learning", "Data"), ("Data Analysis", "Data"), ("Tableau", "Data"), ("Power BI", "Data"),
        ("Excel", "Tools"), ("Git", "Tools"), ("Docker", "Tools"), ("Kubernetes", "Cloud"), ("AWS", "Cloud"),
        ("Azure", "Cloud"), ("Linux", "Tools"), ("REST APIs", "Concepts"), ("Figma", "Design"),
        ("Communication", "Soft Skill"), ("Agile", "Soft Skill"),
    )

    # (title, skills it asks for, hourly pay band)
    roles = (
        ("Software Engineering Co-op", ("Java", "Git", "SQL", "REST APIs", "Agile"), (24, 38)),
        ("Full Stack Developer Co-op", ("JavaScript", "React", "Node.js", "SQL", "Git"), (25, 40)),
        ("Frontend Engineering Co-op", ("JavaScript", "TypeScript", "React", "Figma", "Git"), (24, 36)),
        ("Backend Engineering Co-op", ("Python", "FastAPI", "PostgreSQL", "Docker", "AWS"), (26, 42)),
        ("Data Analyst Co-op", ("SQL", "Excel", "Tableau", "Data Analysis", "Communication"), (20, 30)),
        ("Data Science Co-op", ("Python", "Pandas", "Machine Learning", "SQL", "NumPy"), (26, 40)),
        ("Machine Learning Co-op", ("Python", "Machine Learning", "Pandas", "Linux", "Git"), (30, 45)),
        ("DevOps / Cloud Co-op", ("AWS", "Docker", "Kubernetes", "Linux", "Python"), (25, 38)),
        ("Embedded Software Co-op", ("C++", "Linux", "Git", "Python"), (24, 36)),
        ("QA Automation Co-op", ("Python", "JavaScript", "Git", "Agile"), (20, 30)),
        ("Business Intelligence Co-op", ("SQL", "MySQL", "Power BI", "Excel"), (21, 31)),
        ("Software Developer Intern", ("C#", "SQL", "Git", "REST APIs", "Azure"), (24, 36)),
        ("Security Engineering Co-op", ("Python", "Linux", "Docker", "Communication"), (25, 38)),
        ("Platform Engineering Co-op", ("Java", "Spring Boot", "Docker", "AWS", "Kubernetes"), (27, 41)),
        ("Web Developer Co-op", ("JavaScript", "Django", "Python", "SQL", "Git"), (22, 34)),
        ("Research Data Co-op", ("R", "Python", "Data Analysis", "Excel"), (20, 30)),
        ("Backend Developer Intern", ("Go", "PostgreSQL", "Docker", "REST APIs"), (28, 42)),
        ("Product Analyst Co-op", ("SQL", "Excel", "Communication", "Data Analysis", "Agile"), (22, 32)),
    )

    industries = (
        "Software", "Finance", "Healthcare", "Biotech", "Robotics", "Aerospace", "Energy", "E-commerce",
        "Education", "Insurance", "Logistics", "Media", "Cybersecurity", "Gaming", "Government", "Consulting",
        "Telecommunications", "Retail", "Automotive", "Data & Analytics",
    )

    majors = (
        "Computer Science", "Data Science", "Computer Engineering", "Information Science", "Cybersecurity",
        "Electrical Engineering", "Mathematics", "Business Analytics", "Computer Science and Business",
    )

    interview_notes = (
        "Recruiter call: walked through my resume and asked about team preferences.",
        "Two LeetCode-style questions (arrays, hash maps). Finished both with time left.",
        "Behavioral: STAR stories about teamwork and a project that went wrong.",
        "Pair programming on a small React component. Interviewer was friendly.",
        "Talked through the database design for a class project. Asked about indexing.",
        "Met the hiring manager; lots of questions about the co-op team structure.",
        "System design lite: design a URL shortener. Focused on the data model.",
        "SQL questions: joins, GROUP BY, and a window function.",
        "Debugging exercise in an unfamiliar codebase. Ran out of time on the last bug.",
    )

    assessment_notes = (
        "HackerRank, 90 minutes, 3 questions.", "CodeSignal General Coding Assessment.",
        "Take-home SQL exercise.", "Codility, 2 problems, 75 minutes.", "Take-home data analysis in a notebook.",
    )

    def job_role(self):
        return self.random_element(self.roles)

    def skill_level(self) -> str:
        return self.random_element(("Beginner", "Intermediate", "Intermediate", "Advanced", "Expert"))

    def industry(self) -> str:
        return self.random_element(self.industries)

    def major(self) -> str:
        return self.random_element(self.majors)

    def work_arrangement(self) -> str:
        return self.random_element(("On-site", "Hybrid", "Hybrid", "Remote"))

    def interview_note(self) -> str | None:
        return self.random_element(self.interview_notes) if self.generator.boolean(80) else None

    def assessment_note(self) -> str:
        return self.random_element(self.assessment_notes)


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", name.lower())


class Generator:
    """Builds rows for every table in memory, keyed by table name."""

    def __init__(self, today: date, seed: int = DEFAULT_SEED, students: int = 30, companies: int = 40,
                 postings: int = 320):
        self.today = today
        self.n_students = students
        self.n_companies = companies
        self.n_postings = postings
        self.fake = Faker("en_US")
        self.fake.add_provider(CoopProvider)
        self.fake.seed_instance(seed)
        self.rows: dict[str, list[dict]] = {t: [] for t in TABLES_CHILD_FIRST}
        self.ids = dict.fromkeys(("user", "search", "posting", "app", "history", "event", "interview", "offer"), 0)

    # helpers ------------------------------------------------------------------
    def next(self, kind: str) -> int:
        self.ids[kind] += 1
        return self.ids[kind]

    def days(self, n: int) -> date:
        return self.today + timedelta(days=n)

    def int(self, lo: int, hi: int) -> int:
        return self.fake.random_int(lo, hi)

    def chance(self, percent: int) -> bool:
        return self.fake.boolean(chance_of_getting_true=percent)

    def time(self) -> str:
        # Business-hours start times on the quarter hour.
        return f"{self.int(9, 16):02d}:{self.fake.random_element(('00', '15', '30', '45'))}:00"

    # reference tables --------------------------------------------------------------
    def reference(self):
        for i, (name, site) in enumerate(CoopProvider.platforms, 1):
            self.rows["Platform"].append({"platform_id": i, "platform_name": name, "platform_website": site})

        for i, (name, category) in enumerate(CoopProvider.skills, 1):
            self.rows["Skills"].append({"skill_id": i, "skill_name": name, "skill_category": category})
        self.skill_id = {s["skill_name"]: s["skill_id"] for s in self.rows["Skills"]}

        for i in range(1, self.n_companies + 1):
            name = self.fake.unique.company()
            self.rows["Company"].append({
                "company_id": i, "company_name": name, "industry": self.fake.industry(),
                "company_website": f"https://www.{slug(name)}.{self.fake.random_element(('com', 'io', 'co'))}",
            })

    def location(self) -> str:
        if self.chance(12):
            return "Remote"
        # Most co-ops cluster near campus; the rest anywhere Faker picks.
        if self.chance(55):
            return f"{self.fake.random_element(('Boston', 'Cambridge', 'Waltham', 'Burlington', 'Somerville', 'Woburn'))}, MA"
        return f"{self.fake.city()}, {self.fake.state_abbr(include_territories=False)}"

    def posting(self, date_posted: date) -> dict:
        company = self.fake.random_element(self.rows["Company"])
        title, skills, (lo, hi) = self.fake.job_role()
        location = self.location()
        salary_min = self.int(lo, hi - 4)
        intern = title.endswith("Intern")
        pid = self.next("posting")
        description = (
            f"{company['company_name']} ({self.fake.catch_phrase().lower()}) is hiring a {title}. "
            f"You'll join a team that helps {self.fake.bs()} and work alongside full-time engineers "
            f"on production projects.\n\nWhat you'll do:\n"
            + "\n".join(f"• {self.fake.bs().capitalize()}" for _ in range(3))
        )
        p = {
            "posting_id": pid, "company_id": company["company_id"],
            "platform_id": self.fake.random_element(self.rows["Platform"])["platform_id"],
            "job_title": title, "job_description": description, "date_posted": date_posted,
            "location": location, "salary_min": salary_min, "salary_max": salary_min + self.int(2, 8),
            "employment_type": "Internship" if intern else "Co-op",
            "qualification": (
                "Enrolled in a Bachelor's or Master's program in Computer Science, Data Science, or a related "
                f"field. Experience with {', '.join(skills[:-1])} and {skills[-1]}."
            ),
            "posting_url": f"{company['company_website']}/careers/{self.fake.bothify('??-####').lower()}",
            "salary_unit": "hourly", "job_duration": "12 weeks" if intern else "6 months",
            "coop_type": self.fake.random_element(("Spring", "Summer", "Fall")),
            "work_arrangement": "Remote" if location == "Remote" else self.fake.work_arrangement(),
        }
        self.rows["Job Posting"].append(p)
        for i, name in enumerate(skills):
            self.rows["Job Skills"].append({
                "posting_id": pid, "skill_id": self.skill_id[name],
                "requirement_type": "Required" if i < 3 else "Preferred",
                "minimum_proficiency": self.fake.random_element(("Beginner", "Intermediate")) if i < 2 else None,
            })
        return p

    def posting_pool(self):
        """Postings spread over the last ~16 months; many students apply to the same ones."""
        for _ in range(self.n_postings):
            self.posting(self.fake.date_between(self.days(-500), self.today))

    def pick_posting(self, applied: date, search_id: int) -> dict:
        """A posting that was live on the application date and not already used in this search."""
        taken = self.used.setdefault(search_id, set())
        candidates = [p for p in self.rows["Job Posting"]
                      if applied - timedelta(days=45) <= p["date_posted"] <= applied and p["posting_id"] not in taken]
        p = self.fake.random_element(candidates) if candidates else self.posting(applied - timedelta(days=self.int(1, 14)))
        taken.add(p["posting_id"])
        return p

    # people ---------------------------------------------------------------------
    def student(self, first: str | None = None, last: str | None = None) -> int:
        first = first or self.fake.first_name()
        last = last or self.fake.last_name()
        uid = self.next("user")
        handle = self.fake.unique.bothify(f"{slug(first)}.{slug(last)}##")
        self.rows["User"].append({
            "user_id": uid, "first_name": first, "last_name": last, "email": f"{handle}@example.edu",
            "major": self.fake.major(), "graduation_year": self.int(2026, 2030),
            "degree_level": self.fake.random_element(("Bachelor's", "Bachelor's", "Bachelor's", "Master's")),
            "school": "Northeastern University",
        })
        known = self.fake.random_elements(CoopProvider.skills, length=self.int(5, 11), unique=True)
        for name, _ in known:
            self.rows["User Skills"].append({
                "user_id": uid, "skill_id": self.skill_id[name], "proficiency_level": self.fake.skill_level(),
                "years_experience": self.int(1, 8) / 2,
            })
        return uid

    def search(self, user_id: int, number: int, start: date, status: str, end: date | None = None,
               kind: str | None = None) -> int:
        sid = self.next("search")
        self.rows["Coop Search"].append({
            "search_id": sid, "user_id": user_id, "coop_number": number,
            "search_type": kind or self.fake.random_element(("Co-op", "Co-op", "Co-op", "Internship")),
            "search_start_date": start, "search_status": status, "search_end_date": end,
        })
        return sid

    # one application and its history ---------------------------------------------------
    def history(self, app_id, old, new, on: date):
        self.rows["Status History"].append({
            "history_id": self.next("history"), "application_id": app_id, "old_status": old,
            "new_status": new, "change_time": f"{on} {self.time()}",
        })

    def interview(self, app_id, on: date, rnd: int, status: str, result: str):
        self.rows["Interviews"].append({
            "interview_id": self.next("interview"), "application_id": app_id, "interview_date": on,
            "interview_time": self.time(),
            "interview_notes": self.fake.interview_note() if status == "Completed" else None,
            "interview_status": status, "interview_round": rnd,
            "interview_type": "Phone Screen" if rnd == 1 else self.fake.random_element(
                ("Technical", "Technical", "Behavioral", "System Design", "Final Round")),
            "interview_result": result,
        })

    def event(self, app_id, kind: str, on: date, status: str, notes: str | None = None):
        self.rows["Application_Events"].append({
            "event_id": self.next("event"), "application_id": app_id, "event_type": kind,
            "event_date": f"{on} {self.time()}", "event_status": status, "event_notes": notes,
        })

    def application(self, search_id: int, applied: date, active: bool, forced: float | None = None):
        """Walk one application through a random path of stages.

        `active` searches keep later stages open (upcoming interviews, pending offers);
        finished searches get resolved outcomes. `forced` pins the path for user 1's demo data.
        """
        today = self.today
        posting = self.pick_posting(applied, search_id)
        app_id = self.next("app")
        app = {"application_id": app_id, "posting_id": posting["posting_id"], "application_date": applied,
               "application_status": "Applied", "search_id": search_id}
        self.rows["Applications"].append(app)
        self.history(app_id, None, "Applied", applied)

        limit = today - timedelta(days=1) if active else applied + timedelta(days=60)
        st = {"status": "Applied", "date": applied, "round": 0}

        def move(new: str, lo: int, hi: int) -> bool:
            d = st["date"] + timedelta(days=self.int(lo, hi))
            if d > limit:
                return False
            self.history(app_id, st["status"], new, d)
            st.update(status=new, date=d)
            return True

        def next_round(on: date, status: str, result: str):
            st["round"] += 1
            self.interview(app_id, on, st["round"], status, result)

        r = forced if forced is not None else self.fake.random.random()
        if r < 0.36:  # no reply (yet)
            if self.chance(45):
                fu = applied + timedelta(days=14)
                self.event(app_id, "Follow-up", fu, "Done" if fu < today else "Upcoming",
                           f"Email {self.fake.first_name()} (recruiter) to check on the application.")
        elif r < 0.58:  # straight rejection
            move("Rejected", 6, 28)
        elif r < 0.78:  # online assessment first
            if move("Online Assessment", 2, 9):
                due = (self.days(self.int(2, 6)) if forced is not None and active
                       else st["date"] + timedelta(days=self.int(3, 7)))
                is_open = due >= today
                self.event(app_id, "Online Assessment", due, "Upcoming" if is_open else "Done",
                           self.fake.assessment_note())
                if not is_open:
                    st["date"] = due
                    if self.chance(50):
                        move("Rejected", 4, 12)
                    elif move("Interviewing", 3, 10):
                        iv = st["date"] + timedelta(days=4)
                        done = iv < today
                        next_round(iv, "Completed" if done else "Scheduled",
                                   ("Passed" if active else "Failed") if done else "Pending")
                        if not active:
                            st["date"] = iv
                            move("Rejected", 3, 8)
                        elif done:
                            next_round(self.days(self.int(1, 12)), "Scheduled", "Pending")
        elif move("Interviewing", 5, 18):  # straight to interviews
            first = st["date"] + timedelta(days=self.int(2, 6))
            if first >= today:
                next_round(first, "Scheduled", "Pending")
            else:
                next_round(first, "Completed", "Passed")
                st["date"] = first
                if forced is not None:
                    outcome = "offer"
                elif active:
                    outcome = self.fake.random_element(("rejected", "pending", "pending", "offer"))
                else:
                    outcome = self.fake.random_element(("rejected", "rejected", "offer"))
                second = st["date"] + timedelta(days=self.int(5, 10))
                if outcome == "pending" or second >= today or (
                        outcome != "offer" and second > today - timedelta(days=8)):
                    next_round(second if second >= today else self.days(self.int(1, 9)), "Scheduled", "Pending")
                else:
                    next_round(second, "Completed", "Passed" if outcome == "offer" else "Failed")
                    st["date"] = second
                    if outcome == "offer" and move("Offer", 3, 8):
                        self.offer(app_id, st["date"], active, accepted=forced is not None)
                    elif outcome == "rejected":
                        move("Rejected", 2, 7)
        app["application_status"] = st["status"]

    def offer(self, app_id: int, offered: date, active: bool, accepted: bool = False):
        deadline = self.days(self.int(4, 10)) if active else offered + timedelta(days=10)
        start = self.fake.date_between(offered + timedelta(days=30), offered + timedelta(days=90))
        self.rows["Offers"].append({
            "offer_id": self.next("offer"), "offer_date": offered,
            "decision_deadline": f"{deadline} 17:00:00",
            "start_date": start, "end_date": start + timedelta(days=self.fake.random_element((84, 168, 182))),
            "offer_status": "Pending" if active else (
                "Accepted" if accepted else self.fake.random_element(("Accepted", "Declined"))),
            "offer_notes": self.fake.random_element((
                f"Includes a ${self.int(10, 30) * 100:,} housing stipend.",
                f"Team lead: {self.fake.name()}.",
                "Asked for an extension on the deadline.",
                None,
            )),
            "application_id": app_id,
        })

    # the whole data set ------------------------------------------------------------
    def build(self) -> dict[str, list[dict]]:
        self.used: dict[int, set[int]] = {}
        self.reference()
        self.posting_pool()

        # User 1: the student the frontend signs in as (name and details from Faker).
        main = self.student()
        first = self.search(main, 1, self.days(-460), "Completed", self.days(-345), kind="Co-op")
        current = self.search(main, 2, self.days(-80), "Active", kind="Co-op")
        for i in range(22):
            self.application(first, self.days(-455 + i * 4 + self.int(0, 3)), False, 0.95 if i == 6 else None)
        pinned = {4: 0.95, 29: 0.7, 31: 0.65}  # one live offer and two open assessments
        for i in range(34):
            self.application(current, self.days(-74 + int(i * 2.15) + self.int(0, 1)), True, pinned.get(i))

        # Everyone else: one or two co-op searches each, with applications spread across them.
        for _ in range(self.n_students - 1):
            uid = self.student()
            searches = []
            if self.chance(40):  # already finished a co-op
                start = self.days(-self.int(380, 480))
                searches.append((self.search(uid, 1, start, "Completed", start + timedelta(days=self.int(90, 120))),
                                 start, False))
            start = self.days(-self.int(20, 90))
            status = self.fake.random_element(("Active", "Active", "Active", "Paused"))
            searches.append((self.search(uid, len(searches) + 1, start, status), start, status == "Active"))
            for sid, start, active in searches:
                span = max((min(self.today, start + timedelta(days=110)) - start).days, 1)
                for _ in range(self.int(6, 20)):
                    applied = start + timedelta(days=self.int(0, span - 1))
                    self.application(sid, applied, active)
        return self.rows


# output ---------------------------------------------------------------------------

def insert_all(conn: Connection, rows: dict[str, list[dict]]) -> None:
    for table in reversed(TABLES_CHILD_FIRST):  # parents first
        data = rows[table]
        if data:
            cols = list(data[0])
            conn.execute(text(
                f"INSERT INTO `{table}` ({', '.join(f'`{c}`' for c in cols)}) "
                f"VALUES ({', '.join(':' + c for c in cols)})"
            ), data)


def to_sql(rows: dict[str, list[dict]]) -> str:
    """The same rows as a MySQL script, e.g. for init/02-seed.sql."""
    out = [
        f"-- Sample data generated by backend/app/seed.py on {date.today()} (python -m app.seed --sql ...)",
        "USE `pelorus`;", "SET NAMES utf8mb4;", "SET FOREIGN_KEY_CHECKS = 0;", "",
    ]
    for table in reversed(TABLES_CHILD_FIRST):
        data = rows[table]
        if not data:
            continue
        cols = ", ".join(f"`{c}`" for c in data[0])
        for i in range(0, len(data), 200):  # keep each INSERT a reasonable size
            values = ",\n".join(
                "(" + ", ".join(escape_item(str(v) if isinstance(v, date) else v, "utf8mb4") for v in r.values()) + ")"
                for r in data[i:i + 200]
            )
            out.append(f"INSERT INTO `{table}` ({cols}) VALUES\n{values};\n")
    out.append("SET FOREIGN_KEY_CHECKS = 1;")
    return "\n".join(out)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--reset", action="store_true", help="delete all existing rows first")
    parser.add_argument("--students", type=int, default=30, help="number of students, including user 1 (default 30)")
    parser.add_argument("--companies", type=int, default=40, help="number of companies (default 40)")
    parser.add_argument("--postings", type=int, default=320, help="size of the job posting pool (default 320)")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED, help="random seed; same seed = same data")
    parser.add_argument("--sql", type=Path, help="write INSERT statements to this file instead of the database")
    args = parser.parse_args()
    if args.students < 1:
        parser.error("--students must be at least 1")

    rows = Generator(date.today(), seed=args.seed, students=args.students, companies=args.companies,
                     postings=args.postings).build()
    counts = ", ".join(f"{len(v)} {k}" for k, v in reversed(rows.items()) if v)

    if args.sql:
        args.sql.write_text(to_sql(rows))
        print(f"Wrote {args.sql}: {counts}")
        return

    with engine.begin() as conn:
        existing = conn.execute(text("SELECT COUNT(*) FROM `User`")).scalar()
        if existing and not args.reset:
            raise SystemExit("The database already has data. Run with --reset to replace it.")
        if args.reset:
            for table in TABLES_CHILD_FIRST:
                conn.execute(text(f"DELETE FROM `{table}`"))
        insert_all(conn, rows)
    print(f"Seeded at {datetime.now():%Y-%m-%d %H:%M}: {counts}")


if __name__ == "__main__":
    main()
