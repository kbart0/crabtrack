"""Full-application backup and restore (SQLite snapshot + uploads in one zip archive)."""

import errno
import hashlib
import json
import os
import re
import shutil
import sqlite3
import stat
import tempfile
import threading
import time
import uuid
import zipfile
from datetime import datetime, timezone
from functools import partial
from pathlib import Path, PurePosixPath
from typing import Any, Optional

from fastapi import HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from ..about import app_version
from ..db import DATABASE_URL, UPLOAD_DIR, engine, init_db

BACKUP_FORMAT = 1
BACKUP_APP_ID = "crabtrack"
PRE_RESTORE_FILENAME = "pre-restore-latest.zip"

CHUNK_SIZE = 1024 * 1024
MAX_ZIP_ENTRIES = int(os.getenv("MAX_BACKUP_ZIP_ENTRIES", "200000"))
MAX_UPLOAD_BYTES = int(os.getenv("MAX_BACKUP_UPLOAD_MB", "10240")) * 1024 * 1024
MAX_UNCOMPRESSED_BYTES = int(os.getenv("MAX_BACKUP_UNCOMPRESSED_MB", "51200")) * 1024 * 1024

SQLITE_MAGIC = b"SQLite format 3\x00"
REQUIRED_TABLES = {"home_assets", "tech_assets", "bills", "attachments"}
COUNT_TABLES = ("home_assets", "tech_assets", "bills", "attachments", "change_history", "pill_options")

# Restore coordination shared with the HTTP middleware in main.py.
_state_cond = threading.Condition()
_restore_active = False
_active_requests = 0
_restore_lock = threading.Lock()


def is_restore_active() -> bool:
    with _state_cond:
        return _restore_active


def try_enter_request(path: str) -> bool:
    """Track incoming /api requests; block new API work while a restore is running."""
    global _active_requests
    with _state_cond:
        if not path.startswith("/api"):
            return True
        if _restore_active:
            return False
        _active_requests += 1
        return True


def leave_request(path: str) -> None:
    global _active_requests
    if not path.startswith("/api"):
        return
    with _state_cond:
        _active_requests = max(0, _active_requests - 1)
        _state_cond.notify_all()


def _wait_for_other_requests(timeout_seconds: float = 20.0) -> bool:
    """Wait until only the restore request itself remains active."""
    deadline = time.monotonic() + timeout_seconds
    with _state_cond:
        while _active_requests > 1:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return False
            _state_cond.wait(timeout=remaining)
        return True


def db_file_path() -> Path:
    if not DATABASE_URL.startswith("sqlite"):
        raise HTTPException(status_code=500, detail="Backup and restore require a SQLite database.")
    raw = DATABASE_URL.replace("sqlite:///", "", 1)
    return Path(raw)


def data_dir() -> Path:
    return db_file_path().parent


def pre_restore_zip_path() -> Path:
    return data_dir() / PRE_RESTORE_FILENAME


def _move_path(src: Path, dst: Path) -> None:
    """Atomically rename when on the same filesystem, otherwise copy then remove."""
    try:
        os.replace(str(src), str(dst))
    except OSError as exc:
        if exc.errno != errno.EXDEV:
            raise
        if src.is_dir():
            shutil.copytree(str(src), str(dst))
            shutil.rmtree(str(src), ignore_errors=True)
        else:
            shutil.copy2(str(src), str(dst))
            src.unlink(missing_ok=True)


def _remove_sidecars(db_path: Path) -> None:
    for suffix in ("-wal", "-shm", "-journal"):
        side = Path(str(db_path) + suffix)
        try:
            if side.exists():
                side.unlink()
        except OSError:
            pass


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(CHUNK_SIZE)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _table_counts(db_path: Path) -> dict[str, int]:
    counts: dict[str, int] = {}
    conn = sqlite3.connect(str(db_path), timeout=30)
    try:
        conn.execute("PRAGMA query_only = ON")
        existing = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        for table in COUNT_TABLES:
            if table in existing:
                counts[table] = int(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0])
            else:
                counts[table] = 0
    finally:
        conn.close()
    return counts


