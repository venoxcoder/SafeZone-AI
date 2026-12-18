from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.models import AssessmentStatus


class MahallaContactIn(BaseModel):
    kind: str = Field(min_length=2, max_length=30)
    name: str = Field(min_length=1, max_length=255)
    title: Optional[str] = Field(default=None, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None, max_length=500)
    hours: Optional[str] = Field(default=None, max_length=255)
    is_verified: bool = True
    sort_order: int = 0


class MahallaContactUpdate(BaseModel):
    kind: Optional[str] = Field(default=None, min_length=2, max_length=30)
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    title: Optional[str] = Field(default=None, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None, max_length=500)
    hours: Optional[str] = Field(default=None, max_length=255)
    is_verified: Optional[bool] = None
    sort_order: Optional[int] = None


class MahallaContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    kind: str
    name: str
    title: Optional[str]
    phone: Optional[str]
    address: Optional[str]
    hours: Optional[str]
    is_verified: bool
    sort_order: int


class MahallaCreate(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    district_id: str
    region: Optional[str] = Field(default=None, max_length=255)
    geometry: Optional[dict[str, Any]] = None  # GeoJSON Polygon/MultiPolygon
    official_color: Optional[str] = Field(default=None, pattern="^(RED|YELLOW|GREEN)$")
    official_note: Optional[str] = Field(default=None, max_length=2000)


class MahallaUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    district_id: Optional[str] = None
    region: Optional[str] = Field(default=None, max_length=255)
    geometry: Optional[dict[str, Any]] = None
    official_color: Optional[str] = Field(default=None, pattern="^(RED|YELLOW|GREEN)$")
    official_note: Optional[str] = Field(default=None, max_length=2000)


class MahallaBrief(BaseModel):
    id: str
    name: str
    district_id: str
    district_name: Optional[str] = None
    region: Optional[str] = None
    official_color: Optional[str] = None
    has_boundary: bool = False


class LocateOut(BaseModel):
    lat: float
    lon: float
    mahalla: Optional[MahallaBrief] = None
    # 'matched' | 'no_boundary_data' | 'outside_known_mahallas'
    reason: str
    boundaries_available: bool


class AiAssessmentOut(BaseModel):
    score: int
    color: str
    confidence: str
    report_count: int
    factors: list[dict[str, Any]]


class OfficerAssessmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    mahalla_id: str
    officer_id: str
    officer_name: Optional[str] = None
    color: str
    explanation: str
    problems: list[Any]
    photo_urls: list[Any]
    status: str
    is_current: bool
    created_at: datetime


class AssessmentCreate(BaseModel):
    color: str = Field(pattern="^(RED|YELLOW|GREEN)$")
    explanation: str = Field(min_length=3, max_length=5000)
    problems: list[str] = Field(default_factory=list, max_length=50)
    photo_urls: list[str] = Field(default_factory=list, max_length=10)


class AssessmentReject(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=1000)


class MahallaDetailOut(BaseModel):
    id: str
    name: str
    district_id: str
    district_name: Optional[str] = None
    region: Optional[str] = None
    official_color: Optional[str] = None
    official_note: Optional[str] = None
    has_boundary: bool
    geometry: Optional[dict[str, Any]] = None
    ai_assessment: AiAssessmentOut
    current_assessment: Optional[OfficerAssessmentOut] = None
    contacts: list[MahallaContactOut] = []
    unresolved_reports: list[dict[str, Any]] = []
    territory_officer_id: Optional[str] = None
    territory_officer_name: Optional[str] = None


class MahallaListOut(BaseModel):
    items: list[MahallaBrief]
    total: int


class TerritoryOut(BaseModel):
    mahalla: MahallaBrief
    ai_assessment: AiAssessmentOut
    current_assessment: Optional[OfficerAssessmentOut] = None
    history: list[OfficerAssessmentOut] = []


class HomeMahallaUpdate(BaseModel):
    mahalla_id: Optional[str] = None
