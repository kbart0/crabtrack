from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import FileResponse

from ..services import backup

router = APIRouter(prefix="/api/backup", tags=["backup"])


@router.get("/export")
def export_backup() -> FileResponse:
    return backup.export_backup_response()


@router.get("/status")
def backup_status():
    return backup.status_info()


@router.get("/pre-restore")
def download_pre_restore() -> FileResponse:
    return backup.pre_restore_download_response()


@router.post("/restore")
def restore_backup(file: UploadFile = File(...), confirm: str = Form("")):
    return backup.restore_from_upload(file, confirm)