def _snapshot_database(dest_path: Path) -> None:
    """Use SQLite's online backup API for a consistent point-in-time snapshot."""
    live_path = db_file_path()
    if not live_path.exists():
        raise HTTPException(status_code=500, detail="Database file was not found.")

    src = sqlite3.connect(str(live_path), timeout=30)
    try:
        try:
            src.execute("PRAGMA wal_checkpoint(PASSIVE)").fetchall()
        except sqlite3.Error:
            pass
        dst = sqlite3.connect(str(dest_path), timeout=30)
        try:
            src.backup(dst)
            dst.commit()
            check = dst.execute("PRAGMA integrity_check").fetchone()
            if not check or check[0] != "ok":
                raise HTTPException(status_code=500, detail="Database integrity check failed while creating backup.")
            dst.execute("PRAGMA journal_mode=DELETE").fetchone()
            dst.commit()
        finally:
            dst.close()
    finally:
        src.close()
    _remove_sidecars(dest_path)


def _collect_upload_files() -> list[tuple[Path, str]]:
    files: list[tuple[Path, str]] = []
    if not UPLOAD_DIR.exists():
        return files
    skip_dir_prefixes = (".crabtrack-", ".uploads-before-restore-")
    skip_file_prefixes = (".crabtrack-", ".pre-restore-", ".app-before-restore-", "pre-restore-latest.zip")
    for root, dirnames, filenames in os.walk(UPLOAD_DIR):
        root_path = Path(root)
        dirnames[:] = sorted(
            d for d in dirnames
            if not d.startswith(skip_dir_prefixes) and not (root_path / d).is_symlink()
        )
        for name in sorted(filenames):
            if name.startswith(skip_file_prefixes):
                continue
            p = root_path / name
            try:
                if p.is_symlink() or not p.is_file():
                    continue
            except OSError:
                continue
            rel = p.relative_to(UPLOAD_DIR).as_posix()
            files.append((p, f"uploads/{rel}"))
    return files


def write_backup_zip(zip_path: Path) -> dict[str, Any]:
    """Build a backup zip atomically at zip_path (temp work dir on the same filesystem)."""
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    work_dir = Path(tempfile.mkdtemp(prefix=".crabtrack-backup-", dir=str(zip_path.parent)))
    try:
        snapshot_path = work_dir / "app.db"
        _snapshot_database(snapshot_path)

        counts = _table_counts(snapshot_path)
        upload_files = _collect_upload_files()
        upload_bytes = 0
        for abs_path, _arc in upload_files:
            try:
                upload_bytes += abs_path.stat().st_size
            except OSError:
                pass

        manifest = {
            "app": BACKUP_APP_ID,
            "backup_format": BACKUP_FORMAT,
            "app_version": app_version(),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "counts": counts,
            "uploads": {"files": len(upload_files), "bytes": upload_bytes},
            "database": {
                "bytes": snapshot_path.stat().st_size,
                "sha256": _sha256(snapshot_path),
            },
        }

        tmp_zip = work_dir / "backup.zip"
        with zipfile.ZipFile(str(tmp_zip), mode="w", compression=zipfile.ZIP_DEFLATED, allowZip64=True) as zf:
            zf.writestr("manifest.json", json.dumps(manifest, indent=2).encode("utf-8"))
            zf.write(str(snapshot_path), "app.db")
            for abs_path, arcname in upload_files:
                try:
                    zf.write(str(abs_path), arcname)
                except FileNotFoundError:
                    # File removed concurrently after the DB snapshot; snapshot never references it as present.
                    continue

        os.replace(str(tmp_zip), str(zip_path))
        return manifest
    finally:
        shutil.rmtree(str(work_dir), ignore_errors=True)


