"""Load: upsert transformed postings into MySQL.

- Platform and Company rows are matched by name (case-insensitive) and created if missing.
- A posting is identified by its posting_url. Re-running the pipeline updates
  postings that changed and leaves the rest alone, so it is safe to run repeatedly.
- Job Skills for a loaded posting are replaced with the freshly matched skills.
- Postings are never deleted, even when a board takes them down, because
  students' applications may point at them.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import Connection

from app.db import execute, fetch_all, fetch_one, next_id
from etl.extract import Source
from etl.transform import PostingRecord

COMPARED = (
    "job_title", "job_description", "date_posted", "location", "salary_min", "salary_max", "employment_type",
    "qualification", "salary_unit", "job_duration", "coop_type", "work_arrangement",
)


@dataclass
class LoadResult:
    inserted: int = 0
    updated: int = 0
    unchanged: int = 0


def skill_ids(conn: Connection) -> dict[str, int]:
    return {r["skill_name"]: r["skill_id"] for r in fetch_all(conn, "SELECT skill_id, skill_name FROM Skills")}


def platform_id(conn: Connection, name: str) -> int:
    row = fetch_one(conn, "SELECT platform_id FROM Platform WHERE LOWER(platform_name) = LOWER(:n)", n=name)
    if row:
        return row["platform_id"]
    pid = next_id(conn, "Platform", "platform_id")
    execute(conn, "INSERT INTO Platform (platform_id, platform_name, platform_website) VALUES (:id, :n, NULL)",
            id=pid, n=name)
    return pid


def company_id(conn: Connection, source: Source) -> int:
    row = fetch_one(conn, "SELECT company_id FROM Company WHERE LOWER(company_name) = LOWER(:n)", n=source.company)
    if row:
        return row["company_id"]
    cid = next_id(conn, "Company", "company_id")
    execute(conn, """
        INSERT INTO Company (company_id, company_name, industry, company_website)
        VALUES (:id, :name, :industry, :website)
    """, id=cid, name=source.company, industry=source.industry, website=source.website)
    return cid


def _same(existing: dict, rec: PostingRecord) -> bool:
    for col in COMPARED:
        new = getattr(rec, col)
        old = existing[col]
        if col in ("salary_min", "salary_max"):
            if Decimal(str(old)) != Decimal(str(new)).quantize(Decimal("0.01")):
                return False
        elif str(old if old is not None else "") != str(new if new is not None else ""):
            return False
    return True


def load(conn: Connection, source: Source, records: list[PostingRecord]) -> LoadResult:
    result = LoadResult()
    if not records:
        return result
    cid = company_id(conn, source)
    pid = platform_id(conn, records[0].platform_name)
    skills = skill_ids(conn)

    for rec in records:
        values = {col: getattr(rec, col) for col in COMPARED}
        existing = fetch_one(conn, "SELECT * FROM `Job Posting` WHERE posting_url = :u FOR UPDATE", u=rec.posting_url)
        if existing:
            if _same(existing, rec) and existing["company_id"] == cid and existing["platform_id"] == pid:
                result.unchanged += 1
            else:
                assignments = ", ".join(f"{c} = :{c}" for c in COMPARED)
                execute(conn, f"""
                    UPDATE `Job Posting` SET {assignments}, company_id = :cid, platform_id = :pid
                    WHERE posting_id = :posting_id
                """, **values, cid=cid, pid=pid, posting_id=existing["posting_id"])
                result.updated += 1
            posting_id = existing["posting_id"]
        else:
            posting_id = next_id(conn, "Job Posting", "posting_id")
            cols = ", ".join(COMPARED)
            params = ", ".join(f":{c}" for c in COMPARED)
            execute(conn, f"""
                INSERT INTO `Job Posting` (posting_id, company_id, platform_id, posting_url, {cols})
                VALUES (:posting_id, :cid, :pid, :url, {params})
            """, **values, posting_id=posting_id, cid=cid, pid=pid, url=rec.posting_url)
            result.inserted += 1

        execute(conn, "DELETE FROM `Job Skills` WHERE posting_id = :id", id=posting_id)
        for name, requirement in rec.skills:
            if name in skills:
                execute(conn, """
                    INSERT INTO `Job Skills` (posting_id, skill_id, requirement_type, minimum_proficiency)
                    VALUES (:p, :s, :r, NULL)
                """, p=posting_id, s=skills[name], r=requirement)
    return result
