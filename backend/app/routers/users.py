"""Users, their co-op searches, and their skills."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Connection

from app.auth import current_user, own_search, own_user
from app.db import execute, fetch_all, fetch_one, get_db, update_columns
from app.schemas import SearchCreate, SearchUpdate, SkillCreate, UserSkillSet, UserUpdate

router = APIRouter(tags=["users"])


def _user_or_404(conn: Connection, user_id: int) -> dict:
    user = fetch_one(conn, "SELECT * FROM `User` WHERE user_id = :id", id=user_id)
    if not user:
        raise HTTPException(404, "User not found")
    return user


# Users ------------------------------------------------------------------------

@router.get("/users/{user_id}")
def get_user(user_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_user(user_id, me)
    return _user_or_404(conn, user_id)


@router.patch("/users/{user_id}")
def update_user(user_id: int, body: UserUpdate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    # The email links the profile to the Firebase account, so it can't be changed here.
    own_user(user_id, me)
    changes = body.changes()
    update_columns(conn, "User", "user_id", user_id, changes)
    return _user_or_404(conn, user_id)


# Co-op searches ---------------------------------------------------------------

SEARCH_WITH_COUNT = """
    SELECT cs.*, COUNT(a.application_id) AS application_count
    FROM `Coop Search` cs
    LEFT JOIN Applications a ON a.search_id = cs.search_id
"""


@router.get("/users/{user_id}/searches")
def list_searches(user_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_user(user_id, me)
    return fetch_all(conn, SEARCH_WITH_COUNT + """
        WHERE cs.user_id = :id
        GROUP BY cs.search_id
        ORDER BY cs.coop_number DESC, cs.search_id DESC
    """, id=user_id)


@router.post("/users/{user_id}/searches", status_code=201)
def create_search(user_id: int, body: SearchCreate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_user(user_id, me)
    result = execute(conn, """
        INSERT INTO `Coop Search`
            (user_id, coop_number, search_type, search_start_date, search_status, search_end_date)
        VALUES (:user_id, :coop_number, :search_type, :search_start_date, :search_status, :search_end_date)
    """, user_id=user_id, **body.model_dump())
    return fetch_one(conn, "SELECT * FROM `Coop Search` WHERE search_id = :id", id=result.lastrowid)


@router.patch("/searches/{search_id}")
def update_search(search_id: int, body: SearchUpdate, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_search(conn, search_id, me)
    update_columns(conn, "Coop Search", "search_id", search_id, body.changes())
    return fetch_one(conn, "SELECT * FROM `Coop Search` WHERE search_id = :id", id=search_id)


# Skills -----------------------------------------------------------------------

@router.get("/skills", tags=["skills"])
def list_skills(conn: Connection = Depends(get_db), _: dict = Depends(current_user)):
    return fetch_all(conn, "SELECT * FROM Skills ORDER BY skill_name")


@router.post("/skills", tags=["skills"])
def create_skill(body: SkillCreate, conn: Connection = Depends(get_db), _: dict = Depends(current_user)):
    # Skill names are unique; reuse the existing row if the name is already there.
    existing = fetch_one(conn, "SELECT * FROM Skills WHERE LOWER(skill_name) = LOWER(:name)", name=body.skill_name)
    if existing:
        return existing
    result = execute(conn, "INSERT INTO Skills (skill_name, skill_category) VALUES (:skill_name, :skill_category)",
                     **body.model_dump())
    return fetch_one(conn, "SELECT * FROM Skills WHERE skill_id = :id", id=result.lastrowid)


USER_SKILLS = """
    SELECT s.skill_id, s.skill_name, s.skill_category, us.user_id, us.proficiency_level, us.years_experience
    FROM `User Skills` us
    JOIN Skills s ON s.skill_id = us.skill_id
"""


@router.get("/users/{user_id}/skills", tags=["skills"])
def list_user_skills(user_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_user(user_id, me)
    return fetch_all(conn, USER_SKILLS + " WHERE us.user_id = :id ORDER BY s.skill_name", id=user_id)


@router.put("/users/{user_id}/skills/{skill_id}", tags=["skills"])
def set_user_skill(user_id: int, skill_id: int, body: UserSkillSet, conn: Connection = Depends(get_db),
                   me: dict = Depends(current_user)):
    own_user(user_id, me)
    if not fetch_one(conn, "SELECT skill_id FROM Skills WHERE skill_id = :id", id=skill_id):
        raise HTTPException(404, "Skill not found")
    changes = body.changes()
    # Upsert: insert the pair, or update only the fields that were sent.
    on_dup = ", ".join(f"{c} = VALUES({c})" for c in changes) or "user_id = user_id"
    execute(conn, f"""
        INSERT INTO `User Skills` (user_id, skill_id, proficiency_level, years_experience)
        VALUES (:user_id, :skill_id, :proficiency_level, :years_experience)
        ON DUPLICATE KEY UPDATE {on_dup}
    """, user_id=user_id, skill_id=skill_id,
            proficiency_level=changes.get("proficiency_level"), years_experience=changes.get("years_experience"))
    return fetch_one(conn, USER_SKILLS + " WHERE us.user_id = :u AND us.skill_id = :s", u=user_id, s=skill_id)


@router.delete("/users/{user_id}/skills/{skill_id}", tags=["skills"])
def remove_user_skill(user_id: int, skill_id: int, conn: Connection = Depends(get_db), me: dict = Depends(current_user)):
    own_user(user_id, me)
    execute(conn, "DELETE FROM `User Skills` WHERE user_id = :u AND skill_id = :s", u=user_id, s=skill_id)
    return {"ok": True}
