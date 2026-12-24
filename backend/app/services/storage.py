import os
import re
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile

from ..db import UPLOAD_DIR

SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(name: str) -> str:
    name = os.path.basename(name or "file")
    name = SAFE_NAME_RE.sub("_", name).strip("._")
    return name or "file"


def ensure_owner_dir(owner_type: str, owner_id: int) -> Path:
    path = UPLOAD_DIR / owner_type / str(owner_id)
    path.mkdir(parents=True, exist_ok=True)
    return path


def save_upload(owner_type: str, owner_id: int, upload: UploadFile) -> tuple[str, int]:
    directory = ensure_owner_dir(owner_type, owner_id)
    original = sanitize_filename(upload.filename or "upload")
    stored_name = f"{uuid4().hex}_{original}"
    dest = directory / stored_name
    size = 0
    with dest.open("wb") as f:
        while True:
            chunk = upload.file.read(1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            f.write(chunk)
    return str(dest), size


def delete_file(path_str: str) -> None:
    try:
        p = Path(path_str)
        if p.exists() and p.is_file():
            p.unlink()
    except Exception:
        # best-effort cleanup; DB row removal is the source of truth
        pass


def validate_photo(upload: UploadFile) -> None:
    ct = (upload.content_type or "").lower()
    if not ct.startswith("image/"):
        raise HTTPException(status_code=400, detail="Photos must be image files")
