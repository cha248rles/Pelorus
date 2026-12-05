"""Run the ETL pipeline: job board APIs → standard records → MySQL.

    uv run python -m etl                         # every board in etl/sources.toml
    uv run python -m etl --source stripe ramp    # only these boards
    uv run python -m etl --dry-run --show 5      # extract + transform, print samples, write nothing
    uv run python -m etl --all-roles             # keep full-time roles too, not just internships/co-ops
    uv run python -m etl --include-international # keep postings outside the US
    uv run python -m etl --raw-dir raw/          # also save each board's raw JSON

Each board loads in its own transaction, so one failing board doesn't undo the others.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import httpx

from etl.extract import SOURCES_FILE, extract, load_sources, make_client
from etl.load import load
from etl.transform import PostingRecord, transform


def _skill_names() -> list[str]:
    from app.db import engine, fetch_all

    with engine.connect() as conn:
        return [r["skill_name"] for r in fetch_all(conn, "SELECT skill_name FROM Skills ORDER BY skill_name")]


def _print_sample(rec: PostingRecord) -> None:
    pay = "not listed" if rec.salary_unit == "unspecified" else f"{rec.salary_min:g}–{rec.salary_max:g} {rec.salary_unit}"
    print(f"    • {rec.job_title}")
    print(f"      {rec.location} · {rec.work_arrangement} · {rec.employment_type} · {rec.coop_type} · "
          f"{rec.job_duration} · pay {pay} · posted {rec.date_posted}")
    if rec.skills:
        print(f"      skills: {', '.join(f'{n}{"*" if r == "Required" else ""}' for n, r in rec.skills)}")
    print(f"      {rec.posting_url}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m etl", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sources", type=Path, default=SOURCES_FILE, help="TOML file listing job boards")
    parser.add_argument("--source", nargs="+", metavar="BOARD", help="only run these boards")
    parser.add_argument("--dry-run", action="store_true", help="don't write to the database")
    parser.add_argument("--show", type=int, default=0, metavar="N", help="print N sample records per board")
    parser.add_argument("--all-roles", action="store_true", help="keep all roles, not just internships/co-ops")
    parser.add_argument("--include-international", action="store_true", help="keep postings outside the US")
    parser.add_argument("--raw-dir", type=Path, help="save the raw API responses here")
    args = parser.parse_args(argv)

    sources = load_sources(args.sources)
    if args.source:
        wanted = {s.lower() for s in args.source}
        sources = [s for s in sources if s.board.lower() in wanted or s.company.lower() in wanted]
        if not sources:
            parser.error(f"no board in {args.sources} matches {', '.join(args.source)}")

    skill_names = _skill_names()
    totals = {"fetched": 0, "kept": 0, "inserted": 0, "updated": 0, "unchanged": 0, "failed": 0}
    started = time.monotonic()

    with make_client() as client:
        for source in sources:
            print(f"\n{source.company} ({source.label})")
            try:
                jobs = extract(source, client, args.raw_dir)
            except httpx.HTTPError as exc:
                print(f"  extract failed: {exc}")
                totals["failed"] += 1
                continue

            t = transform(source, jobs, skill_names, all_roles=args.all_roles,
                          include_international=args.include_international)
            totals["fetched"] += len(jobs)
            totals["kept"] += len(t.records)
            no_pay = sum(r.salary_unit == "unspecified" for r in t.records)
            print(f"  extracted {len(jobs)} · kept {len(t.records)} "
                  f"(skipped {t.skipped_role} other roles, {t.skipped_location} outside US"
                  f"{f', {t.skipped_invalid} malformed' if t.skipped_invalid else ''}"
                  f"{f', {t.duplicates} duplicates' if t.duplicates else ''}) · {no_pay} without pay info")
            for rec in t.records[: args.show]:
                _print_sample(rec)

            if args.dry_run or not t.records:
                continue
            from app.db import engine

            try:
                with engine.begin() as conn:
                    r = load(conn, source, t.records)
            except Exception as exc:  # report and move on to the next board
                print(f"  load failed, rolled back: {str(exc).splitlines()[0][:300]}")
                totals["failed"] += 1
                continue
            totals["inserted"] += r.inserted
            totals["updated"] += r.updated
            totals["unchanged"] += r.unchanged
            print(f"  loaded: {r.inserted} new · {r.updated} updated · {r.unchanged} unchanged")

    took = time.monotonic() - started
    print(f"\nDone in {took:.1f}s: {len(sources)} boards, {totals['fetched']} postings fetched, "
          f"{totals['kept']} internships/co-ops kept", end="")
    if args.dry_run:
        print(" (dry run, nothing written)")
    else:
        print(f", {totals['inserted']} new, {totals['updated']} updated, {totals['unchanged']} unchanged")
    if totals["failed"]:
        print(f"{totals['failed']} board(s) failed; see messages above.")
    return 1 if totals["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
