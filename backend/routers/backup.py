"""Backup & Sync Router — export all data as a ZIP of JSON files, and merge/replace import."""

import io
import json
import zipfile
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select

from ..core.database import get_session
from ..core.models import (
    Event,
    Habit,
    HabitLog,
    HappyChit,
    JournalEntry,
    Note,
    Reflection,
    Todo,
    Transaction,
    VaultItem,
)

router = APIRouter(prefix="/api/backup", tags=["backup"])


def _dt_iso(val) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.isoformat()
    return str(val)


def _parse_dt(val) -> datetime:
    if not val:
        return datetime.now(timezone.utc)
    try:
        dt = datetime.fromisoformat(str(val))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return datetime.now(timezone.utc)


ALL_MODULES = {"todos", "habits", "notes", "finance", "vault", "events", "journal", "happy_jar", "reflections"}


def _parse_modules(modules: Optional[str]) -> set[str]:
    if not modules or not modules.strip():
        return set(ALL_MODULES)
    requested = {m.strip().lower() for m in modules.split(",") if m.strip()}
    selected = requested & ALL_MODULES
    if not selected:
        raise HTTPException(400, "No valid modules selected.")
    return selected


@router.get("/export")
def export_backup(
    modules: Optional[str] = Query(default=None, description="Comma-separated modules to export"),
    session: Session = Depends(get_session),
):
    """Export selected (or all) user data tables into a single downloadable ZIP archive."""
    selected = _parse_modules(modules)
    todos = session.exec(select(Todo)).all() if "todos" in selected else []
    habits = session.exec(select(Habit)).all() if "habits" in selected else []
    habit_logs = session.exec(select(HabitLog)).all() if "habits" in selected else []
    notes = session.exec(select(Note)).all() if "notes" in selected else []
    transactions = session.exec(select(Transaction)).all() if "finance" in selected else []
    vault = session.exec(select(VaultItem)).all() if "vault" in selected else []
    events = session.exec(select(Event)).all() if "events" in selected else []
    journal = session.exec(select(JournalEntry)).all() if "journal" in selected else []
    happy_chits = session.exec(select(HappyChit)).all() if "happy_jar" in selected else []
    reflections = session.exec(select(Reflection)).all() if "reflections" in selected else []

    payloads = {
        "meta.json": {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "version": 1,
            "modules": sorted(selected),
            "counts": {
                "todos": len(todos),
                "habits": len(habits),
                "habit_logs": len(habit_logs),
                "notes": len(notes),
                "transactions": len(transactions),
                "vault": len(vault),
                "events": len(events),
                "journal": len(journal),
                "happy_chits": len(happy_chits),
                "reflections": len(reflections),
            },
        },
        "todos.json": [
            {
                "task": t.task,
                "done": t.done,
                "priority": t.priority,
                "due_date": t.due_date,
                "tags": t.tags,
                "created_at": _dt_iso(t.created_at),
            }
            for t in todos
        ],
        "habits.json": [
            {
                "id": h.id,
                "name": h.name,
                "type": h.type,
                "order": h.order,
                "created_at": _dt_iso(h.created_at),
            }
            for h in habits
        ],
        "habit_logs.json": [
            {
                "date": l.date,
                "habit_id": l.habit_id,
                "value": l.value,
                "created_at": _dt_iso(l.created_at),
            }
            for l in habit_logs
        ],
        "notes.json": [
            {"key": n.key, "value": n.value, "created_at": _dt_iso(n.created_at)}
            for n in notes
        ],
        "transactions.json": [
            {
                "id": tx.id,
                "date": tx.date,
                "description": tx.description,
                "debit": tx.debit,
                "credit": tx.credit,
                "balance": tx.balance,
                "category": tx.category,
                "payment_type": tx.payment_type,
                "account": tx.account,
                "user_confirmed": tx.user_confirmed,
                "note": tx.note,
                "created_at": _dt_iso(tx.created_at),
            }
            for tx in transactions
        ],
        "vault.json": [
            {
                "id": v.id,
                "service": v.service,
                "username": v.username,
                "password": v.password,
                "url": v.url,
                "notes": v.notes,
                "created_at": _dt_iso(v.created_at),
            }
            for v in vault
        ],
        "events.json": [
            {
                "id": e.id,
                "title": e.title,
                "start_datetime": e.start_datetime,
                "end_datetime": e.end_datetime,
                "description": e.description,
                "created_at": _dt_iso(e.created_at),
            }
            for e in events
        ],
        "journal.json": [
            {
                "id": j.id,
                "date": j.date,
                "mood": j.mood,
                "content": j.content,
                "tags": j.tags,
                "created_at": _dt_iso(j.created_at),
                "updated_at": _dt_iso(j.updated_at),
            }
            for j in journal
        ],
        "happy_chits.json": [
            {
                "id": c.id,
                "year": c.year,
                "date": c.date,
                "content": c.content,
                "tag": c.tag,
                "created_at": _dt_iso(c.created_at),
            }
            for c in happy_chits
        ],
        "reflections.json": [
            {
                "id": r.id,
                "date": r.date,
                "prompt": r.prompt,
                "content": r.content,
                "tags": r.tags,
                "created_at": _dt_iso(r.created_at),
            }
            for r in reflections
        ],
    }

    buf = io.BytesIO()
    file_module_map = {
        "meta.json": None,
        "todos.json": "todos",
        "habits.json": "habits",
        "habit_logs.json": "habits",
        "notes.json": "notes",
        "transactions.json": "finance",
        "vault.json": "vault",
        "events.json": "events",
        "journal.json": "journal",
        "happy_jar": "happy_jar",
        "happy_chits.json": "happy_jar",
        "reflections.json": "reflections",
    }
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for fname, data in payloads.items():
            mod = file_module_map.get(fname)
            if mod is None or mod in selected:
                zf.writestr(fname, json.dumps(data, indent=2, ensure_ascii=False))
    buf.seek(0)

    date_tag = datetime.now().strftime("%Y-%m-%d")
    label = "-".join(sorted(selected)) if len(selected) == 1 else "backup"
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="personal-assistant-{label}-{date_tag}.zip"'
        },
    )


