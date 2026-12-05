"""Companies, platforms, and job postings."""

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Connection, bindparam, text

from app.auth import current_user
from app.db import execute, fetch_all, fetch_one, get_db, next_id, to_dict
from app.schemas import CompanyCreate, PostingCreate

# Postings, companies and platforms are shared by everyone, but you must be signed in.
router = APIRouter(tags=["postings"], dependencies=[Depends(current_user)])


@router.get("/companies")
def list_companies(conn: Connection = Depends(get_db)):
    return fetch_all(conn, "SELECT * FROM Company ORDER BY company_name")


@router.post("/companies", status_code=201)
def create_company(body: CompanyCreate, conn: Connection = Depends(get_db)):
    company_id = next_id(conn, "Company", "company_id")
    execute(conn, """
        INSERT INTO Company (company_id, company_name, industry, company_website)
        VALUES (:company_id, :company_name, :industry, :company_website)
    """, company_id=company_id, **body.model_dump())
    return fetch_one(conn, "SELECT * FROM Company WHERE company_id = :id", id=company_id)


@router.get("/platforms")
def list_platforms(conn: Connection = Depends(get_db)):
    return fetch_all(conn, "SELECT * FROM Platform ORDER BY platform_id")


# Postings ---------------------------------------------------------------------

POSTING_SELECT = """
    SELECT jp.*, c.company_name, c.industry, c.company_website, p.platform_name
    FROM `Job Posting` jp
    JOIN Company c ON c.company_id = jp.company_id
    JOIN Platform p ON p.platform_id = jp.platform_id
"""

SKILLS_FOR_POSTINGS = text("""
    SELECT js.posting_id, s.skill_id, s.skill_name, s.skill_category, js.requirement_type, js.minimum_proficiency
    FROM `Job Skills` js
    JOIN Skills s ON s.skill_id = js.skill_id
    WHERE js.posting_id IN :ids
    ORDER BY js.posting_id, js.requirement_type DESC, s.skill_name
""").bindparams(bindparam("ids", expanding=True))


def skills_by_posting(conn: Connection, posting_ids: list[int]) -> dict[int, list[dict]]:
    """One query for the skills of many postings, grouped by posting_id."""
    grouped: dict[int, list[dict]] = defaultdict(list)
    if posting_ids:
        for r in conn.execute(SKILLS_FOR_POSTINGS, {"ids": posting_ids}):
            row = to_dict(r)
            grouped[row.pop("posting_id")].append(row)
    return grouped


@router.get("/postings")
def list_postings(
    q: str | None = None,
    work_arrangement: str | None = None,
    company_id: int | None = None,
    conn: Connection = Depends(get_db),
    me: dict = Depends(current_user),
):
    where, params = [], {}
    if q:
        where.append("(jp.job_title LIKE :q OR c.company_name LIKE :q OR jp.location LIKE :q)")
        params["q"] = f"%{q}%"
    if work_arrangement:
        where.append("jp.work_arrangement = :wa")
        params["wa"] = work_arrangement
    if company_id:
        where.append("jp.company_id = :cid")
        params["cid"] = company_id

    # The signed-in user's application to each posting, if they have one.
    tracked = """(
        SELECT MIN(a.application_id) FROM Applications a
        JOIN `Coop Search` cs ON cs.search_id = a.search_id
        WHERE a.posting_id = jp.posting_id AND cs.user_id = :uid
    )"""
    params["uid"] = me["user_id"]

    sql = POSTING_SELECT.replace("SELECT jp.*", f"SELECT jp.*, {tracked} AS application_id", 1)
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += " ORDER BY jp.date_posted DESC, jp.posting_id DESC"

    postings = fetch_all(conn, sql, **params)
    skills = skills_by_posting(conn, [p["posting_id"] for p in postings])
    for p in postings:
        p["skills"] = skills.get(p["posting_id"], [])
    return postings


def get_posting_or_404(conn: Connection, posting_id: int) -> dict:
    posting = fetch_one(conn, POSTING_SELECT + " WHERE jp.posting_id = :id", id=posting_id)
    if not posting:
        raise HTTPException(404, "Posting not found")
    posting["skills"] = skills_by_posting(conn, [posting_id]).get(posting_id, [])
    return posting


@router.get("/postings/{posting_id}")
def get_posting(posting_id: int, conn: Connection = Depends(get_db)):
    return get_posting_or_404(conn, posting_id)


@router.post("/postings", status_code=201)
def create_posting(body: PostingCreate, conn: Connection = Depends(get_db)):
    if not fetch_one(conn, "SELECT 1 FROM Company WHERE company_id = :id", id=body.company_id):
        raise HTTPException(422, "Unknown company_id")
    if not fetch_one(conn, "SELECT 1 FROM Platform WHERE platform_id = :id", id=body.platform_id):
        raise HTTPException(422, "Unknown platform_id")

    posting_id = next_id(conn, "Job Posting", "posting_id")
    values = body.model_dump(exclude={"skills"})
    columns = ", ".join(values)
    placeholders = ", ".join(f":{c}" for c in values)
    execute(conn, f"INSERT INTO `Job Posting` (posting_id, {columns}) VALUES (:posting_id, {placeholders})",
            posting_id=posting_id, **values)

    for skill in body.skills:
        execute(conn, """
            INSERT INTO `Job Skills` (posting_id, skill_id, requirement_type, minimum_proficiency)
            VALUES (:posting_id, :skill_id, :requirement_type, :minimum_proficiency)
        """, posting_id=posting_id, **skill.model_dump())
    return get_posting_or_404(conn, posting_id)
