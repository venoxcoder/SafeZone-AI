from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field

from app.models import Priority, ReportCategory, ReportStatus


class ReportCreateJSON(BaseModel):
    """JSON variant (used when photos are uploaded separately or absent)."""

    category: ReportCategory = ReportCategory.OTHER
    description: str = Field(min_length=10, max_length=5000)
    location_text: Optional[str] = Field(default=None, max_length=500)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    district_id: Optional[str] = None
    mahalla_id: Optional[str] = None


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    report_number: str
    category: str
    ai_category: Optional[str] = None
    description: str
    location_text: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    photo_urls: list[str]
    status: str
    priority: str
    ai_priority: Optional[str] = None
    district_id: Optional[str] = None
    district_name: Optional[str] = None
    mahalla_id: Optional[str] = None
    mahalla_name: Optional[str] = None
    citizen_id: str
    citizen_name: Optional[str] = None
    assigned_officer_id: Optional[str] = None
    assigned_officer_name: Optional[str] = None
    resolution: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime] = None


class ReportDetailOut(ReportOut):
    notes: list["NoteOut"] = []
    history: list["HistoryOut"] = []
    assignments: list["AssignmentOut"] = []


class NoteCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    body: str
    author_id: str
    author_name: Optional[str] = None
    created_at: datetime


class HistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    old_status: Optional[str]
    new_status: str
    changed_by_id: Optional[str] = None
    changed_by_name: Optional[str] = None
    note: Optional[str] = None
    created_at: datetime


class AssignmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    officer_id: str
    officer_name: Optional[str] = None
    assigned_by_id: Optional[str] = None
    assigned_by_name: Optional[str] = None
    created_at: datetime


class OfficerUpdateReport(BaseModel):
    status: Optional[ReportStatus] = None
    resolution: Optional[str] = Field(default=None, max_length=5000)
    note: Optional[str] = Field(default=None, max_length=2000)


class AdminAssignReport(BaseModel):
    officer_id: str


class ReportListOut(BaseModel):
    items: list[ReportOut]
    total: int
    page: int
    page_size: int
