"""FastAPI entry point. Every route lives under /api (see frontend/API.md).

Run:  uv run fastapi dev app/main.py      → http://localhost:8000/docs
"""

import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError

from app.db import engine
from app.routers import analytics, applications, me, postings, users

app = FastAPI(
    title="Pelorus API",
    description="Track co-op and job applications from submission to offer.",
    version="0.1.0",
)

# The Vite dev server proxies /api, so CORS only matters if the frontend
# calls the API directly from another origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

for router in (me.router, users.router, postings.router, applications.router, analytics.router):
    app.include_router(router, prefix="/api")


# MySQL error codes → HTTP errors the frontend can show.
@app.exception_handler(IntegrityError)
async def integrity_error(_: Request, exc: IntegrityError):
    code = exc.orig.args[0] if exc.orig and exc.orig.args else None
    if code == 1062:
        return JSONResponse({"detail": "That already exists"}, status_code=409)
    if code in (1451, 1452):
        return JSONResponse({"detail": "That refers to a record that doesn't exist or is still in use"},
                            status_code=422)
    return JSONResponse({"detail": "The database rejected that change"}, status_code=422)


@app.exception_handler(OperationalError)
async def db_unavailable(_: Request, exc: OperationalError):
    code = exc.orig.args[0] if exc.orig and exc.orig.args else None
    if code == 1644:  # SIGNAL SQLSTATE '45000' from a validation trigger (init/03-routines.sql)
        return JSONResponse({"detail": exc.orig.args[1]}, status_code=422)
    return JSONResponse({"detail": "Can't reach the database. Is the MySQL container running?"}, status_code=503)


@app.get("/api/health", tags=["health"])
def health():
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return {"status": "ok"}
