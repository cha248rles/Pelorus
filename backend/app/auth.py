"""Sign-in with Firebase Authentication.

Firebase handles accounts, passwords, Google sign-in, password resets and
email verification. The frontend signs in with the Firebase SDK and sends
the user's Firebase ID token with every request:

    Authorization: Bearer <id token>

This module verifies that token and finds the matching row in `User` by
email. The schema has no column for a Firebase uid, but `User.email` is
unique, and Firebase allows one account per email, so the verified email
links the two. Only verified emails are accepted, so nobody can claim
someone else's profile by signing up with their address.

The ownership helpers (own_search, own_application, ...) make sure a user
only reads and changes their own data. Records that belong to someone else
answer 404, the same as records that don't exist.

Settings (backend/.env):
    FIREBASE_PROJECT_ID           the Firebase project, e.g. application-tracker-1a2b3
    FIREBASE_AUTH_EMULATOR_HOST   127.0.0.1:9099 to use the local Auth emulator.
                                  The emulator's tokens aren't signed, so it is
                                  only allowed with a demo-* project id.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache

import firebase_admin
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials
from google.auth.credentials import AnonymousCredentials
from sqlalchemy import Connection

from app.db import fetch_one, get_db  # app.db also loads backend/.env

NO_PROFILE = "No profile for this account yet"


class _NoCredentials(credentials.Base):
    """Checking ID tokens only needs Google's public keys, so no service account
    (or gcloud login) is required. Calls that need admin rights would fail."""

    def get_credential(self):
        return AnonymousCredentials()


@dataclass(frozen=True)
class Identity:
    """Who the verified token belongs to."""

    uid: str
    email: str
    name: str | None = None


@lru_cache(maxsize=1)
def firebase_app() -> firebase_admin.App:
    project = os.getenv("FIREBASE_PROJECT_ID")
    if not project:
        raise RuntimeError("FIREBASE_PROJECT_ID is not set. See backend/README.md, section Sign-in.")
    if os.getenv("FIREBASE_AUTH_EMULATOR_HOST") and not project.startswith("demo-"):
        # Emulator tokens are unsigned; never accept them for a real project.
        raise RuntimeError("FIREBASE_AUTH_EMULATOR_HOST is only allowed with a demo-* FIREBASE_PROJECT_ID.")
    return firebase_admin.initialize_app(_NoCredentials(), options={"projectId": project},
                                         name="application-tracker")


def verify_token(token: str) -> Identity:
    try:
        app = firebase_app()
    except RuntimeError as exc:  # missing or unsafe settings: say so instead of a bare 500
        raise HTTPException(500, f"Sign-in isn't configured on the server: {exc}")
    try:
        claims = firebase_auth.verify_id_token(token, app=app, clock_skew_seconds=10)
    except firebase_auth.ExpiredIdTokenError:
        raise HTTPException(401, "Your session expired. Sign in again.", headers={"WWW-Authenticate": "Bearer"})
    except (firebase_auth.InvalidIdTokenError, ValueError):
        raise HTTPException(401, "Invalid sign-in token", headers={"WWW-Authenticate": "Bearer"})
    except firebase_auth.CertificateFetchError:
        raise HTTPException(503, "Can't reach Firebase to check your sign-in. Try again.")

    email = claims.get("email")
    if not email:
        raise HTTPException(403, "This account has no email address")
    if not claims.get("email_verified"):
        raise HTTPException(403, "Verify your email address first")
    return Identity(uid=claims["uid"], email=email.lower(), name=claims.get("name"))


_bearer = HTTPBearer(auto_error=False, description="Firebase ID token")


def identity(creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> Identity:
    """The signed-in Firebase account (may not have a profile row yet)."""
    if creds is None:
        raise HTTPException(401, "Sign in first", headers={"WWW-Authenticate": "Bearer"})
    return verify_token(creds.credentials)


def current_user(who: Identity = Depends(identity), conn: Connection = Depends(get_db)) -> dict:
    """The signed-in user's `User` row."""
    user = fetch_one(conn, "SELECT * FROM `User` WHERE email = :email", email=who.email)
    if not user:
        raise HTTPException(403, NO_PROFILE)
    return user


# Ownership checks ---------------------------------------------------------------

def own_user(user_id: int, me: dict) -> None:
    if user_id != me["user_id"]:
        raise HTTPException(403, "You can only access your own account")


def own_search(conn: Connection, search_id: int, me: dict) -> None:
    if not fetch_one(conn, "SELECT 1 FROM `Coop Search` WHERE search_id = :s AND user_id = :u",
                     s=search_id, u=me["user_id"]):
        raise HTTPException(404, "Search not found")


def own_application(conn: Connection, application_id: int, me: dict, lock: bool = False) -> None:
    if not fetch_one(conn, f"""
        SELECT 1 FROM Applications a JOIN `Coop Search` cs ON cs.search_id = a.search_id
        WHERE a.application_id = :a AND cs.user_id = :u {"FOR UPDATE" if lock else ""}
    """, a=application_id, u=me["user_id"]):
        raise HTTPException(404, "Application not found")


def own_child(conn: Connection, table: str, key: str, row_id: int, me: dict, noun: str) -> None:
    """For Interviews, Application_Events and Offers, which hang off an application."""
    if not fetch_one(conn, f"""
        SELECT 1 FROM {table} t
        JOIN Applications a ON a.application_id = t.application_id
        JOIN `Coop Search` cs ON cs.search_id = a.search_id
        WHERE t.{key} = :id AND cs.user_id = :u
    """, id=row_id, u=me["user_id"]):
        raise HTTPException(404, f"{noun} not found")
