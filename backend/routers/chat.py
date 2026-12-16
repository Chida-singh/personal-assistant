import json
import re
from datetime import date, datetime as dt, timedelta

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlmodel import Session, select

from ..core.database import get_session
from ..core.llm import call_llm
from ..core.models import Event, Habit, HabitLog, Note, Todo
from .calendar import IST, IST_TZ_NAME, _get_google_service

router = APIRouter(prefix="/api/chat", tags=["chat"])


class ChatRequest(BaseModel):
    message: str
    history: list[dict] = []


def _find_todo(session: Session, task_query: str):
    q = task_query.strip().lower()
    todos = session.exec(select(Todo)).all()
    for t in todos:
        if t.task.strip().lower() == q:
            return t
    for t in todos:
        if q and q in t.task.strip().lower():
            return t
    return None


def _route_intent(raw_output: str, session: Session) -> str:
    clean = re.sub(r"<think>.*?</think>", "", raw_output, flags=re.DOTALL | re.IGNORECASE)
    clean = re.sub(r"```(?:json)?\s*", "", clean, flags=re.IGNORECASE).replace("```", "").strip()
    if not clean.startswith("{"):
        match = re.search(r"\{.*\}", clean, flags=re.DOTALL)
        if match:
            clean = match.group(0)

    try:
        payload = json.loads(clean)
    except Exception:
        return clean or raw_output

    intent = payload.get("intent")
    params = payload.get("parameters", {})

    if intent == "general_chat":
        return str(params.get("message", "How can I help you today?"))

    elif intent == "add_todo":
        task = str(params.get("task", "")).strip()
        if not task:
            return "Please specify a task to add."
        priority = str(params.get("priority", "medium")).lower()
        if priority not in ("high", "medium", "low"):
            priority = "medium"
        session.add(Todo(task=task, priority=priority, done=False))
        session.commit()
        return f"Added '{task}' ({priority}) to your tasks."

    elif intent == "complete_todo":
        task = str(params.get("task", "")).strip()
        todo = _find_todo(session, task)
        if todo:
            todo.done = True
            session.add(todo)
            session.commit()
            return f"Marked '{todo.task}' as completed."
        return f"Could not find task '{task}'."

    elif intent == "delete_todo":
        task = str(params.get("task", "")).strip()
        todo = _find_todo(session, task)
        if todo:
            title = todo.task
            session.delete(todo)
            session.commit()
            return f"Deleted task '{title}'."
        return f"Could not find task '{task}'."

    elif intent == "remember":
        key = str(params.get("key", "")).strip()
        value = str(params.get("value", "")).strip()
        notes = session.exec(select(Note)).all()
        existing = next((n for n in notes if n.key.strip().lower() == key.lower()), None)
        if existing:
            existing.value = value
            session.add(existing)
        else:
            session.add(Note(key=key, value=value))
        session.commit()
        return f"Remembered: {key} = {value}"

    elif intent == "recall":
        key = str(params.get("key", "")).strip().lower()
        notes = session.exec(select(Note)).all()
        note = next((n for n in notes if n.key.strip().lower() == key), None)
        if not note:
            note = next((n for n in notes if key and key in n.key.strip().lower()), None)
        if note:
            return f"{note.key}: {note.value}"
        return f"I don't have any note saved for '{key}'."

    elif intent == "track_habit":
        name = str(params.get("name", "")).strip()
        completed = bool(params.get("completed", True))
        habits = session.exec(select(Habit)).all()
        habit = next((h for h in habits if h.name.strip().lower() == name.lower()), None)
        if not habit:
            habit = Habit(name=name, type="checkbox", order=len(habits))
            session.add(habit)
            session.commit()
            session.refresh(habit)
        today_str = date.today().isoformat()
        existing_log = session.exec(
            select(HabitLog).where(HabitLog.date == today_str, HabitLog.habit_id == habit.id)
        ).first()
        if existing_log:
            existing_log.value = json.dumps(completed)
            session.add(existing_log)
        else:
            session.add(HabitLog(date=today_str, habit_id=habit.id, value=json.dumps(completed)))
        session.commit()
        return f"Logged habit '{habit.name}' as {'completed' if completed else 'missed'} for today."

    elif intent == "habit_summary":
        today_str = date.today().isoformat()
        habits = session.exec(select(Habit).where(Habit.type == "checkbox")).all()
        if not habits:
            return "You don't have any habits set up yet."
        logs = session.exec(select(HabitLog).where(HabitLog.date == today_str)).all()
        done_ids = {l.habit_id for l in logs if l.value == "true"}
        done_names = [h.name for h in habits if h.id in done_ids]
        pending_names = [h.name for h in habits if h.id not in done_ids]
        return (
            f"Today's habits ({len(done_names)}/{len(habits)} done):\n"
            f"Done: {', '.join(done_names) if done_names else 'none'}\n"
            f"Remaining: {', '.join(pending_names) if pending_names else 'all done!'}"
        )

    elif intent == "check_calendar":
        target_date = str(params.get("date", date.today().isoformat()))
        svc = _get_google_service()
        if svc:
            try:
                target = dt.fromisoformat(target_date).date()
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
                if not items:
                    return f"No events scheduled on {target_date}."
                lines = [f"Events on {target_date}:"]
                for item in items[:8]:
                    summary = item.get("summary", "Untitled Event")
                    start_info = item.get("start", {})
                    when = start_info.get("dateTime", start_info.get("date", ""))
                    time_part = when.split("T")[1][:5] if "T" in when else "All day"
                    lines.append(f"  - {summary} ({time_part})")
                return "\n".join(lines)
            except Exception:
                pass

        events = session.exec(select(Event).where(Event.start_datetime.startswith(target_date))).all()
        if not events:
            return f"No events scheduled on {target_date}."
        lines = [f"Events on {target_date}:"]
        for ev in events:
            lines.append(f"  - {ev.title} at {ev.start_datetime}")
        return "\n".join(lines)

    elif intent == "create_event":
        title = str(params.get("title", "")).strip()
        dt_str = str(params.get("datetime", "")).strip()
        end_dt = params.get("end_datetime")
        svc = _get_google_service()
        if svc and title and dt_str:
            try:
                start_parsed = dt.fromisoformat(dt_str)
                if start_parsed.tzinfo is None:
                    start_parsed = start_parsed.replace(tzinfo=IST)
                end_parsed = dt.fromisoformat(end_dt) if end_dt else (start_parsed + timedelta(hours=1))
                if end_parsed.tzinfo is None:
                    end_parsed = end_parsed.replace(tzinfo=IST)
                svc.events().insert(
                    calendarId="primary",
                    body={
                        "summary": title,
                        "start": {"dateTime": start_parsed.isoformat(), "timeZone": IST_TZ_NAME},
                        "end": {"dateTime": end_parsed.isoformat(), "timeZone": IST_TZ_NAME},
                    },
                ).execute()
                return f"Created Google Calendar event '{title}' on {dt_str}."
            except Exception:
                pass

        ev = Event(title=title, start_datetime=dt_str, end_datetime=end_dt)
        session.add(ev)
        session.commit()
        return f"Created event '{title}' on {dt_str}."

    return clean or "I processed your request."


@router.post("")
def chat(req: ChatRequest, session: Session = Depends(get_session)):
    try:
        raw = call_llm(req.message, req.history)
        response = _route_intent(raw, session)
        return {"response": response, "raw_intent": raw}
    except Exception as exc:
        raise HTTPException(500, str(exc))


@router.post("/stream")
def chat_stream(req: ChatRequest, session: Session = Depends(get_session)):
    def generate():
        try:
            raw = call_llm(req.message, req.history)
            response = _route_intent(raw, session)
            yield f"data: {json.dumps({'done': True, 'response': response, 'raw': raw})}\n\n"
        except Exception as exc:
            yield f"data: {json.dumps({'error': str(exc)})}\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")
