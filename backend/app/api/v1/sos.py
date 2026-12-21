"""Emergency SOS + officer backup workflow.

INTERNAL PLATFORM WORKFLOW ONLY: creating an event records it in the SAFEZONE
dispatcher queue. It never contacts or claims to contact police, ambulance or
any external emergency service — those are exposed to users as tel: links.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import get_current_user, require_role
from app.core.rate_limit import is_rate_limited
from app.models import EmergencyEvent, EmergencyKind, EmergencyStatus, User
from app.schemas.emergency import EmergencyCreate, EmergencyEventOut
from app.services import audit_service

router = APIRouter()
officer_router = APIRouter()
admin_router = APIRouter()

_TRANSITIONS = {
    "send": (EmergencyStatus.CREATED, EmergencyStatus.SENT),
    "acknowledge": (EmergencyStatus.SENT, EmergencyStatus.ACKNOWLEDGED),
    "acknowledge_from_created": (EmergencyStatus.CREATED, EmergencyStatus.ACKNOWLEDGED),
    "close": (None, EmergencyStatus.CLOSED),  # any non-closed state
}


def _rate_limit_sos(user: User):
    limited, retry = is_rate_limited(
        f"sos:{user.id}", max_attempts=10, window_seconds=3600
    )
    if limited:
        raise HTTPException(status_code=429, detail=f"Too many emergency requests. Try again in {retry} seconds.")


def _create_event(
    db: Session,
    user: User,
    kind: EmergencyKind,
    payload: EmergencyCreate,
    request: Request,
) -> EmergencyEvent:
    _rate_limit_sos(user)
    event = EmergencyEvent(
        kind=kind,
        user_id=user.id,
        category=payload.category,
        description=payload.description,
        latitude=payload.latitude,
        longitude=payload.longitude,
        accuracy=payload.accuracy,
        status=EmergencyStatus.CREATED,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    audit_service.audit(
        db,
        actor_id=user.id,
        action="sos.created" if kind == EmergencyKind.CITIZEN_SOS else "officer.backup_requested",
        entity_type="emergency_event",
        entity_id=event.id,
        details={"kind": kind.value, "has_location": payload.latitude is not None},
        ip_address=request.client.host if request.client else None,
    )
    return event


@router.post("/events", response_model=EmergencyEventOut, status_code=status.HTTP_201_CREATED)
def create_sos(
    payload: EmergencyCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("CITIZEN")),
):
    return _create_event(db, current_user, EmergencyKind.CITIZEN_SOS, payload, request)


@router.get("/events/mine", response_model=list[EmergencyEventOut])
def my_events(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.execute(
        select(EmergencyEvent)
        .where(EmergencyEvent.user_id == current_user.id)
        .order_by(EmergencyEvent.created_at.desc())
        .limit(100)
    ).scalars().all()
    return rows


@router.get("/map-events")
def sos_map_events(
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ADMIN", "OFFICER")),
):
    """Geolocated SOS/backup events for the staff map layer.

    Returns operational fields only (kind, category, status, coords, time) —
    no citizen identity. Citizens get 403; the public never sees SOS markers.
    """
    rows = db.execute(
        select(EmergencyEvent)
        .where(EmergencyEvent.latitude.isnot(None), EmergencyEvent.longitude.isnot(None))
        .order_by(EmergencyEvent.created_at.desc())
        .limit(1000)
    ).scalars().all()
    return [
        {
            "id": e.id,
            "kind": e.kind.value,
            "category": e.category,
            "status": e.status.value,
            "latitude": e.latitude,
            "longitude": e.longitude,
            "accuracy": e.accuracy,
            "description": e.description,
            "created_at": e.created_at.isoformat() if e.created_at else None,
        }
        for e in rows
    ]


@officer_router.post("/backup", response_model=EmergencyEventOut, status_code=status.HTTP_201_CREATED)
def request_backup(
    payload: EmergencyCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("OFFICER")),
):
    return _create_event(db, current_user, EmergencyKind.OFFICER_BACKUP, payload, request)


def _get_event_or_404(db: Session, event_id: str) -> EmergencyEvent:
    event = db.get(EmergencyEvent, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Emergency event not found")
    return event


def _transition(
    db: Session,
    event: EmergencyEvent,
    actor: User,
    action: str,
    request: Request,
) -> EmergencyEvent:
    now = datetime.now(timezone.utc)
    if action == "send":
        if event.status != EmergencyStatus.CREATED:
            raise HTTPException(status_code=409, detail=f"Cannot send event in status {event.status.value}")
        event.status = EmergencyStatus.SENT
    elif action == "acknowledge":
        if event.status not in (EmergencyStatus.CREATED, EmergencyStatus.SENT):
            raise HTTPException(status_code=409, detail=f"Cannot acknowledge event in status {event.status.value}")
        event.status = EmergencyStatus.ACKNOWLEDGED
        event.acknowledged_by_id = actor.id
        event.acknowledged_at = now
    elif action == "close":
        if event.status == EmergencyStatus.CLOSED:
            raise HTTPException(status_code=409, detail="Event is already closed")
        event.status = EmergencyStatus.CLOSED
        event.closed_at = now
    else:
        raise HTTPException(status_code=400, detail="Unknown action")
    db.commit()
    db.refresh(event)
    audit_service.audit(
        db,
        actor_id=actor.id,
        action=f"sos.{action}",
        entity_type="emergency_event",
        entity_id=event.id,
        details={"from_status": event.status.value},
        ip_address=request.client.host if request.client else None,
    )
    return event


@admin_router.get("/emergency", response_model=list[EmergencyEventOut])
def list_emergency(
    kind: str | None = Query(default=None),
    event_status: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ADMIN")),
):
    qy = select(EmergencyEvent).order_by(EmergencyEvent.created_at.desc()).limit(500)
    if kind:
        try:
            qy = qy.where(EmergencyEvent.kind == EmergencyKind(kind))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid kind")
    if event_status:
        try:
            qy = qy.where(EmergencyEvent.status == EmergencyStatus(event_status))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid status")
    return db.execute(qy).scalars().all()


@admin_router.post("/emergency/{event_id}/{action}", response_model=EmergencyEventOut)
def dispatcher_action(
    event_id: str,
    action: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ADMIN")),
):
    if action not in ("send", "acknowledge", "close"):
        raise HTTPException(status_code=404, detail="Unknown action")
    event = _get_event_or_404(db, event_id)
    return _transition(db, event, current_user, action, request)
