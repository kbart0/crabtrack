from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlmodel import Session

from ..db import get_session
from ..models import Attachment, HomeAsset, TechAsset
from ..schemas import AttachmentOut
from ..services.common import get_or_404
from ..services.storage import delete_file, save_upload, validate_photo

router = APIRouter(prefix="/api", tags=["attachments"])

OWNER_MAP = {
    "home_asset": HomeAsset,
    "tech_asset": TechAsset,
}


def _get_owner(session: Session, owner_type: str, owner_id: int):
    model = OWNER_MAP.get(owner_type)
    if not model:
        raise HTTPException(status_code=400, detail="Invalid owner type")
    return get_or_404(session, model, owner_id)


@router.post("/{owner_type}/{owner_id}/attachments", response_model=AttachmentOut)
async def upload_attachment(
    owner_type: str,
    owner_id: int,
    kind: str = Form("attachment"),
    file: UploadFile = File(...),
    session: Session = Depends(get_session),
):
    _get_owner(session, owner_type, owner_id)
    if kind not in ("photo", "attachment"):
        raise HTTPException(status_code=400, detail="Invalid attachment kind")
    if owner_type == "tech_asset" and kind == "photo":
        raise HTTPException(status_code=400, detail="Tech assets do not support photos")
    if kind == "photo":
        validate_photo(file)

    stored_path, size = save_upload(owner_type, owner_id, file)
    row = Attachment(
        owner_type=owner_type,
        owner_id=owner_id,
        kind=kind,
        original_name=file.filename or "upload",
        stored_path=stored_path,
        content_type=file.content_type,
        size_bytes=size,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return AttachmentOut.model_validate(row.model_dump())


@router.get("/attachments/{attachment_id}")
def download_attachment(attachment_id: int, download: bool = False, session: Session = Depends(get_session)):
    row = get_or_404(session, Attachment, attachment_id)
    return FileResponse(
        path=row.stored_path,
        filename=row.original_name,
        media_type=row.content_type or "application/octet-stream",
        content_disposition_type="attachment" if download else "inline",
    )


@router.delete("/attachments/{attachment_id}")
def delete_attachment(attachment_id: int, session: Session = Depends(get_session)):
    row = get_or_404(session, Attachment, attachment_id)
    path = row.stored_path
    session.delete(row)
    session.commit()
    delete_file(path)
    return {"ok": True}