def export_backup_response() -> FileResponse:
    try:
        work_dir = Path(tempfile.mkdtemp(prefix=".crabtrack-export-", dir=str(data_dir())))
    except OSError:
        work_dir = Path(tempfile.mkdtemp(prefix=".crabtrack-export-"))
    zip_path = work_dir / "backup.zip"
    try:
        write_backup_zip(zip_path)
    except Exception:
        shutil.rmtree(str(work_dir), ignore_errors=True)
        raise

    filename = f"crabtrack-backup-{datetime.now().strftime('%Y%m%d-%H%M%S')}.zip"
    cleanup = BackgroundTask(partial(shutil.rmtree, str(work_dir), True))
    return FileResponse(str(zip_path), media_type="application/zip", filename=filename, background=cleanup)


def status_info() -> dict[str, Any]:
    pre_path = pre_restore_zip_path()
    info: dict[str, Any] = {"exists": False, "size_bytes": 0, "modified_at": None}
    try:
        if pre_path.is_file():
            st = pre_path.stat()
            info = {
                "exists": True,
                "size_bytes": st.st_size,
                "modified_at": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
            }
    except OSError:
        pass
    return {"pre_restore": info}


def pre_restore_download_response() -> FileResponse:
    pre_path = pre_restore_zip_path()
    if not pre_path.is_file():
        raise HTTPException(status_code=404, detail="No pre-restore safety backup exists on this server yet.")
    try:
        stamp = datetime.fromtimestamp(pre_path.stat().st_mtime).strftime("%Y%m%d-%H%M%S")
    except OSError:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    return FileResponse(str(pre_path), media_type="application/zip", filename=f"crabtrack-pre-restore-{stamp}.zip")


def _save_upload_to_disk(upload: UploadFile, dest: Path) -> None:
    total = 0
    with dest.open("wb") as out:
        while True:
            chunk = upload.file.read(CHUNK_SIZE)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_UPLOAD_BYTES:
                limit_mb = MAX_UPLOAD_BYTES // (1024 * 1024)
                raise HTTPException(status_code=400, detail=f"Backup file is too large (limit {limit_mb} MB).")
            out.write(chunk)
    if total == 0:
        raise HTTPException(status_code=400, detail="Uploaded backup file is empty.")


def _validate_entry_name(info: zipfile.ZipInfo) -> Optional[str]:
    """Validate a zip member and return its staging-relative file path, or None for directories."""
    raw = info.filename
    if not raw or "\x00" in raw or "\\" in raw:
        raise HTTPException(status_code=400, detail=f"Invalid entry name in backup archive: {raw!r}")
    if raw.startswith("/") or re.match(r"^[A-Za-z]:", raw):
        raise HTTPException(status_code=400, detail=f"Unsafe absolute path in backup archive: {raw}")

    check_name = raw[:-1] if info.is_dir() and raw.endswith("/") else raw
    parts = check_name.split("/")
    if any(p in ("", ".", "..") for p in parts):
        raise HTTPException(status_code=400, detail=f"Unsafe path in backup archive: {raw}")

    mode = (info.external_attr >> 16) & 0xFFFF
    if stat.S_ISLNK(mode):
        raise HTTPException(status_code=400, detail=f"Symbolic links are not allowed in backups: {raw}")

    if info.is_dir():
        if parts[0] != "uploads":
            raise HTTPException(status_code=400, detail=f"Unexpected folder in backup archive: {raw}")
        return None

    if raw in ("manifest.json", "app.db"):
        return raw
    if raw.startswith("uploads/") and len(parts) >= 2:
        return raw
    raise HTTPException(status_code=400, detail=f"Unexpected file in backup archive: {raw}")


