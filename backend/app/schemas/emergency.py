from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

EmergencyKindLiteral = Literal["CITIZEN_SOS", "OFFICER_BACKUP"]
EmergencyStatusLiteral = Literal["CREATED", "SENT", "ACKNOWLEDGED", "CLOSED"]


class EmergencyCreate(BaseModel):
    description: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, max_length=50)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0)


class EmergencyEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    kind: str
    category: str | None = None
    description: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    accuracy: float | None = None
    status: str
    acknowledged_at: datetime | None = None
    closed_at: datetime | None = None
    created_at: datetime
    user_id: str
    user_name: str | None = None
    user_role: str | None = None
