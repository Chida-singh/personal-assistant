import calendar as py_calendar
import os
from datetime import datetime as dt, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlmodel import Session, select

from ..core.database import get_session
from ..core.models import Event

router = APIRouter(prefix="/api/calendar", tags=["calendar"])

SCOPES = ["https://www.googleapis.com/auth/calendar"]
TOKEN_PATH = Path(__file__).resolve().parent.parent.parent / "token.json"
IST = timezone(timedelta(hours=5, minutes=30), name="IST")
IST_TZ_NAME = "Asia/Kolkata"

_RRULE_MAP = {
    "daily": ["RRULE:FREQ=DAILY"],
    "weekly": ["RRULE:FREQ=WEEKLY"],
    "monthly": ["RRULE:FREQ=MONTHLY"],
}

_LOCAL_REPEAT_COUNTS = {
    "daily": 30,
    "weekly": 12,
    "monthly": 12,
}


class EventCheck(BaseModel):
    date: str  # YYYY-MM-DD


class EventCreate(BaseModel):
    title: str
    datetime: str
    end_datetime: Optional[str] = ""
    recurrence: Optional[str] = ""  # "", "daily", "weekly", "monthly"


class EventUpdate(BaseModel):
    title: str
    start_datetime: str
    end_datetime: Optional[str] = ""
    recurrence: Optional[str] = ""


def _add_months(source: dt, months: int) -> dt:
    month_idx = source.month - 1 + months
    year = source.year + month_idx // 12
    month = month_idx % 12 + 1
    day = min(source.day, py_calendar.monthrange(year, month)[1])
    return source.replace(year=year, month=month, day=day)


def _get_google_service():
    client_id = os.getenv("GOOGLE_CLIENT_ID")
    client_secret = os.getenv("GOOGLE_CLIENT_SECRET")
    if not client_id or not client_secret:
        return None

    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build

        # 1. Prefer headless refresh token from .env (ideal for cloud VMs)
        env_refresh_token = os.getenv("GOOGLE_REFRESH_TOKEN", "").strip()
        if env_refresh_token:
            creds = Credentials(
                token=None,
                refresh_token=env_refresh_token,
                token_uri="https://oauth2.googleapis.com/token",
                client_id=client_id,
                client_secret=client_secret,
                scopes=SCOPES,
            )
            creds.refresh(Request())
            if creds.valid:
                return build("calendar", "v3", credentials=creds)

        # 2. Fallback to token.json
        if not TOKEN_PATH.exists():
            return None

        creds = Credentials.from_authorized_user_file(str(TOKEN_PATH), SCOPES)
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
            TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")
        if creds and creds.valid:
            return build("calendar", "v3", credentials=creds)
    except Exception:
        return None
    return None


def _normalize_google_item(item: dict) -> dict:
    start_info = item.get("start", {})
    end_info = item.get("end", {})
    return {
        "id": item.get("id"),
        "title": item.get("summary", "Untitled Event"),
        "start": start_info.get("dateTime", start_info.get("date", "")),
        "end": end_info.get("dateTime", end_info.get("date", "")),
        "description": item.get("description", ""),
        "source": "google",
        "recurring": bool(item.get("recurringEventId") or item.get("recurrence")),
    }


def _fetch_range(start_date: dt, end_date: dt, session: Session) -> list[dict]:
    svc = _get_google_service()
    if svc:
        try:
            items = svc.events().list(
                calendarId="primary",
                timeMin=start_date.isoformat(),
                timeMax=end_date.isoformat(),
                singleEvents=True,
                orderBy="startTime",
                timeZone=IST_TZ_NAME,
            ).execute().get("items", [])
            return [_normalize_google_item(item) for item in items]
        except Exception:
            pass

    start_str = start_date.strftime("%Y-%m-%d")
    end_str = end_date.strftime("%Y-%m-%d")
    local_events = session.exec(
        select(Event).where(Event.start_datetime >= start_str, Event.start_datetime < end_str)
    ).all()
    return [
        {
            "id": ev.id,
            "title": ev.title,
            "start": ev.start_datetime,
            "end": ev.end_datetime or "",
            "description": ev.description or "",
            "source": "local",
            "recurring": False,
        }
        for ev in local_events
    ]


@router.post("/check")
def check_calendar(req: EventCheck, session: Session = Depends(get_session)):
    svc = _get_google_service()
    if svc:
        try:
            target = dt.fromisoformat(req.date).date()
            start = dt.combine(target, dt.min.time(), tzinfo=IST)
            end = start + timedelta(days=1)
            items = svc.events().list(
                calendarId="primary",
                timeMin=start.isoformat(),
                timeMax=end.isoformat(),
                singleEvents=True,
                orderBy="startTime",
                timeZone=IST_TZ_NAME,
            ).execute().get("items", [])
            lines = [f"You have {len(items)} event(s) on {req.date}:"]
            for item in items[:5]:
                summary = item.get("summary", "Untitled event")
                lines.append(f"  - {summary}")
            return {"message": "\n".join(lines)}
        except Exception:
            pass

    events = session.exec(select(Event).where(Event.start_datetime.startswith(req.date))).all()
    if not events:
        return {"message": f"You have no events on {req.date}."}
    lines = [f"You have {len(events)} event(s) on {req.date}:"]
    for ev in events:
        lines.append(f"  - {ev.title} at {ev.start_datetime}")
    return {"message": "\n".join(lines)}