def _validate_and_extract(zip_path: Path, staging_dir: Path) -> tuple[dict[str, Any], list[str]]:
    if not zipfile.is_zipfile(str(zip_path)):
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid .zip archive.")

    try:
        zf = zipfile.ZipFile(str(zip_path), mode="r")
    except zipfile.BadZipFile:
        raise HTTPException(status_code=400, detail="The zip archive could not be opened (it may be corrupted).")

    warnings: list[str] = []
    try:
        infos = zf.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise HTTPException(status_code=400, detail=f"Backup archive has too many entries (limit {MAX_ZIP_ENTRIES}).")

        file_entries: list[tuple[zipfile.ZipInfo, str]] = []
        seen: set[str] = set()
        declared_total = 0

        for info in infos:
            dest_rel = _validate_entry_name(info)
            if info.is_dir() or dest_rel is None:
                continue
            if dest_rel in seen:
                raise HTTPException(status_code=400, detail=f"Duplicate entry in backup archive: {info.filename}")
            seen.add(dest_rel)
            declared_total += info.file_size
            if declared_total > MAX_UNCOMPRESSED_BYTES:
                limit_mb = MAX_UNCOMPRESSED_BYTES // (1024 * 1024)
                raise HTTPException(status_code=400, detail=f"Backup uncompressed contents exceed the {limit_mb} MB limit.")
            file_entries.append((info, dest_rel))

        staging_root = staging_dir.resolve()
        staging_dir.mkdir(parents=True, exist_ok=True)
        actual_total = 0

        for info, dest_rel in file_entries:
            dest_path = staging_dir.joinpath(*PurePosixPath(dest_rel).parts)
            dest_path.parent.mkdir(parents=True, exist_ok=True)
            if not dest_path.resolve().is_relative_to(staging_root):
                raise HTTPException(status_code=400, detail=f"Unsafe extraction path for entry: {info.filename}")
            with zf.open(info, "r") as src, dest_path.open("wb") as out:
                while True:
                    chunk = src.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    actual_total += len(chunk)
                    if actual_total > MAX_UNCOMPRESSED_BYTES:
                        limit_mb = MAX_UNCOMPRESSED_BYTES // (1024 * 1024)
                        raise HTTPException(status_code=400, detail=f"Backup uncompressed contents exceed the {limit_mb} MB limit.")
                    out.write(chunk)
    except HTTPException:
        raise
    except zipfile.BadZipFile:
        raise HTTPException(status_code=400, detail="The zip archive is corrupted (CRC check failed).")
    except NotImplementedError as exc:
        raise HTTPException(status_code=400, detail=f"Unsupported zip compression method: {exc}")
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=f"Unsupported or encrypted zip entry: {exc}")
    finally:
        zf.close()

    manifest_path = staging_dir / "manifest.json"
    if not manifest_path.is_file():
        raise HTTPException(status_code=400, detail="Backup is missing manifest.json — this does not look like a Crab Track backup.")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(status_code=400, detail="Backup manifest.json is not valid JSON.")
    if not isinstance(manifest, dict) or manifest.get("app") != BACKUP_APP_ID:
        raise HTTPException(status_code=400, detail="Backup manifest is not a Crab Track backup.")
    fmt = manifest.get("backup_format")
    if not isinstance(fmt, int) or isinstance(fmt, bool) or fmt < 1:
        raise HTTPException(status_code=400, detail="Backup manifest has an invalid backup_format value.")
    if fmt > BACKUP_FORMAT:
        raise HTTPException(
            status_code=400,
            detail=f"This backup uses format {fmt}, which is newer than this Crab Track version supports (format {BACKUP_FORMAT}). Upgrade Crab Track before restoring.",
        )

    staged_db = staging_dir / "app.db"
    if not staged_db.is_file():
        raise HTTPException(status_code=400, detail="Backup archive is missing app.db.")
    with staged_db.open("rb") as f:
        magic = f.read(16)
    if magic != SQLITE_MAGIC:
        raise HTTPException(status_code=400, detail="Backup app.db is not a valid SQLite database file.")

    db_meta = manifest.get("database")
    expected_sha = db_meta.get("sha256") if isinstance(db_meta, dict) else None
    if isinstance(expected_sha, str) and expected_sha:
        actual_sha = _sha256(staged_db)
        if actual_sha.lower() != expected_sha.lower():
            raise HTTPException(status_code=400, detail="Backup database failed checksum verification — the archive may be corrupted.")

    try:
        conn = sqlite3.connect(str(staged_db), timeout=30)
        try:
            conn.execute("PRAGMA query_only = ON")
            check = conn.execute("PRAGMA integrity_check").fetchone()
            if not check or check[0] != "ok":
                raise HTTPException(status_code=400, detail="Backup database failed SQLite integrity_check.")
            existing = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            missing_tables = sorted(REQUIRED_TABLES - existing)
            if missing_tables:
                raise HTTPException(
                    status_code=400,
                    detail=f"Backup database is missing required tables: {', '.join(missing_tables)}.",
                )
        finally:
            conn.close()
    except sqlite3.DatabaseError:
        raise HTTPException(status_code=400, detail="Backup app.db could not be read as a SQLite database.")

    _rebase_attachment_paths(staged_db, staging_dir / "uploads", warnings)
    return manifest, warnings


