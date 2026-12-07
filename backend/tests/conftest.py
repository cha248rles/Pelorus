"""Tests run against a throwaway database (pelorus_test by default) built
from init/01-schema.sql, filled by the seed script, then given the triggers and
procedures in init/03-routines.sql (the same order as the MySQL container). The
real `pelorus` database is never touched. Needs the MySQL container to be running.
"""

import os
from pathlib import Path

import pymysql
import pytest
from pymysql.constants import CLIENT

TEST_DB = os.environ.setdefault("TEST_DB_NAME", "pelorus_test")
os.environ["DB_NAME"] = TEST_DB  # must be set before app.db is imported

from fastapi.testclient import TestClient  # noqa: E402

INIT = Path(__file__).resolve().parents[2] / "init"
SCHEMA = INIT / "01-schema.sql"
ROUTINES = INIT / "03-routines.sql"


def _root_connection():
    return pymysql.connect(
        host=os.getenv("DB_HOST", "127.0.0.1"),
        port=int(os.getenv("DB_PORT", "3307")),
        user="root",
        password=os.getenv("MYSQL_ROOT_PASSWORD", "rootpassword"),
        client_flag=CLIENT.MULTI_STATEMENTS,
        autocommit=True,
    )


def _build_test_database():
    # The dump starts with CREATE DATABASE `pelorus` / USE `pelorus`; point it at the test DB instead.
    sql = SCHEMA.read_text().replace("`pelorus`", f"`{TEST_DB}`")
    conn = _root_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS `{TEST_DB}`")
            cur.execute(sql)
            while cur.nextset():
                pass
            cur.execute(f"GRANT ALL PRIVILEGES ON `{TEST_DB}`.* TO '{os.getenv('DB_USER', 'pelorus')}'@'%'")
    finally:
        conn.close()


def _statements(sql: str):
    """Split a script that uses the mysql client's DELIMITER command into statements."""
    delimiter, current = ";", []
    for line in sql.splitlines():
        if line.strip().upper().startswith("DELIMITER "):
            delimiter = line.split()[1]
            continue
        current.append(line)
        if line.rstrip().endswith(delimiter):
            statement = "\n".join(current).rstrip()[: -len(delimiter)].strip()
            current = []
            if statement and not all(l.strip().startswith("--") or not l.strip() for l in statement.splitlines()):
                yield statement


def _load_routines():
    sql = ROUTINES.read_text().replace("`pelorus`", f"`{TEST_DB}`")
    conn = _root_connection()
    try:
        with conn.cursor() as cur:
            for statement in _statements(sql):
                cur.execute(statement)
    finally:
        conn.close()


@pytest.fixture(scope="session", autouse=True)
def database():
    _build_test_database()
    from datetime import date

    from app.db import engine
    from app.seed import Generator, insert_all

    with engine.begin() as conn:
        insert_all(conn, Generator(date.today()).build())
    _load_routines()  # after the seed, which brings its own status history
    yield
    engine.dispose()


def _fake_identity():
    """Stand-in for Firebase in tests: the bearer token is just the user's email.
    "unverified:<email>" acts like an account whose email isn't verified yet."""
    from fastapi import Depends, HTTPException

    from app.auth import Identity, _bearer

    def identity(creds=Depends(_bearer)):
        if creds is None:
            raise HTTPException(401, "Sign in first")
        token = creds.credentials
        if token.startswith("unverified:"):
            raise HTTPException(403, "Verify your email address first")
        return Identity(uid=f"uid-{token}", email=token.lower())

    return identity


def auth(email: str) -> dict:
    return {"Authorization": f"Bearer {email}"}


@pytest.fixture(scope="session")
def user1_email(database):
    from app.db import engine, scalar

    with engine.connect() as conn:
        return scalar(conn, "SELECT email FROM `User` WHERE user_id = 1")


@pytest.fixture(scope="session")
def app(database):
    from app.auth import identity
    from app.main import app

    app.dependency_overrides[identity] = _fake_identity()
    yield app
    app.dependency_overrides.clear()


@pytest.fixture(scope="session")
def client(app, user1_email):
    """Signed in as user 1, the sample student."""
    with TestClient(app, headers=auth(user1_email)) as c:
        yield c


@pytest.fixture(scope="session")
def anon(app):
    """Not signed in."""
    with TestClient(app) as c:
        yield c
