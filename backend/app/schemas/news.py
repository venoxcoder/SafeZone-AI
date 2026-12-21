from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class NewsCreate(BaseModel):
    title: str = Field(min_length=3, max_length=500)
    description: Optional[str] = Field(default=None, max_length=5000)
    source_name: str = Field(min_length=2, max_length=255)
    source_url: Optional[str] = Field(default=None, max_length=1000)
    source_reliability: str = Field(default="MEDIUM", pattern="^(LOW|MEDIUM|HIGH)$")
    category: str = Field(default="OTHER", pattern="^(ROAD|FIRE|INFRASTRUCTURE|UNSAFE_AREA|PUBLIC_ORDER|NATURAL_DISASTER|OTHER)$")
    occurred_at: datetime
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    district_id: Optional[str] = Field(default=None, max_length=50)
    region_id: Optional[str] = Field(default=None, max_length=50)
    auto_verify: bool = False


class NewsUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=500)
    description: Optional[str] = Field(default=None, max_length=5000)
    source_name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    source_url: Optional[str] = Field(default=None, max_length=1000)
    source_reliability: Optional[str] = Field(default=None, pattern="^(LOW|MEDIUM|HIGH)$")
    category: Optional[str] = Field(default=None, pattern="^(ROAD|FIRE|INFRASTRUCTURE|UNSAFE_AREA|PUBLIC_ORDER|NATURAL_DISASTER|OTHER)$")
    occurred_at: Optional[datetime] = None
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    district_id: Optional[str] = Field(default=None, max_length=50)
    region_id: Optional[str] = Field(default=None, max_length=50)


class NewsReject(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=500)


class NewsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    description: Optional[str] = None
    source_name: str
    source_url: Optional[str] = None
    source_reliability: str
    category: str
    occurred_at: datetime
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    district_id: Optional[str] = None
    district_name: Optional[str] = None
    region_id: Optional[str] = None
    status: str
    ai_is_safety: Optional[bool] = None
    ai_category: Optional[str] = None
    ai_confidence: Optional[float] = None
    ai_summary: Optional[str] = None
    verified_by_id: Optional[str] = None
    verified_at: Optional[datetime] = None
    reject_reason: Optional[str] = None
    false_reason: Optional[str] = None
    source_type: str = "EXTERNAL"
    author_id: Optional[str] = None
    author_role: Optional[str] = None
    photos: list = []
    created_at: datetime


class NewsPublicOut(BaseModel):
    """Public-safe projection for citizens: no admin internals."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    category: str
    occurred_at: datetime
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    district_id: Optional[str] = None
    district_name: Optional[str] = None
    region_id: Optional[str] = None
    source_name: str
