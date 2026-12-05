"""The signed-in user: look up their profile, or create it on first sign-in."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Connection

from app.auth import NO_PROFILE, Identity, identity
from app.db import execute, fetch_one, get_db
from app.schemas import ProfileCreate

router = APIRouter(tags=["me"])


@router.get("/me")
def get_me(who: Identity = Depends(identity), conn: Connection = Depends(get_db)):
    """The signed-in user's profile. 404 means they still need to create one (POST /me)."""
    user = fetch_one(conn, "SELECT * FROM `User` WHERE email = :email", email=who.email)
    if not user:
        raise HTTPException(404, NO_PROFILE)
    return user


@router.post("/me", status_code=201)
def create_me(body: ProfileCreate, who: Identity = Depends(identity), conn: Connection = Depends(get_db)):
    if fetch_one(conn, "SELECT 1 FROM `User` WHERE email = :email", email=who.email):
        raise HTTPException(409, "This account already has a profile")
    result = execute(conn, """
        INSERT INTO `User` (first_name, last_name, email, major, graduation_year, degree_level, school)
        VALUES (:first_name, :last_name, :email, :major, :graduation_year, :degree_level, :school)
    """, email=who.email, **body.model_dump())
    return fetch_one(conn, "SELECT * FROM `User` WHERE user_id = :id", id=result.lastrowid)


@router.delete("/me")
def delete_me(who: Identity = Depends(identity), conn: Connection = Depends(get_db)):
    """Delete the signed-in user's profile and everything that belongs to it.

    Shared data (companies, postings, skills) stays. The frontend deletes the
    Firebase account itself afterwards. Several tables have no ON DELETE
    CASCADE, so children go first, all in this request's transaction.
    """
    user = fetch_one(conn, "SELECT user_id FROM `User` WHERE email = :email FOR UPDATE", email=who.email)
    if not user:
        raise HTTPException(404, NO_PROFILE)
    uid = user["user_id"]
    owned = """application_id IN (
        SELECT a.application_id FROM Applications a JOIN `Coop Search` cs ON cs.search_id = a.search_id
        WHERE cs.user_id = :u)"""
    for table in ("Interviews", "`Status History`", "Application_Events", "Offers"):
        execute(conn, f"DELETE FROM {table} WHERE {owned}", u=uid)
    execute(conn, "DELETE a FROM Applications a JOIN `Coop Search` cs ON cs.search_id = a.search_id "
                  "WHERE cs.user_id = :u", u=uid)
    for table in ("`Coop Search`", "`User Skills`", "`User`"):
        execute(conn, f"DELETE FROM {table} WHERE user_id = :u", u=uid)
    return {"ok": True}
