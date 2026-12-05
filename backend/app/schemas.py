"""Request bodies. Field names match the MySQL columns.

Vocabularies (statuses, types) mirror frontend/src/lib/constants.js.
`*Update` models have every field optional; only the fields a client sends
are written (model_dump(exclude_unset=True)).
"""

from __future__ import annotations

from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ApplicationStatus = Literal["Applied", "Online Assessment", "Interviewing", "Offer", "Rejected"]


class Body(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    def changes(self) -> dict:
        return self.model_dump(exclude_unset=True)


# Users and co-op searches ----------------------------------------------------

class UserUpdate(Body):
    first_name: str | None = Field(None, min_length=1, max_length=100)
    last_name: str | None = Field(None, min_length=1, max_length=100)
    major: str | None = Field(None, max_length=45)
    graduation_year: int | None = None
    degree_level: str | None = Field(None, max_length=45)
    school: str | None = Field(None, max_length=100)


class ProfileCreate(Body):
    """A new user's profile. The email comes from their Firebase account."""

    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    major: str | None = Field(None, max_length=45)
    graduation_year: int | None = Field(None, ge=1950, le=2100)
    degree_level: str | None = Field(None, max_length=45)
    school: str | None = Field(None, max_length=100)


class SearchCreate(Body):
    coop_number: int = Field(ge=1)
    search_type: str = Field(max_length=45)
    search_start_date: date
    search_status: str = Field(max_length=45)
    search_end_date: date | None = None


class SearchUpdate(Body):
    coop_number: int | None = Field(None, ge=1)
    search_type: str | None = Field(None, max_length=45)
    search_start_date: date | None = None
    search_status: str | None = Field(None, max_length=45)
    search_end_date: date | None = None


# Skills ----------------------------------------------------------------------

class SkillCreate(Body):
    skill_name: str = Field(min_length=1, max_length=45)
    skill_category: str | None = Field(None, max_length=45)


class UserSkillSet(Body):
    proficiency_level: str | None = Field(None, max_length=45)
    years_experience: Decimal | None = Field(None, ge=0, max_digits=4, decimal_places=1)


# Companies and postings --------------------------------------------------------

class CompanyCreate(Body):
    company_name: str = Field(min_length=1, max_length=100)
    industry: str = Field(min_length=1, max_length=45)
    company_website: str | None = Field(None, max_length=500)


class PostingSkill(Body):
    skill_id: int
    requirement_type: str = Field("Required", max_length=45)
    minimum_proficiency: str | None = Field(None, max_length=45)


class PostingCreate(Body):
    company_id: int
    platform_id: int
    job_title: str = Field(min_length=1, max_length=300)
    job_description: str = Field(min_length=1)
    date_posted: date
    location: str | None = Field(None, max_length=100)
    salary_min: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    salary_max: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    employment_type: str = Field(max_length=45)
    qualification: str | None = None
    posting_url: str = Field(min_length=1, max_length=500)
    salary_unit: str = Field(max_length=45)
    job_duration: str = Field(max_length=45)
    coop_type: str = Field(max_length=45)
    work_arrangement: str = Field(max_length=45)
    skills: list[PostingSkill] = []

    @model_validator(mode="after")
    def salary_range(self):
        if self.salary_min > self.salary_max:
            raise ValueError("salary_min must be ≤ salary_max")
        return self


# Applications and their child records -----------------------------------------

class ApplicationCreate(Body):
    search_id: int
    posting_id: int
    application_date: date
    application_status: ApplicationStatus = "Applied"


class ApplicationUpdate(Body):
    application_status: ApplicationStatus | None = None
    application_date: date | None = None


class InterviewCreate(Body):
    interview_date: date
    interview_time: time
    interview_notes: str | None = None
    interview_status: str | None = Field(None, max_length=45)
    interview_round: int | None = Field(None, ge=1)
    interview_type: str | None = Field(None, max_length=45)
    interview_result: str | None = Field(None, max_length=45)


class InterviewUpdate(Body):
    interview_date: date | None = None
    interview_time: time | None = None
    interview_notes: str | None = None
    interview_status: str | None = Field(None, max_length=45)
    interview_round: int | None = Field(None, ge=1)
    interview_type: str | None = Field(None, max_length=45)
    interview_result: str | None = Field(None, max_length=45)


class EventCreate(Body):
    event_type: str = Field(min_length=1, max_length=45)
    event_date: datetime | None = None
    event_status: str | None = Field(None, max_length=45)
    event_notes: str | None = None


class EventUpdate(Body):
    event_type: str | None = Field(None, min_length=1, max_length=45)
    event_date: datetime | None = None
    event_status: str | None = Field(None, max_length=45)
    event_notes: str | None = None


class OfferCreate(Body):
    offer_date: date
    decision_deadline: datetime
    start_date: date
    end_date: date
    offer_status: str | None = Field(None, max_length=45)
    offer_notes: str | None = None


class OfferUpdate(Body):
    offer_date: date | None = None
    decision_deadline: datetime | None = None
    start_date: date | None = None
    end_date: date | None = None
    offer_status: str | None = Field(None, max_length=45)
    offer_notes: str | None = None
