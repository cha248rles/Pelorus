"""Extract: download raw postings from each job board's public API.

Each fetcher returns the API's own JSON objects untouched; transform.py
turns them into one standard shape.
"""

from __future__ import annotations

import json
import time
import tomllib
from dataclasses import dataclass
from pathlib import Path

import httpx

SOURCES_FILE = Path(__file__).with_name("sources.toml")
USER_AGENT = "application-tracker-etl/0.1 (student project)"
PLATFORM_NAMES = {"greenhouse": "Greenhouse", "lever": "Lever", "ashby": "Ashby"}


@dataclass(frozen=True)
class Source:
    platform: str  # greenhouse | lever | ashby
    board: str  # the company's board token, e.g. "stripe"
    company: str
    industry: str
    website: str | None = None

    @property
    def label(self) -> str:
        return f"{self.platform}:{self.board}"


def load_sources(path: Path = SOURCES_FILE) -> list[Source]:
    data = tomllib.loads(path.read_text())
    sources = [Source(**s) for s in data.get("source", [])]
    for s in sources:
        if s.platform not in PLATFORM_NAMES:
            raise ValueError(f"{path}: unknown platform {s.platform!r} for board {s.board!r}")
    return sources


def _get_json(client: httpx.Client, url: str, params: dict | None = None, attempts: int = 3):
    """GET with a couple of retries for timeouts and 5xx/429 responses."""
    for attempt in range(1, attempts + 1):
        try:
            r = client.get(url, params=params)
            if r.status_code in (429, 500, 502, 503, 504) and attempt < attempts:
                time.sleep(2 * attempt)
                continue
            r.raise_for_status()
            return r.json()
        except (httpx.TimeoutException, httpx.TransportError):
            if attempt == attempts:
                raise
            time.sleep(2 * attempt)


def fetch_greenhouse(client: httpx.Client, board: str) -> list[dict]:
    # content=true includes the (HTML-escaped) job description.
    data = _get_json(client, f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs", {"content": "true"})
    return data.get("jobs", [])


def fetch_lever(client: httpx.Client, board: str) -> list[dict]:
    return _get_json(client, f"https://api.lever.co/v0/postings/{board}", {"mode": "json"})


def fetch_ashby(client: httpx.Client, board: str) -> list[dict]:
    data = _get_json(client, f"https://api.ashbyhq.com/posting-api/job-board/{board}",
                     {"includeCompensation": "true"})
    return [j for j in data.get("jobs", []) if j.get("isListed", True)]


FETCHERS = {"greenhouse": fetch_greenhouse, "lever": fetch_lever, "ashby": fetch_ashby}


def make_client() -> httpx.Client:
    return httpx.Client(timeout=httpx.Timeout(30.0), headers={"User-Agent": USER_AGENT}, follow_redirects=True)


def extract(source: Source, client: httpx.Client, raw_dir: Path | None = None) -> list[dict]:
    jobs = FETCHERS[source.platform](client, source.board)
    if raw_dir:
        raw_dir.mkdir(parents=True, exist_ok=True)
        (raw_dir / f"{source.platform}-{source.board}.json").write_text(json.dumps(jobs, indent=1))
    return jobs