@router.get("/month")
def get_calendar_month(year: int, month: int, session: Session = Depends(get_session)):
    start_date = dt(year, month, 1, tzinfo=IST)
    end_date = dt(year + 1, 1, 1, tzinfo=IST) if month == 12 else dt(year, month + 1, 1, tzinfo=IST)
    return {"events": _fetch_range(start_date, end_date, session)}


@router.get("/range")
def get_calendar_range(
    start: str = Query(..., description="YYYY-MM-DD inclusive"),
    end: str = Query(..., description="YYYY-MM-DD exclusive"),
    session: Session = Depends(get_session),
):
    start_date = dt.fromisoformat(start).replace(tzinfo=IST)
    end_date = dt.fromisoformat(end).replace(tzinfo=IST)
    return {"events": _fetch_range(start_date, end_date, session)}


@router.post("/create")
def create_calendar_event(event: EventCreate, session: Session = Depends(get_session)):
    rec = (event.recurrence or "").strip().lower()
    if rec not in _RRULE_MAP:
        rec = ""

    svc = _get_google_service()
    if svc:
        try:
            start_dt = dt.fromisoformat(event.datetime)
            if start_dt.tzinfo is None:
                start_dt = start_dt.replace(tzinfo=IST)
            else:
                start_dt = start_dt.astimezone(IST)

            if event.end_datetime:
                end_dt = dt.fromisoformat(event.end_datetime)
                if end_dt.tzinfo is None:
                    end_dt = end_dt.replace(tzinfo=IST)
                else:
                    end_dt = end_dt.astimezone(IST)
            else:
                end_dt = start_dt + timedelta(hours=1)

            body = {
                "summary": event.title,
                "start": {"dateTime": start_dt.isoformat(), "timeZone": IST_TZ_NAME},
                "end": {"dateTime": end_dt.isoformat(), "timeZone": IST_TZ_NAME},
            }
            if rec:
                body["recurrence"] = _RRULE_MAP[rec]

            created = svc.events().insert(calendarId="primary", body=body).execute()
            return {"message": f"Created Google Calendar event '{event.title}'.", "id": created.get("id")}
        except Exception:
            pass

    # Local SQLite fallback (expand recurring occurrences without altering table schema)
    base_start = dt.fromisoformat(event.datetime)
    base_end = dt.fromisoformat(event.end_datetime) if event.end_datetime else (base_start + timedelta(hours=1))
    duration = base_end - base_start
    count = _LOCAL_REPEAT_COUNTS.get(rec, 1)

    first_id = None
    for i in range(count):
        if rec == "daily":
            occ_start = base_start + timedelta(days=i)
        elif rec == "weekly":
            occ_start = base_start + timedelta(weeks=i)
        elif rec == "monthly":
            occ_start = _add_months(base_start, i)
        else:
            occ_start = base_start

        occ_end = occ_start + duration
        new_event = Event(
            title=event.title,
            start_datetime=occ_start.strftime("%Y-%m-%dT%H:%M:%S"),
            end_datetime=occ_end.strftime("%Y-%m-%dT%H:%M:%S"),
        )
        session.add(new_event)
        session.commit()
        session.refresh(new_event)
        if first_id is None:
            first_id = new_event.id

    label = f" ({rec})" if rec else ""
    return {"message": f"Created local event '{event.title}'{label}.", "id": first_id}


@router.put("/update/{event_id}")
def update_calendar_event(event_id: str, event: EventUpdate, session: Session = Depends(get_session)):
    svc = _get_google_service()
    if svc:
        try:
            body = {"summary": event.title}
            if event.start_datetime:
                start_dt = dt.fromisoformat(event.start_datetime)
                if start_dt.tzinfo is None:
                    start_dt = start_dt.replace(tzinfo=IST)
                body["start"] = {"dateTime": start_dt.isoformat(), "timeZone": IST_TZ_NAME}
            if event.end_datetime:
                end_dt = dt.fromisoformat(event.end_datetime)
                if end_dt.tzinfo is None:
                    end_dt = end_dt.replace(tzinfo=IST)
                body["end"] = {"dateTime": end_dt.isoformat(), "timeZone": IST_TZ_NAME}
            svc.events().patch(
                calendarId="primary",
                eventId=event_id,
                body=body,
            ).execute()
            return {"message": "Event updated in Google Calendar."}
        except Exception:
            pass

    local_ev = session.exec(select(Event).where(Event.id == event_id)).first()
    if local_ev:
        local_ev.title = event.title
        local_ev.start_datetime = event.start_datetime
        local_ev.end_datetime = event.end_datetime
        session.add(local_ev)
        session.commit()
        return {"message": "Event updated locally."}
    return {"message": "Event updated."}


@router.delete("/delete/{event_id}")
def delete_calendar_event(event_id: str, session: Session = Depends(get_session)):
    svc = _get_google_service()
    if svc:
        try:
            svc.events().delete(calendarId="primary", eventId=event_id).execute()
            return {"message": "Event deleted from Google Calendar."}
        except Exception:
            pass

    local_ev = session.exec(select(Event).where(Event.id == event_id)).first()
    if local_ev:
        session.delete(local_ev)
        session.commit()
        return {"message": "Event deleted."}
    return {"message": "Event deleted."}
