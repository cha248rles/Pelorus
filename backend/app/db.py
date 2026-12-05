"""Database access: one connection pool, one transaction per request, and
small helpers for running raw SQL and turning rows into JSON-friendly dicts.

All queries in this app are plain SQL (via SQLAlchemy's text()), so what
runs against MySQL is exactly what you read in the routers.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from datetime import timedelta
from decimal import Decimal
from typing import Any

from dotenv import load_dotenv
from sqlalchemy import Connection, create_engine, text
from sqlalchemy.engine import URL

load_dotenv()


def database_url(database: str | None = None) -> URL:
    return URL.create(
        "mysql+pymysql",
        username=os.getenv("DB_USER", "tracker"),
        password=os.getenv("DB_PASSWORD", "trackerpassword"),
        host=os.getenv("DB_HOST", "127.0.0.1"),
        port=int(os.getenv("DB_PORT", "3307")),
        database=database or os.getenv("DB_NAME", "tracker"),
        query={"charset": "utf8mb4"},
    )


engine = create_engine(database_url(), pool_pre_ping=True, pool_recycle=3600)


def get_db() -> Iterator[Connection]:
    """FastAPI dependency: a connection inside a transaction.

    Commits when the request handler returns, rolls back if it raises, so a
    request that fails halfway (for example after inserting an application
    but before its status history) leaves nothing behind.
    """
    with engine.begin() as conn:
        yield conn


def _clean(value: Any) -> Any:
    # PyMySQL returns TIME columns as timedelta; the API uses "HH:MM:SS".
    if isinstance(value, timedelta):
        total = int(value.total_seconds())
        return f"{total // 3600:02d}:{total % 3600 // 60:02d}:{total % 60:02d}"
    # Keep DECIMAL money values exact, e.g. "25.00".
    if isinstance(value, Decimal):
        return str(value)
    return value


def to_dict(row: Any) -> dict[str, Any]:
    return {k: _clean(v) for k, v in row._mapping.items()}


def fetch_all(conn: Connection, sql: str, **params: Any) -> list[dict[str, Any]]:
    return [to_dict(r) for r in conn.execute(text(sql), params)]


def fetch_one(conn: Connection, sql: str, **params: Any) -> dict[str, Any] | None:
    r = conn.execute(text(sql), params).first()
    return to_dict(r) if r else None


def scalar(conn: Connection, sql: str, **params: Any) -> Any:
    return conn.execute(text(sql), params).scalar()


def execute(conn: Connection, sql: str, **params: Any):
    return conn.execute(text(sql), params)


def next_id(conn: Connection, table: str, column: str) -> int:
    """Next primary key for tables whose id is not AUTO_INCREMENT.

    Several tables in init/01-schema.sql (Applications, Company, Job Posting,
    Interviews, Application_Events, Platform) need the id supplied on INSERT.
    FOR UPDATE locks the end of the index for the rest of the transaction so
    two requests can't pick the same id. If the schema gains AUTO_INCREMENT,
    drop this and use the INSERT's lastrowid instead.
    """
    return scalar(conn, f"SELECT COALESCE(MAX(`{column}`), 0) + 1 FROM `{table}` FOR UPDATE")


def update_columns(conn: Connection, table: str, key: str, key_value: Any, changes: dict[str, Any]) -> None:
    """UPDATE only the given columns. Column names come from Pydantic models, never from user input."""
    if not changes:
        return
    assignments = ", ".join(f"`{col}` = :{col}" for col in changes)
    execute(conn, f"UPDATE `{table}` SET {assignments} WHERE `{key}` = :_key", **changes, _key=key_value)
