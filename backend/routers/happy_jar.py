"""Happy Jar Router — sealed yearly chits that unlock on January 1st."""

import random
from collections import Counter
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from ..core.database import get_session
from ..core.models import HappyChit

router = APIRouter(prefix="/api/happy-jar", tags=["happy-jar"])

ALLOWED_TAGS = {"win", "people", "moment", "lesson"}


class ChitCreate(BaseModel):
    content: str
    tag: Optional[str] = "moment"


def _serialize(c: HappyChit) -> dict:
    return {
        "id": c.id,
        "year": c.year,
        "date": c.date,
        "content": c.content,
        "tag": c.tag or "moment",
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


@router.get("/summary")
def jar_summary(session: Session = Depends(get_session)):
    current_year = datetime.now().year
    chits = session.exec(select(HappyChit)).all()
    counts = Counter(c.year for c in chits)

    all_years = sorted(set(counts.keys()) | {current_year}, reverse=True)
    jars = [
        {
            "year": y,
            "count": counts.get(y, 0),
            "sealed": y >= current_year,
            "unlocks_on": f"Jan 1, {y + 1}" if y >= current_year else None,
        }
        for y in all_years
    ]
    total_unlocked = sum(counts[y] for y in counts if y < current_year)
    return {
        "current_year": current_year,
        "current_count": counts.get(current_year, 0),
        "total_unlocked": total_unlocked,
        "jars": jars,
    }


@router.post("/chits", status_code=201)
def drop_chit(body: ChitCreate, session: Session = Depends(get_session)):
    content = body.content.strip()
    if not content:
        raise HTTPException(400, "Chit content cannot be empty")
    tag = (body.tag or "moment").strip().lower()
    if tag not in ALLOWED_TAGS:
        tag = "moment"

    now = datetime.now()
    chit = HappyChit(
        year=now.year,
        date=now.strftime("%Y-%m-%d"),
        content=content,
        tag=tag,
    )
    session.add(chit)
    session.commit()

    count = len(session.exec(select(HappyChit).where(HappyChit.year == now.year)).all())
    return {
        "message": "Dropped into the jar",
        "year": now.year,
        "count": count,
        "unlocks_on": f"Jan 1, {now.year + 1}",
    }


@router.get("/chits")
def get_jar_chits(year: Optional[int] = None, session: Session = Depends(get_session)):
    now = datetime.now()
    target_year = year if year is not None else now.year
    chits = session.exec(
        select(HappyChit).where(HappyChit.year == target_year).order_by(HappyChit.date, HappyChit.created_at)
    ).all()

    if target_year >= now.year:
        return {
            "year": target_year,
            "sealed": True,
            "count": len(chits),
            "unlocks_on": f"Jan 1, {target_year + 1}",
            "tag_counts": {},
            "chits": [],
        }

    tag_counts = dict(Counter((c.tag or "moment") for c in chits))
    return {
        "year": target_year,
        "sealed": False,
        "count": len(chits),
        "unlocks_on": None,
        "tag_counts": tag_counts,
        "chits": [_serialize(c) for c in chits],
    }


@router.get("/random")
def random_past_chit(session: Session = Depends(get_session)):
    current_year = datetime.now().year
    past = session.exec(select(HappyChit).where(HappyChit.year < current_year)).all()
    if not past:
        return {"chit": None}
    return {"chit": _serialize(random.choice(past))}


@router.delete("/chits/{chit_id}")
def delete_chit(chit_id: str, session: Session = Depends(get_session)):
    current_year = datetime.now().year
    chit = session.exec(select(HappyChit).where(HappyChit.id == chit_id)).first()
    if not chit:
        raise HTTPException(404, "Chit not found")
    if chit.year >= current_year:
        raise HTTPException(403, "Cannot modify a sealed jar")
    session.delete(chit)
    session.commit()
    return {"message": "Deleted"}