@router.post("/import")
async def import_backup(
    file: UploadFile = File(...),
    mode: str = Query(default="merge", pattern="^(merge|replace)$"),
    modules: Optional[str] = Query(default=None, description="Comma-separated modules to import"),
    session: Session = Depends(get_session),
):
    """Restore or merge selected (or all) modules from an exported ZIP archive."""
    selected = _parse_modules(modules)
    raw = await file.read()
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw), "r")
    except zipfile.BadZipFile:
        raise HTTPException(400, "Invalid backup file: expected a .zip archive.")

    def _read_json(name: str) -> list[dict]:
        if name not in zf.namelist():
            return []
        try:
            data = json.loads(zf.read(name).decode("utf-8"))
            return data if isinstance(data, list) else []
        except Exception:
            return []

    if mode == "replace":
        module_models = {
            "todos": (Todo,),
            "habits": (Habit, HabitLog),
            "notes": (Note,),
            "finance": (Transaction,),
            "vault": (VaultItem,),
            "events": (Event,),
            "journal": (JournalEntry,),
            "happy_jar": (HappyChit,),
            "reflections": (Reflection,),
        }
        for mod in selected:
            for model in module_models.get(mod, ()):
                for row in session.exec(select(model)).all():
                    session.delete(row)
        session.commit()

    imported = {
        "todos": 0,
        "habits": 0,
        "habit_logs": 0,
        "notes": 0,
        "transactions": 0,
        "vault": 0,
        "events": 0,
        "journal": 0,
        "happy_chits": 0,
        "reflections": 0,
    }

    # 1. Todos (upsert by task text)
    if "todos" in selected:
        existing_todos = {t.task: t for t in session.exec(select(Todo)).all()}
        for item in _read_json("todos.json"):
            task_text = item.get("task", "").strip()
            if not task_text:
                continue
            if task_text in existing_todos:
                t = existing_todos[task_text]
                t.done = bool(item.get("done", t.done))
                t.priority = item.get("priority", t.priority)
                t.due_date = item.get("due_date", t.due_date)
                t.tags = item.get("tags", t.tags)
                session.add(t)
            else:
                session.add(Todo(
                    task=task_text,
                    done=bool(item.get("done", False)),
                    priority=item.get("priority", "medium"),
                    due_date=item.get("due_date"),
                    tags=item.get("tags", ""),
                    created_at=_parse_dt(item.get("created_at")),
                ))
                imported["todos"] += 1

    # 2. Habits (upsert by id)
    if "habits" in selected:
        existing_habits = {h.id: h for h in session.exec(select(Habit)).all()}
        for item in _read_json("habits.json"):
            hid = item.get("id")
            if not hid:
                continue
            if hid in existing_habits:
                h = existing_habits[hid]
                h.name = item.get("name", h.name)
                h.type = item.get("type", h.type)
                h.order = item.get("order", h.order)
                session.add(h)
            else:
                session.add(Habit(
                    id=hid,
                    name=item.get("name", ""),
                    type=item.get("type", "checkbox"),
                    order=item.get("order", 0),
                    created_at=_parse_dt(item.get("created_at")),
                ))
                imported["habits"] += 1

        # 3. Habit Logs (upsert by date + habit_id)
        existing_logs = {(l.date, l.habit_id): l for l in session.exec(select(HabitLog)).all()}
        for item in _read_json("habit_logs.json"):
            key = (item.get("date"), item.get("habit_id"))
            if not key[0] or not key[1]:
                continue
            if key in existing_logs:
                l = existing_logs[key]
                l.value = item.get("value", l.value)
                session.add(l)
            else:
                session.add(HabitLog(
                    date=key[0],
                    habit_id=key[1],
                    value=str(item.get("value", "false")),
                    created_at=_parse_dt(item.get("created_at")),
                ))
                imported["habit_logs"] += 1

    # 4. Notes (upsert by key)
    if "notes" in selected:
        existing_notes = {n.key: n for n in session.exec(select(Note)).all()}
        for item in _read_json("notes.json"):
            k = item.get("key")
            if not k:
                continue
            if k in existing_notes:
                n = existing_notes[k]
                n.value = item.get("value", n.value)
                session.add(n)
            else:
                session.add(Note(
                    key=k,
                    value=item.get("value", ""),
                    created_at=_parse_dt(item.get("created_at")),
                ))
                imported["notes"] += 1

    # 5. Transactions (upsert by id)
    if "finance" in selected:
        existing_txns = {tx.id: tx for tx in session.exec(select(Transaction)).all()}
        for item in _read_json("transactions.json"):
            tid = item.get("id")
            if not tid:
                continue
            if tid in existing_txns:
                tx = existing_txns[tid]
                tx.category = item.get("category", tx.category)
                tx.note = item.get("note", tx.note)
                tx.user_confirmed = bool(item.get("user_confirmed", tx.user_confirmed))
                session.add(tx)
            else:
                session.add(Transaction(
                    id=tid,
                    date=item.get("date", ""),
                    description=item.get("description", ""),
                    debit=float(item.get("debit", 0.0)),
                    credit=float(item.get("credit", 0.0)),
                    balance=float(item.get("balance", 0.0)),
                    category=item.get("category", "Other"),
                    payment_type=item.get("payment_type", ""),
                    account=item.get("account", "Main"),
                    user_confirmed=bool(item.get("user_confirmed", False)),
                    note=item.get("note", ""),
                    created_at=_parse_dt(item.get("created_at")),
                ))
                imported["transactions"] += 1

    # 6. Vault (upsert by id)
    if "vault" in selected:
        existing_vault = {v.id: v for v in session.exec(select(VaultItem)).all()}
        for item in _read_json("vault.json"):
            vid = item.get("id")
            if not vid:
                continue
            if vid in existing_vault:
                v = existing_vault[vid]
                v.service = item.get("service", v.service)
                v.username = item.get("username", v.username)
                v.password = item.get("password", v.password)
                v.url = item.get("url", v.url)
                v.notes = item.get("notes", v.notes)
                session.add(v)
            else:
                session.add(VaultItem(
                    id=vid,
                    service=item.get("service", ""),
                    username=item.get("username", ""),
                    password=item.get("password", ""),
                    url=item.get("url", ""),
                    notes=item.get("notes", ""),
                    created_at=_parse_dt(item.get("created_at")),
                ))
                imported["vault"] += 1

    # 7. Events (upsert by id)
    if "events" in selected:
        existing_events = {e.id: e for e in session.exec(select(Event)).all()}
        for item in _read_json("events.json"):
            eid = item.get("id")
            if not eid:
                continue
            if eid in existing_events:
                e = existing_events[eid]
                e.title = item.get("title", e.title)
                e.start_datetime = item.get("start_datetime", e.start_datetime)
                e.end_datetime = item.get("end_datetime", e.end_datetime)
                e.description = item.get("description", e.description)
                session.add(e)
            else:
                session.add(Event(
                    id=eid,
                    title=item.get("title", ""),
                    start_datetime=item.get("start_datetime", ""),
                    end_datetime=item.get("end_datetime"),
                    description=item.get("description", ""),
                    created_at=_parse_dt(item.get("created_at")),
                ))
                imported["events"] += 1

    # 8. Journal (upsert by date)
    if "journal" in selected:
        existing_journal = {j.date: j for j in session.exec(select(JournalEntry)).all()}
        for item in _read_json("journal.json"):
            jdate = item.get("date")
            if not jdate:
                continue
            if jdate in existing_journal:
                j = existing_journal[jdate]
                j.mood = int(item.get("mood", j.mood))
                j.content = item.get("content", j.content)
                j.tags = item.get("tags", j.tags)
                j.updated_at = _parse_dt(item.get("updated_at"))
                session.add(j)
            else:
                session.add(JournalEntry(
                    id=item.get("id") or jdate,
                    date=jdate,
                    mood=int(item.get("mood", 3)),
                    content=item.get("content", ""),
                    tags=item.get("tags", ""),
                    created_at=_parse_dt(item.get("created_at")),
                    updated_at=_parse_dt(item.get("updated_at")),
                ))
                imported["journal"] += 1

    # 9. Happy Jar chits (upsert by id)
    if "happy_jar" in selected:
        existing_chits = {c.id for c in session.exec(select(HappyChit)).all()}
        for item in _read_json("happy_chits.json"):
            cid = item.get("id")
            content = (item.get("content") or "").strip()
            if not content or (cid and cid in existing_chits):
                continue
            session.add(HappyChit(
                id=cid or None,
                year=int(item.get("year") or datetime.now(timezone.utc).year),
                date=item.get("date") or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                content=content,
                tag=item.get("tag") or "moment",
                created_at=_parse_dt(item.get("created_at")),
            ))
            if cid:
                existing_chits.add(cid)
            imported["happy_chits"] += 1

    # 10. Reflections (upsert by id)
    if "reflections" in selected:
        existing_refs = {r.id for r in session.exec(select(Reflection)).all()}
        for item in _read_json("reflections.json"):
            rid = item.get("id")
            prompt = (item.get("prompt") or "").strip()
            content = (item.get("content") or "").strip()
            if not prompt or not content or (rid and rid in existing_refs):
                continue
            session.add(Reflection(
                id=rid or None,
                date=item.get("date") or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                prompt=prompt,
                content=content,
                tags=item.get("tags", ""),
                created_at=_parse_dt(item.get("created_at")),
            ))
            if rid:
                existing_refs.add(rid)
            imported["reflections"] += 1

    session.commit()
    return {"status": "ok", "mode": mode, "modules": sorted(selected), "imported": imported}
