import os
from pathlib import Path

from sqlmodel import Session, SQLModel, create_engine

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:////data/app.db")
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "/data/uploads"))

# SQLite needs check_same_thread False for FastAPI threaded usage
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, echo=False, connect_args=connect_args)


def _ensure_bill_columns() -> None:
    """Lightweight SQLite migration for added Bill columns (create_all won't alter existing tables)."""
    if not DATABASE_URL.startswith("sqlite"):
        return
    with engine.begin() as conn:
        rows = conn.exec_driver_sql("PRAGMA table_info(bills)").fetchall()
        if not rows:
            return
        existing = {row[1] for row in rows}
        if "renewal_date" not in existing:
            conn.exec_driver_sql("ALTER TABLE bills ADD COLUMN renewal_date DATE")


def init_db() -> None:
    from . import models as _models  # noqa: F401 — ensure all tables are registered on metadata
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    # Ensure DB directory exists for sqlite file paths
    if DATABASE_URL.startswith("sqlite:///"):
        db_path = DATABASE_URL.replace("sqlite:///", "", 1)
        # handle absolute paths like /data/app.db -> /data
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    SQLModel.metadata.create_all(engine)
    _ensure_bill_columns()
    from .services.options import seed_options
    seed_options(engine)


def get_session():
    with Session(engine) as session:
        yield session
