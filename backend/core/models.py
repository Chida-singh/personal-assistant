import uuid
from datetime import datetime, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(index=True, unique=True)
    hashed_password: str
    created_at: datetime = Field(default_factory=_utcnow)


class Todo(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    task: str
    done: bool = Field(default=False)
    priority: str = Field(default="medium")  # high, medium, low
    due_date: Optional[str] = Field(default=None)  # YYYY-MM-DD
    tags: Optional[str] = Field(default="")  # comma-separated
    order: int = Field(default=0)
    created_at: datetime = Field(default_factory=_utcnow)


class Habit(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8], primary_key=True)
    name: str
    type: str = Field(default="checkbox")  # checkbox, number
    order: int = Field(default=0)
    month: Optional[str] = Field(default=None, index=True)  # YYYY-MM
    created_at: datetime = Field(default_factory=_utcnow)


class HabitLog(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    date: str = Field(index=True)  # YYYY-MM-DD
    habit_id: str = Field(index=True)
    value: str  # JSON-encoded string (true, false, number)
    created_at: datetime = Field(default_factory=_utcnow)


class Note(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    key: str = Field(index=True, unique=True)
    value: str
    created_at: datetime = Field(default_factory=_utcnow)


class Transaction(SQLModel, table=True):
    id: str = Field(primary_key=True)
    date: str
    description: str
    debit: float = Field(default=0.0)
    credit: float = Field(default=0.0)
    balance: float = Field(default=0.0)
    category: str = Field(default="Other")
    payment_type: str = Field(default="")
    account: str = Field(default="Main")
    user_confirmed: bool = Field(default=False)
    note: str = Field(default="")
    created_at: datetime = Field(default_factory=_utcnow)


class VaultConfig(SQLModel, table=True):
    id: int = Field(default=1, primary_key=True)
    salt: str  # hex-encoded 16-byte random salt
    check_token: str  # Fernet-encrypted "VAULT_OK" canary
    created_at: datetime = Field(default_factory=_utcnow)


class VaultItem(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8], primary_key=True)
    service: str
    username: str = ""
    password: str = ""
    url: str = ""
    notes: str = ""
    totp_secret: str = ""
    created_at: datetime = Field(default_factory=_utcnow)


class Event(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:12], primary_key=True)
    title: str
    start_datetime: str
    end_datetime: Optional[str] = None
    description: Optional[str] = ""
    created_at: datetime = Field(default_factory=_utcnow)


class JournalEntry(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8], primary_key=True)
    date: str = Field(index=True, unique=True)  # YYYY-MM-DD
    mood: int = Field(default=3)  # 1 to 5 scale
    content: str = Field(default="")
    tags: Optional[str] = Field(default="")  # comma-separated
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)


class HappyChit(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8], primary_key=True)
    year: int = Field(index=True)
    date: str = Field(index=True)  # YYYY-MM-DD (always today on create)
    content: str
    tag: str = Field(default="moment")  # win, people, moment, lesson
    created_at: datetime = Field(default_factory=_utcnow)


class BudgetGoal(SQLModel, table=True):
    category: str = Field(primary_key=True)
    monthly_limit: float = Field(default=0.0)
    updated_at: datetime = Field(default_factory=_utcnow)


class Reflection(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8], primary_key=True)
    date: str = Field(index=True)  # YYYY-MM-DD
    prompt: str = Field(index=True)  # heading / question
    content: str = Field(default="")
    tags: Optional[str] = Field(default="")  # comma-separated
    created_at: datetime = Field(default_factory=_utcnow)

