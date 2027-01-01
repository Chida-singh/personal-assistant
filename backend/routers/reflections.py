"""Reflections Router — prompt-guided self-reflections for spotting patterns over time."""

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from ..core.database import get_session
from ..core.models import Reflection

router = APIRouter(prefix="/api/reflections", tags=["reflections"])


class ReflectionIn(BaseModel):
    prompt: str
    content: str
    date: Optional[str] = None
    tags: Optional[str] = ""


def _serialize(r: Reflection) -> dict:
    tag_list = [t.strip() for t in (r.tags or "").split(",") if t.strip()]
    return {
        "id": r.id,
        "date": r.date,
        "prompt": r.prompt,
        "content": r.content,
        "tags": tag_list,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


@router.get("")
def list_reflections(
    prompt: Optional[str] = None,
    search: Optional[str] = None,
    session: Session = Depends(get_session),
):
    rows = session.exec(select(Reflection).order_by(Reflection.date.desc(), Reflection.created_at.desc())).all()
    all_prompts = sorted({r.prompt for r in rows if r.prompt})

    if prompt and prompt != "all":
        rows = [r for r in rows if r.prompt == prompt]
    if search and search.strip():
        q = search.strip().lower()
        rows = [
            r for r in rows
            if q in r.prompt.lower() or q in r.content.lower() or q in (r.tags or "").lower()
        ]

    return {
        "reflections": [_serialize(r) for r in rows],
        "prompts": all_prompts,
    }


@router.post("", status_code=201)
def create_reflection(body: ReflectionIn, session: Session = Depends(get_session)):
    prompt = body.prompt.strip()
    content = body.content.strip()
    if not prompt:
        raise HTTPException(400, "Prompt / heading is required")
    if not content:
        raise HTTPException(400, "Reflection content cannot be empty")

    date_str = (body.date or "").strip() or datetime.now().strftime("%Y-%m-%d")
    entry = Reflection(
        date=date_str,
        prompt=prompt,
        content=content,
        tags=(body.tags or "").strip(),
    )
    session.add(entry)
    session.commit()
    session.refresh(entry)
    return _serialize(entry)


@router.delete("/{reflection_id}")
def delete_reflection(reflection_id: str, session: Session = Depends(get_session)):
    entry = session.exec(select(Reflection).where(Reflection.id == reflection_id)).first()
    if not entry:
        raise HTTPException(404, "Reflection not found")
    session.delete(entry)
    session.commit()
    return {"message": "Deleted"}