def _rebase_attachment_paths(staged_db: Path, staged_uploads: Path, warnings: list[str]) -> None:
    """Point attachment stored_path values at this instance's UPLOAD_DIR."""
    by_name: dict[str, list[PurePosixPath]] = {}
    if staged_uploads.is_dir():
        for root, _dirs, files in os.walk(staged_uploads):
            root_path = Path(root)
            for fn in files:
                p = root_path / fn
                try:
                    if p.is_symlink() or not p.is_file():
                        continue
                except OSError:
                    continue
                rel = PurePosixPath(p.relative_to(staged_uploads).as_posix())
                by_name.setdefault(fn, []).append(rel)
    for rel_list in by_name.values():
        rel_list.sort(key=lambda r: len(r.parts), reverse=True)

    unmatched = 0
    conn = sqlite3.connect(str(staged_db), timeout=30)
    try:
        conn.execute("PRAGMA journal_mode=DELETE").fetchone()
        conn.commit()
        rows = conn.execute("SELECT id, stored_path FROM attachments").fetchall()
        updates: list[tuple[str, int]] = []
        for att_id, stored in rows:
            norm = str(stored or "").replace("\\", "/")
            base = norm.rsplit("/", 1)[-1]
            candidates = by_name.get(base, [])
            matched: Optional[PurePosixPath] = None
            for rel in candidates:
                rel_str = rel.as_posix()
                if norm == rel_str or norm.endswith("/" + rel_str):
                    matched = rel
                    break
            if matched is None:
                unmatched += 1
                continue
            new_path = str(UPLOAD_DIR.joinpath(*matched.parts))
            if new_path != stored:
                updates.append((new_path, int(att_id)))
        if updates:
            conn.executemany("UPDATE attachments SET stored_path = ? WHERE id = ?", updates)
        conn.commit()
    finally:
        conn.close()
    _remove_sidecars(staged_db)

    if unmatched:
        warnings.append(
            f"{unmatched} attachment record(s) could not be matched to files in the backup's uploads folder; their file paths were left unchanged."
        )


def _build_pre_restore_snapshot() -> Path:
    pre_path = pre_restore_zip_path()
    try:
        write_backup_zip(pre_path)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not create the pre-restore safety backup; restore was cancelled and current data was not changed. ({exc})",
        )
    return pre_path


