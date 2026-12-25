import json
import platform
import sqlite3
import time
from datetime import datetime, timezone
from importlib import metadata
from pathlib import Path

from fastapi import APIRouter

from .db import DATABASE_URL, UPLOAD_DIR

router = APIRouter()

COMPONENT_PACKAGES = [
    ("FastAPI", "fastapi"),
    ("Uvicorn", "uvicorn"),
    ("SQLModel", "sqlmodel"),
    ("SQLAlchemy", "sqlalchemy"),
    ("Pydantic", "pydantic"),
    ("Starlette", "starlette"),
    ("python-multipart", "python-multipart"),
]

STARTED_AT = datetime.now(timezone.utc)
STARTED_MONOTONIC = time.monotonic()


def app_version() -> str:
    for candidate in (
        Path("/app/frontend-package.json"),
        Path(__file__).resolve().parents[2] / "frontend" / "package.json",
    ):
        try:
            if candidate.is_file():
                return json.loads(candidate.read_text(encoding="utf-8")).get("version", "unknown")
        except (OSError, ValueError):
            pass
    return "unknown"


def database_info() -> dict:
    if DATABASE_URL.startswith("sqlite:///"):
        db_path = Path(DATABASE_URL.replace("sqlite:///", "", 1))
        try:
            size = db_path.stat().st_size if db_path.is_file() else None
        except OSError:
            size = None
        return {"path": str(db_path), "size_bytes": size}
    return {"path": DATABASE_URL.split("://", 1)[0] + " database", "size_bytes": None}


@router.get("/api/about")
def about():
    components = {
        "Python": platform.python_version(),
        "SQLite": sqlite3.sqlite_version,
    }
    for label, dist in COMPONENT_PACKAGES:
        try:
            components[label] = metadata.version(dist)
        except metadata.PackageNotFoundError:
            pass
    return {
        "name": "Crab Track",
        "version": app_version(),
        "license": "AGPLv3",
        "license_url": "https://www.gnu.org/licenses/agpl-3.0.html",
        "components": components,
        "started_at": STARTED_AT.isoformat(),
        "uptime_seconds": int(time.monotonic() - STARTED_MONOTONIC),
        "database": database_info(),
        "upload_dir": str(UPLOAD_DIR),
    }
