from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class DistrictCreate(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    code: str = Field(min_length=1, max_length=50)


class DistrictUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    code: Optional[str] = Field(default=None, min_length=1, max_length=50)


class DistrictOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    code: str
    created_at: datetime


class OfficerCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    email: EmailStr
    username: str = Field(min_length=3, max_length=30)
    password: Optional[str] = Field(default=None, min_length=8, max_length=128)
    district_id: Optional[str] = None
    badge_number: Optional[str] = Field(default=None, max_length=50)
    phone: Optional[str] = Field(default=None, max_length=50)


class OfficerUpdate(BaseModel):
    district_id: Optional[str] = None
    badge_number: Optional[str] = Field(default=None, max_length=50)
    phone: Optional[str] = Field(default=None, max_length=50)


class OfficerProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    district_id: Optional[str]
    district_name: Optional[str] = None
    badge_number: Optional[str]
    phone: Optional[str]


class UserAdminOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    email: str
    username: str
    role: str
    is_active: bool
    created_at: datetime
    district_id: Optional[str] = None
    district_name: Optional[str] = None
    badge_number: Optional[str] = None
    assigned_reports: int = 0


class UserStatusUpdate(BaseModel):
    is_active: bool


class UserRoleUpdate(BaseModel):
    role: str = Field(pattern="^(CITIZEN|OFFICER|ADMIN)$")


POI_CATEGORY_PATTERN = "^(HOSPITAL|SCHOOL|POLICE_POST|FIRE_STATION|MARKET|TRANSPORT|CULTURE|OTHER)$"


class PoiCreate(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    category: str = Field(default="OTHER", pattern=POI_CATEGORY_PATTERN)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    address: Optional[str] = Field(default=None, max_length=500)
    phone: Optional[str] = Field(default=None, max_length=50)
    description: Optional[str] = Field(default=None, max_length=2000)
    is_active: bool = True


class PoiUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    category: Optional[str] = Field(default=None, pattern=POI_CATEGORY_PATTERN)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    address: Optional[str] = Field(default=None, max_length=500)
    phone: Optional[str] = Field(default=None, max_length=50)
    description: Optional[str] = Field(default=None, max_length=2000)
    is_active: Optional[bool] = None


class PoiOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    category: str
    latitude: float
    longitude: float
    address: Optional[str] = None
    phone: Optional[str] = None
    description: Optional[str] = None
    is_active: bool
    created_at: datetime


class UserListOut(BaseModel):
    items: list[UserAdminOut]
    total: int
    page: int
    page_size: int


class OfficerCreateOut(BaseModel):
    user: UserAdminOut
    temp_password: Optional[str] = None  # returned ONCE when system-generated


class ResetPasswordOut(BaseModel):
    temp_password: str


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    actor_id: Optional[str]
    actor_name: Optional[str] = None
    action: str
    entity_type: Optional[str]
    entity_id: Optional[str]
    details: Optional[dict]
    ip_address: Optional[str]
    created_at: datetime


class AuditListOut(BaseModel):
    items: list[AuditLogOut]
    total: int
    page: int
    page_size: int


class AdminAnalyticsOut(BaseModel):
    total_citizens: int
    total_officers: int
    total_admins: int
    total_reports: int
    new_reports: int
    in_progress_reports: int
    resolved_reports: int
    reports_by_category: dict[str, int]
    reports_by_district: dict[str, int]
    reports_by_status: dict[str, int]