def apply_restore(staging_dir: Path) -> dict[str, int]:
    live_db = db_file_path()
    try:
        conn = sqlite3.connect(str(live_db), timeout=10)
        try:
            conn.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchall()
        except sqlite3.Error:
            pass
        finally:
            conn.close()
    except sqlite3.Error:
        pass
    engine.dispose()

    staged_db = staging_dir / "app.db"
    staged_uploads = staging_dir / "uploads"
    staged_uploads.mkdir(parents=True, exist_ok=True)

    token = uuid.uuid4().hex[:10]
    old_db = data_dir() / f".app-before-restore-{token}.db"
    old_uploads = UPLOAD_DIR.parent / f".uploads-before-restore-{token}"
    UPLOAD_DIR.parent.mkdir(parents=True, exist_ok=True)

    moved_old_db = False
    moved_old_uploads = False
    placed_new_db = False
    placed_new_uploads = False

    try:
        _remove_sidecars(live_db)
        if live_db.exists():
            _move_path(live_db, old_db)
            moved_old_db = True
        if UPLOAD_DIR.exists():
            _move_path(UPLOAD_DIR, old_uploads)
            moved_old_uploads = True

        _move_path(staged_db, live_db)
        placed_new_db = True
        _move_path(staged_uploads, UPLOAD_DIR)
        placed_new_uploads = True

        engine.dispose()
        init_db()
        restored = _table_counts(live_db)
    except Exception as exc:
        engine.dispose()
        for p in (live_db, Path(str(live_db) + "-wal"), Path(str(live_db) + "-shm")):
            try:
                if p.exists():
                    p.unlink()
            except OSError:
                pass
        try:
            if moved_old_db and old_db.exists():
                _move_path(old_db, live_db)
            if placed_new_uploads and UPLOAD_DIR.exists():
                shutil.rmtree(str(UPLOAD_DIR), ignore_errors=True)
            if moved_old_uploads and old_uploads.exists():
                _move_path(old_uploads, UPLOAD_DIR)
        except Exception as rollback_exc:
            raise HTTPException(
                status_code=500,
                detail=f"Restore failed and automatic rollback encountered an error: {rollback_exc}. A pre-restore safety backup is saved on the server.",
            )
        finally:
            engine.dispose()
        raise HTTPException(
            status_code=500,
            detail=f"Restore failed; your previous data was rolled back automatically. ({exc})",
        )

    if old_uploads.exists():
        shutil.rmtree(str(old_uploads), ignore_errors=True)
    try:
        if old_db.exists():
            old_db.unlink()
    except OSError:
        pass
    _remove_sidecars(old_db)
    return restored


def restore_from_upload(upload: UploadFile, confirm: str) -> dict[str, Any]:
    global _restore_active
    if (confirm or "").strip() != "RESTORE":
        raise HTTPException(status_code=400, detail="Confirmation text must be RESTORE.")

    if not _restore_lock.acquire(blocking=False):
        raise HTTPException(status_code=409, detail="A restore is already in progress.")

    work_root: Optional[Path] = None
    try:
        # Upload and validate in a staging folder first without interrupting normal app usage.
        try:
            work_root = Path(tempfile.mkdtemp(prefix=".crabtrack-restore-", dir=str(data_dir())))
        except OSError:
            work_root = Path(tempfile.mkdtemp(prefix=".crabtrack-restore-"))

        upload_zip = work_root / "upload.zip"
        _save_upload_to_disk(upload, upload_zip)

        staging_dir = work_root / "staging"
        manifest, warnings = _validate_and_extract(upload_zip, staging_dir)

        # Safety snapshot of current live data (atomic file replace) before pausing requests.
        _build_pre_restore_snapshot()

        # Brief critical section: pause API requests, drain in-flight ones, swap DB + uploads, migrate/init.
        with _state_cond:
            _restore_active = True
        try:
            if not _wait_for_other_requests(timeout_seconds=20.0):
                raise HTTPException(
                    status_code=503,
                    detail="Other requests are still running; please try the restore again in a moment.",
                )
            restored = apply_restore(staging_dir)
        finally:
            with _state_cond:
                _restore_active = False
                _state_cond.notify_all()

        return {
            "ok": True,
            "restored": restored,
            "warnings": warnings,
            "pre_restore_saved": True,
            "backup_created_at": manifest.get("created_at"),
            "backup_app_version": manifest.get("app_version"),
        }
    finally:
        if work_root is not None:
            shutil.rmtree(str(work_root), ignore_errors=True)
        _restore_lock.release()
