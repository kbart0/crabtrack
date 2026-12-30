import csv
import io
import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select

from ..db import get_session
from ..models import HomeAsset
from ..schemas import HomeAssetCreate, HomeAssetOut, HomeAssetUpdate, HistoryEntryOut, AttachmentOut, ImportResult
from ..services.common import get_or_404, list_attachments, list_history, normalize_empty, delete_attachments_for_owner
from ..services.csv_import import import_csv_rows
from ..services.history import creation_changes, diff_models, record_history
from ..services.options import register_options_for_record
from ..services.storage import delete_file

router = APIRouter(prefix="/api/home-assets", tags=["home-assets"])

FIELDS = [
    "name","category","location","make","model","style","serial_number","purchased_from",
    "purchase_price","purchase_date","lifetime_warranty","warranty_expires","warranty_details","url","notes","archived"
]


def _normalize_payload(data: dict) -> dict:
    out = {k: normalize_empty(v) for k, v in data.items()}
    # warranty rule
    if out.get("lifetime_warranty"):
        out["warranty_expires"] = None
    # required already validated, but keep consistent
    return out


def _serialize(obj: HomeAsset, session: Session) -> HomeAssetOut:
    attachments = [AttachmentOut.model_validate(a.model_dump()) for a in list_attachments(session, "home_asset", obj.id)]
    return HomeAssetOut(**obj.model_dump(), attachments=attachments)


@router.get("", response_model=list[HomeAssetOut])
def list_home_assets(
    archived: str = Query("active", pattern="^(active|archived|all)$"),
    q: Optional[str] = None,
    sort: str = Query("name"),
    dir: str = Query("asc", pattern="^(asc|desc)$"),
    session: Session = Depends(get_session),
):
    stmt = select(HomeAsset)
    if archived == "active":
        stmt = stmt.where(HomeAsset.archived == False)  # noqa: E712
    elif archived == "archived":
        stmt = stmt.where(HomeAsset.archived == True)  # noqa: E712
    rows = list(session.exec(stmt).all())

    if q:
        ql = q.lower().strip()
        def hay(a: HomeAsset):
            return " ".join([
                str(a.name or ""), str(a.category or ""), str(a.location or ""), str(a.make or ""), str(a.model or ""),
                str(a.serial_number or ""), str(a.purchased_from or ""), str(a.notes or ""), str(a.url or "")
            ]).lower()
        rows = [r for r in rows if ql in hay(r)]

    sort_key_map = {
        "name": lambda r: (r.name or "").lower(),
        "category": lambda r: (r.category or "").lower(),
        "location": lambda r: (r.location or "").lower(),
        "updated_at": lambda r: r.updated_at,
        "purchase_date": lambda r: r.purchase_date or "",
    }
    key = sort_key_map.get(sort, sort_key_map["name"])
    rows.sort(key=key, reverse=(dir == "desc"))
    return [_serialize(r, session) for r in rows]


@router.post("", response_model=HomeAssetOut)
def create_home_asset(payload: HomeAssetCreate, session: Session = Depends(get_session)):
    data = _normalize_payload(payload.model_dump())
    obj = HomeAsset(**data)
    obj.updated_at = datetime.utcnow()
    session.add(obj)
    register_options_for_record(session, "home_assets", data)
    session.commit()
    session.refresh(obj)
    record_history(session, entity_type="home_asset", entity_id=obj.id, action="created", changes=creation_changes(obj, FIELDS))
    session.commit()
    session.refresh(obj)
    return _serialize(obj, session)


@router.get("/export")
def export_home_assets(
    archived: str = Query("all", pattern="^(active|archived|all)$"),
    q: Optional[str] = None,
    sort: str = Query("name"),
    dir: str = Query("asc", pattern="^(asc|desc)$"),
    session: Session = Depends(get_session),
):
    items = list_home_assets(archived=archived, q=q, sort=sort, dir=dir, session=session)
    buf = io.StringIO()
    fieldnames = ["id"] + FIELDS + ["created_at","updated_at"]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for item in items:
        row = item.model_dump()
        for k in list(row.keys()):
            if k not in fieldnames:
                row.pop(k, None)
        writer.writerow(row)
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=home-assets.csv"})


@router.post("/import", response_model=ImportResult)
def import_home_assets(file: UploadFile = File(...), session: Session = Depends(get_session)):
    return import_csv_rows(
        session=session,
        file=file,
        model=HomeAsset,
        create_schema=HomeAssetCreate,
        entity_type="home_asset",
        allowed_fields=set(FIELDS),
        fields=FIELDS,
        normalize=_normalize_payload,
    )


@router.get("/{asset_id}", response_model=HomeAssetOut)
def get_home_asset(asset_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, HomeAsset, asset_id)
    return _serialize(obj, session)


@router.put("/{asset_id}", response_model=HomeAssetOut)
def update_home_asset(asset_id: int, payload: HomeAssetUpdate, session: Session = Depends(get_session)):
    obj = get_or_404(session, HomeAsset, asset_id)
    data = _normalize_payload(payload.model_dump())
    changes = diff_models(obj, data, FIELDS)
    for k, v in data.items():
        setattr(obj, k, v)
    from datetime import datetime
    obj.updated_at = datetime.utcnow()
    session.add(obj)
    if changes:
        record_history(session, entity_type="home_asset", entity_id=obj.id, action="updated", changes=changes)
    register_options_for_record(session, "home_assets", data)
    session.commit()
    session.refresh(obj)
    return _serialize(obj, session)


@router.post("/{asset_id}/archive", response_model=HomeAssetOut)
def archive_home_asset(asset_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, HomeAsset, asset_id)
    if not obj.archived:
        obj.archived = True
        from datetime import datetime
        obj.updated_at = datetime.utcnow()
        session.add(obj)
        record_history(session, entity_type="home_asset", entity_id=obj.id, action="archived", changes=[{"field":"archived","old":False,"new":True}])
        session.commit()
        session.refresh(obj)
    return _serialize(obj, session)


@router.post("/{asset_id}/unarchive", response_model=HomeAssetOut)
def unarchive_home_asset(asset_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, HomeAsset, asset_id)
    if obj.archived:
        obj.archived = False
        from datetime import datetime
        obj.updated_at = datetime.utcnow()
        session.add(obj)
        record_history(session, entity_type="home_asset", entity_id=obj.id, action="unarchived", changes=[{"field":"archived","old":True,"new":False}])
        session.commit()
        session.refresh(obj)
    return _serialize(obj, session)


@router.delete("/{asset_id}")
def delete_home_asset(asset_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, HomeAsset, asset_id)
    paths = delete_attachments_for_owner(session, "home_asset", obj.id)
    # keep history? remove it too for clean delete
    for h in list_history(session, "home_asset", obj.id):
        session.delete(h)
    session.delete(obj)
    session.commit()
    for p in paths:
        delete_file(p)
    return {"ok": True}


@router.get("/{asset_id}/history", response_model=list[HistoryEntryOut])
def home_asset_history(asset_id: int, session: Session = Depends(get_session)):
    get_or_404(session, HomeAsset, asset_id)
    rows = list_history(session, "home_asset", asset_id)
    out = []
    for r in rows:
        try:
            changes = json.loads(r.changes_json or "[]")
        except Exception:
            changes = []
        out.append(HistoryEntryOut(id=r.id, entity_type=r.entity_type, entity_id=r.entity_id, action=r.action, changed_at=r.changed_at, changes=changes))
    return out
