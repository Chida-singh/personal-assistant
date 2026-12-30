import os
from pathlib import Path
from sqlmodel import SQLModel, create_engine, Session

# Data directory under backend/data
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "app.db"
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DB_PATH}")

connect_args = {"check_same_thread": False} if "sqlite" in DATABASE_URL else {}
engine = create_engine(DATABASE_URL, echo=False, connect_args=connect_args)


def create_db_and_tables():
    SQLModel.metadata.create_all(engine)
    # Lightweight additive migration for existing SQLite databases
    if "sqlite" in DATABASE_URL:
        with engine.begin() as conn:
            cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(todo)").fetchall()]
            if cols and "order" not in cols:
                conn.exec_driver_sql('ALTER TABLE todo ADD COLUMN "order" INTEGER DEFAULT 0')
            hcols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(habit)").fetchall()]
            if hcols and "month" not in hcols:
                conn.exec_driver_sql('ALTER TABLE habit ADD COLUMN month TEXT')
                conn.exec_driver_sql(
                    "UPDATE habit SET month = substr(created_at, 1, 7) WHERE month IS NULL AND created_at IS NOT NULL"
                )
            vcols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(vaultitem)").fetchall()]
            if vcols and "totp_secret" not in vcols:
                conn.exec_driver_sql("ALTER TABLE vaultitem ADD COLUMN totp_secret TEXT DEFAULT ''")


def get_session():
    with Session(engine) as session:
        yield session
