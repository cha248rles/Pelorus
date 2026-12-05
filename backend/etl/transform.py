"""Transform: turn each board's JSON into one standard posting record that
fits the `Job Posting` table.

Every column in `Job Posting` is NOT NULL except location and qualification,
but job boards often leave things out. The rules below fill the gaps:

    pay not listed      -> salary_min = salary_max = 0, salary_unit = 'unspecified'
    duration not found  -> job_duration = 'Not specified'
    season not found    -> coop_type = 'Not specified'
    no description      -> job_description = the job title
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from html.parser import HTMLParser

from etl.extract import PLATFORM_NAMES, Source

UNSPECIFIED = "Not specified"
DESCRIPTION_LIMIT = 20_000
QUALIFICATION_LIMIT = 4_000


@dataclass
class PostingRecord:
    """One posting in the shape of the `Job Posting` table (+ company, platform and skills)."""

    company_name: str
    platform_name: str
    job_title: str
    job_description: str
    date_posted: date
    location: str | None
    salary_min: float
    salary_max: float
    salary_unit: str
    employment_type: str
    qualification: str | None
    posting_url: str
    job_duration: str
    coop_type: str
    work_arrangement: str
    is_us: bool = True
    skills: list[tuple[str, str]] = field(default_factory=list)  # (skill_name, Required|Preferred)


# HTML -> plain text ---------------------------------------------------------

class _TextExtractor(HTMLParser):
    BLOCK = {"p", "div", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "section", "table"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        elif tag == "li":
            self.parts.append("\n• ")
        elif tag == "br" or tag in self.BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
        elif tag in self.BLOCK or tag == "li":
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def html_to_text(raw: str | None) -> str:
    """HTML (possibly entity-escaped, as Greenhouse sends it) to readable text with bullets."""
    if not raw:
        return ""
    parser = _TextExtractor()
    parser.feed(html.unescape(raw) if "&lt;" in raw else raw)
    return tidy("".join(parser.parts))


# The schema's tables are utf8mb3, which can't store 4-byte characters such as emoji.
# Drop them (and any leftover spacing) until the tables move to utf8mb4.
_FOUR_BYTE = re.compile("[\U00010000-\U0010FFFF]\ufe0f?")


def mysql_safe(text: str | None) -> str | None:
    if text is None:
        return None
    return re.sub(r"[ \t]{2,}", " ", _FOUR_BYTE.sub("", text))


def tidy(text: str) -> str:
    text = mysql_safe(text.replace("\xa0", " "))
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]
    out: list[str] = []
    for line in lines:
        if line in ("", "•"):
            if out and out[-1] != "":
                out.append("")
        else:
            out.append(line)
    return "\n".join(out).strip()


# Filters --------------------------------------------------------------------

# \bintern\b doesn't match "International" or "Internal".
STUDENT_ROLE = re.compile(r"\b(intern|interns|internship|co-?op|coop|student|apprentice(ship)?)\b", re.I)
NOT_FOR_COLLEGE = re.compile(r"\bhigh school\b", re.I)


def is_student_role(title: str, employment_hint: str | None = None) -> bool:
    if NOT_FOR_COLLEGE.search(title):
        return False
    if employment_hint and re.search(r"intern", employment_hint, re.I):
        return True
    return bool(STUDENT_ROLE.search(title))


US_STATES = {
    "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA",
    "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK",
    "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC",
}
US_WORDS = re.compile(
    r"\b(United States|USA|U\.S\.|US|New York|San Francisco|Seattle|Boston|Chicago|Austin|Denver|Atlanta|"
    r"Los Angeles|Washington|Bay Area|Menlo Park|Palo Alto|Mountain View|Bellevue|Miami)\b")


def looks_us(location: str | None) -> bool:
    if not location:
        return False
    if any(code in US_STATES for code in re.findall(r",\s*([A-Z]{2})\b", location)):
        return True
    if US_WORDS.search(location):
        return True
    return location.strip().lower() in ("remote", "remote, remote")


# Field detection ------------------------------------------------------------

def employment_type(title: str, hint: str | None = None) -> str:
    if hint and re.search(r"intern", hint, re.I) and not re.search(r"co-?op|coop", title, re.I):
        return "Internship"
    if re.search(r"\bco-?op\b|\bcoop\b", title, re.I):
        return "Co-op"
    if re.search(r"intern", title, re.I):
        return "Internship"
    if re.search(r"part[- ]time", title, re.I):
        return "Part-time"
    return "Full-time"


SEASON = re.compile(r"\b(Spring|Summer|Fall|Autumn|Winter)\b(?:\s*(?:/|-|–|and|or)\s*(?:Spring|Summer|Fall|Autumn|Winter))?\s*'?(\d{2,4})?", re.I)


def coop_type(title: str, text: str) -> str:
    """Season the role starts in, preferring the title ("Summer 2027") over the description."""
    for source in (title, text[:3000]):
        m = SEASON.search(source)
        if m:
            season = m.group(1).capitalize()
            return "Fall" if season == "Autumn" else season
    return UNSPECIFIED


DURATION = re.compile(r"\b(\d{1,2})\s*(?:-|–|to)?\s*(?:\d{1,2}\s*)?[- ]?(week|month)s?\b", re.I)


def job_duration(text: str) -> str:
    for m in DURATION.finditer(text):
        n, unit = int(m.group(1)), m.group(2).lower()
        # Ignore things like "3 months of experience" by keeping typical internship lengths.
        if (unit == "week" and 8 <= n <= 16) or (unit == "month" and 3 <= n <= 8):
            return f"{n} {unit}s"
    return UNSPECIFIED


def work_arrangement(hint: str | None, location: str | None, text: str = "") -> str:
    blob = f"{hint or ''} {location or ''}".lower()
    if "hybrid" in blob:
        return "Hybrid"
    if "remote" in blob:
        return "Remote"
    if hint and re.search(r"on-?site|in[- ]office|in[- ]person", hint, re.I):
        return "On-site"
    if re.search(r"\bhybrid\b", text[:4000], re.I):
        return "Hybrid"
    return "On-site"


# Pay ------------------------------------------------------------------------

_NUM = r"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([kK])?"
PAY_RANGE = re.compile(rf"\$\s?{_NUM}\s*(?:USD\s*)?(?:-|–|—|to)\s*(?:USD\s*)?\$?\s?{_NUM}(?=(?P<tail>.{{0,40}}))", re.S)
PAY_SINGLE = re.compile(rf"\$\s?{_NUM}\s*(?:USD\s*)?(?:/|per|an|a)\s*(?P<unit>hour|hr|month|mo|year|yr|annum|week)", re.I)
UNIT_WORDS = (("hourly", r"hour|hr\b|hourly"), ("monthly", r"month|/mo\b|monthly"), ("yearly", r"year|yr\b|annual|annum"))
SANE = {"hourly": (8, 400), "monthly": (1_000, 50_000), "yearly": (15_000, 800_000)}


def _amount(num: str, k: str | None) -> float:
    v = float(num.replace(",", ""))
    return v * 1000 if k else v


def _unit_from_text(text: str) -> str | None:
    for unit, pattern in UNIT_WORDS:
        if re.search(pattern, text, re.I):
            return unit
    return None


def _guess_unit(value: float) -> str:
    return "hourly" if value < 400 else "monthly" if value < 25_000 else "yearly"


def parse_pay(text: str) -> tuple[float, float, str] | None:
    """Pay range from free text, e.g. "$24.65 - $29 per hour" or "$85,000–$110,000 USD".

    When several ranges are listed (pay zones), returns the lowest min and highest max
    among those in the most common unit.
    """
    found: list[tuple[float, float, str]] = []
    for m in PAY_RANGE.finditer(text):
        lo, hi = _amount(m.group(1), m.group(2)), _amount(m.group(3), m.group(4))
        unit = _unit_from_text(m.group("tail")) or _guess_unit(hi)
        found.append((min(lo, hi), max(lo, hi), unit))
    for m in PAY_SINGLE.finditer(text):
        v = _amount(m.group(1), m.group(2))
        unit = _unit_from_text(m.group("unit")) or "hourly"
        found.append((v, v, unit))
    found = [f for f in found if SANE[f[2]][0] <= f[0] <= f[1] <= SANE[f[2]][1]]
    if not found:
        return None
    units = [f[2] for f in found]
    unit = max(set(units), key=units.count)
    same = [f for f in found if f[2] == unit]
    return min(f[0] for f in same), max(f[1] for f in same), unit


INTERVALS = {"1 HOUR": "hourly", "1 MONTH": "monthly", "1 YEAR": "yearly", "1 WEEK": None,
             "per-hour-wage": "hourly", "per-month-salary": "monthly", "per-year-salary": "yearly"}


# Sections and skills -------------------------------------------------------------

QUAL_HEADING = re.compile(
    r"(qualification|requirement|what you('|’)?ll need|what you need|what you bring|what we('|’)?(re)? look(ing)? for|"
    r"who you are|about you|you (may|might) be a (good )?fit|you have|skills|must[- ]haves?|minimum|preferred|"
    r"we('|’)?d love|nice to have|bonus points|what we value|we require|le profil recherch)", re.I)


def _is_heading(line: str) -> bool:
    # "✅ You Have..." and "Requirements:" are headings; a line ending in a single period is a sentence.
    core = line.removesuffix("...").rstrip(":…")
    return bool(line) and not line.startswith("•") and len(line) <= 80 and not core.endswith(".")


def qualifications(text: str) -> str | None:
    """The requirements/qualifications part of a description, if it has one."""
    lines = text.splitlines()
    picked: list[str] = []
    capturing = False
    for line in lines:
        if _is_heading(line):
            if QUAL_HEADING.search(line):
                capturing = True
                picked.append(line)
                continue
            if capturing and picked and len(line) < 60 and not line.endswith((",", ";")):
                capturing = False
                continue
        if capturing and line:
            picked.append(line)
    result = "\n".join(picked).strip()
    return result[:QUALIFICATION_LIMIT] if len(result) > 20 else None


# Patterns for skill names that would otherwise over- or under-match.
SKILL_PATTERNS = {
    "C++": r"(?<![\w+])C\+\+(?![\w+])",
    "C#": r"(?<![\w#])C#(?![\w#])",
    # "Go" and "R" only count in a list of languages ("Python, Go, or R.").
    "Go": r"\bGolang\b|\bGo\b(?=\s*(?:,|/|and\b|or\b|\)|\.(?!\w)|programming|language))",
    "R": r"(?<![\w&/-])R(?=\s*(?:,|/|and\b|or\b|\)|\.(?!\w)|programming|language))(?![\w&])",
    "Node.js": r"\bNode(?:\.?js)?\b",
    "REST APIs": r"\bREST(?:ful)?\b",
    "Machine Learning": r"\bmachine learning\b|\bML\b",
    "Data Analysis": r"\bdata analy(?:sis|tics)\b",
    "Communication": r"\bcommunication skills?\b|\bcommunicat(?:e|or)\b",
    "Excel": r"\b(?:Microsoft |MS )?Excel\b(?! at| in)",
    "Agile": r"\bAgile\b|\bScrum\b",
    "AWS": r"\bAWS\b|\bAmazon Web Services\b",
    "Kubernetes": r"\bKubernetes\b|\bk8s\b",
}
CASE_SENSITIVE = {"Go", "R", "Excel", "Agile", "AWS", "REST APIs"}


def match_skills(text: str, qualification: str | None, skill_names: list[str]) -> list[tuple[str, str]]:
    """Skills from the master Skills table mentioned in the posting.

    A skill mentioned in the qualifications section is Required; anywhere else, Preferred.
    """
    found = []
    for name in skill_names:
        pattern = SKILL_PATTERNS.get(name, r"(?<![\w.])" + re.escape(name) + r"(?![\w])")
        flags = 0 if name in CASE_SENSITIVE else re.I
        if qualification and re.search(pattern, qualification, flags):
            found.append((name, "Required"))
        elif re.search(pattern, text, flags):
            found.append((name, "Preferred"))
    return found


# Per-platform mapping ---------------------------------------------------------------

def _date(value) -> date:
    if isinstance(value, (int, float)):  # Lever: epoch milliseconds
        return datetime.fromtimestamp(value / 1000, tz=timezone.utc).date()
    if isinstance(value, str) and value:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).date()
    return date.today()


def _clip(value: str | None, n: int) -> str | None:
    if value is None:
        return None
    value = mysql_safe(value).strip()
    return value if len(value) <= n else value[: n - 1].rstrip() + "…"


def from_greenhouse(job: dict) -> dict:
    text = html_to_text(job.get("content"))
    location = (job.get("location") or {}).get("name")
    return {
        "title": job["title"], "text": text, "location": location, "url": job["absolute_url"],
        "posted": job.get("first_published") or job.get("updated_at"), "employment_hint": None,
        "workplace": None, "pay": None, "is_us": looks_us(location),
    }


def from_lever(job: dict) -> dict:
    cats = job.get("categories") or {}
    parts = [job.get("descriptionPlain") or html_to_text(job.get("description"))]
    for lst in job.get("lists") or []:
        parts.append(lst.get("text", ""))
        parts.append(html_to_text(lst.get("content")))
    parts.append(job.get("additionalPlain") or html_to_text(job.get("additional")))
    text = tidy("\n".join(p for p in parts if p))
    pay = None
    sr = job.get("salaryRange")
    if sr and sr.get("currency", "USD") == "USD" and INTERVALS.get(sr.get("interval")):
        pay = (float(sr["min"]), float(sr["max"]), INTERVALS[sr["interval"]])
    location = cats.get("location") or ", ".join(cats.get("allLocations") or []) or None
    country = job.get("country")
    return {
        "title": job["text"], "text": text, "location": location, "url": job["hostedUrl"],
        "posted": job.get("createdAt"), "employment_hint": cats.get("commitment"),
        "workplace": job.get("workplaceType"), "pay": pay,
        "is_us": country == "US" if country else looks_us(location),
    }


def from_ashby(job: dict) -> dict:
    pay = None
    for comp in (job.get("compensation") or {}).get("summaryComponents") or []:
        unit = INTERVALS.get(comp.get("interval"))
        if comp.get("compensationType") == "Salary" and comp.get("currencyCode") == "USD" and unit \
                and comp.get("minValue") is not None:
            pay = (float(comp["minValue"]), float(comp.get("maxValue") or comp["minValue"]), unit)
            break
    country = (((job.get("address") or {}).get("postalAddress") or {}).get("addressCountry") or "")
    location = job.get("location")
    text = job.get("descriptionPlain") or html_to_text(job.get("descriptionHtml"))
    return {
        "title": job["title"].strip(), "text": tidy(text), "location": location, "url": job["jobUrl"],
        "posted": job.get("publishedAt"), "employment_hint": job.get("employmentType"),
        "workplace": job.get("workplaceType") or ("Remote" if job.get("isRemote") else None), "pay": pay,
        "is_us": country in ("USA", "US", "United States") or looks_us(location),
    }


MAPPERS = {"greenhouse": from_greenhouse, "lever": from_lever, "ashby": from_ashby}


@dataclass
class TransformResult:
    records: list[PostingRecord]
    skipped_role: int = 0
    skipped_location: int = 0
    skipped_invalid: int = 0
    duplicates: int = 0


def transform(source: Source, jobs: list[dict], skill_names: list[str], *,
              all_roles: bool = False, include_international: bool = False) -> TransformResult:
    result = TransformResult(records=[])
    seen: set[str] = set()
    for job in jobs:
        try:
            j = MAPPERS[source.platform](job)
        except (KeyError, TypeError, ValueError):
            result.skipped_invalid += 1
            continue
        title = re.sub(r"\s+", " ", j["title"]).strip()
        if not all_roles and not is_student_role(title, j["employment_hint"]):
            result.skipped_role += 1
            continue
        if not include_international and not j["is_us"]:
            result.skipped_location += 1
            continue
        if j["url"] in seen:
            result.duplicates += 1
            continue
        seen.add(j["url"])

        text = j["text"] or title
        qual = qualifications(text)
        pay = j["pay"] or parse_pay(text)
        lo, hi, unit = pay if pay else (0.0, 0.0, "unspecified")
        result.records.append(PostingRecord(
            company_name=source.company,
            platform_name=PLATFORM_NAMES[source.platform],
            job_title=_clip(title, 300),
            job_description=text[:DESCRIPTION_LIMIT],
            date_posted=_date(j["posted"]),
            location=_clip(j["location"], 100),
            salary_min=round(lo, 2), salary_max=round(hi, 2), salary_unit=unit,
            employment_type=employment_type(title, j["employment_hint"]),
            qualification=qual,
            posting_url=_clip(j["url"], 500),
            job_duration=job_duration(text),
            coop_type=coop_type(title, text),
            work_arrangement=work_arrangement(j["workplace"], j["location"], text),
            is_us=j["is_us"],
            skills=match_skills(text, qual, skill_names),
        ))
    return result
