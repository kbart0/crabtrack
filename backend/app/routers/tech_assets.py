import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select
import csv, io

from ..db import get_session
from ..models import TechAsset
from ..schemas import TechAssetCreate, TechAssetOut, TechAssetUpdate, HistoryEntryOut, AttachmentOut, ImportResult
from ..services.common import (
    get_or_404, list_attachments, list_history, normalize_empty,
    delete_attachments_for_owner, validate_ip, validate_fqdn, validate_mac,
)
from ..services.csv_import import import_csv_rows
from ..services.history import creation_changes, diff_models, record_history
from ..services.options import register_options_for_record
from ..services.storage import delete_file

router = APIRouter(prefix="/api/tech-assets", tags=["tech-assets"])

FIELDS = [
    "hostname","category","location","make","model","serial_number",
    "ip_address","internal_dns","tailscale_ip","tailscale_dns","mac_address",
    "os","cpu","ram","disk","notes","archived"
]


def _normalize_payload(data: dict) -> dict:
    out = {k: normalize_empty(v) for k, v in data.items()}
    # validate network-ish fields when provided
    validate_ip(out.get("ip_address"), "IP Address")
    validate_ip(out.get("tailscale_ip"), "Tailscale IP")
    validate_fqdn(out.get("internal_dns"), "Internal DNS")
    validate_fqdn(out.get("tailscale_dns"), "Tailscale DNS")
    validate_mac(out.get("mac_address"), "MAC Address")
    return out


def _serialize(obj: TechAsset, session: Session) -> TechAssetOut:
    attachments = [AttachmentOut.model_validate(a.model_dump()) for a in list_attachments(session, "tech_asset", obj.id)]
    return TechAssetOut(**obj.model_dump(), attachments=attachments)


@router.get("", response_model=list[TechAssetOut])
def list_tech_assets(
    archived: str = Query("active", pattern="^(active|archived|all)$"),
    q: Optional[str] = None,
    sort: str = Query("hostname"),
    dir: str = Query("asc", pattern="^(asc|desc)$"),
    session: Session = Depends(get_session),
):
    stmt = select(TechAsset)
    if archived == "active":
        stmt = stmt.where(TechAsset.archived == False)  # noqa: E712
    elif archived == "archived":
        stmt = stmt.where(TechAsset.archived == True)  # noqa: E712
    rows = list(session.exec(stmt).all())

    if q:
        ql = q.lower().strip()
        def hay(a: TechAsset):
            return " ".join([
                str(a.hostname or ""), str(a.category or ""), str(a.location or ""), str(a.make or ""), str(a.model or ""),
                str(a.serial_number or ""), str(a.ip_address or ""), str(a.internal_dns or ""), str(a.tailscale_ip or ""),
                str(a.tailscale_dns or ""), str(a.mac_address or ""), str(a.os or ""), str(a.notes or "")
            ]).lower()
        rows = [r for r in rows if ql in hay(r)]

    sort_key_map = {
        "hostname": lambda r: (r.hostname or "").lower(),
        "category": lambda r: (r.category or "").lower(),
        "location": lambda r: (r.location or "").lower(),
        "ip_address": lambda r: (r.ip_address or "").lower(),
        "updated_at": lambda r: r.updated_at,
    }
    key = sort_key_map.get(sort, sort_key_map["hostname"])
    rows.sort(key=key, reverse=(dir == "desc"))
    return [_serialize(r, session) for r in rows]


@router.post("", response_model=TechAssetOut)
def create_tech_asset(payload: TechAssetCreate, session: Session = Depends(get_session)):
    data = _normalize_payload(payload.model_dump())
    obj = TechAsset(**data)
    obj.updated_at = datetime.utcnow()
    session.add(obj)
    register_options_for_record(session, "tech_assets", data)
    session.commit()
    session.refresh(obj)
    record_history(session, entity_type="tech_asset", entity_id=obj.id, action="created", changes=creation_changes(obj, FIELDS))
    session.commit()
    session.refresh(obj)
    return _serialize(obj, session)


@router.get("/export")
def export_tech_assets(
    archived: str = Query("all", pattern="^(active|archived|all)$"),
    q: Optional[str] = None,
    sort: str = Query("hostname"),
    dir: str = Query("asc", pattern="^(asc|desc)$"),
    session: Session = Depends(get_session),
):
    items = list_tech_assets(archived=archived, q=q, sort=sort, dir=dir, session=session)
    buf = io.StringIO()
    fieldnames = ["id"] + FIELDS + ["created_at","updated_at"]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for item in items:
        row = item.model_dump()
        row = {k: row.get(k) for k in fieldnames}
        writer.writerow(row)
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=tech-assets.csv"})


@router.post("/import", response_model=ImportResult)
def import_tech_assets(file: UploadFile = File(...), session: Session = Depends(get_session)):
    return import_csv_rows(
        session=session,
        file=file,
        model=TechAsset,
        create_schema=TechAssetCreate,
        entity_type="tech_asset",
        allowed_fields=set(FIELDS),
        fields=FIELDS,
        normalize=_normalize_payload,
    )


@router.get("/{asset_id}", response_model=TechAssetOut)
def get_tech_asset(asset_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, TechAsset, asset_id)
    return _serialize(obj, session)


@router.put("/{asset_id}", response_model=TechAssetOut)
def update_tech_asset(asset_id: int, payload: TechAssetUpdate, session: Session = Depends(get_session)):
    obj = get_or_404(session, TechAsset, asset_id)
    data = _normalize_payload(payload.model_dump())
    changes = diff_models(obj, data, FIELDS)
    for k, v in data.items():
        setattr(obj, k, v)
    obj.updated_at = datetime.utcnow()
    session.add(obj)
    if changes:
        record_history(session, entity_type="tech_asset", entity_id=obj.id, action="updated", changes=changes)
    register_options_for_record(session, "tech_assets", data)
    session.commit()
    session.refresh(obj)
    return _serialize(obj, session)


@router.post("/{asset_id}/archive", response_model=TechAssetOut)
def archive_tech_asset(asset_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, TechAsset, asset_id)
    if not obj.archived:
        obj.archived = True
        obj.updated_at = datetime.utcnow()
        session.add(obj)
        record_history(session, entity_type="tech_asset", entity_id=obj.id, action="archived", changes=[{"field":"archived","old":False,"new":True}])
        session.commit()
        session.refresh(obj)
    return _serialize(obj, session)


@router.post("/{asset_id}/unarchive", response_model=TechAssetOut)
def unarchive_tech_asset(asset_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, TechAsset, asset_id)
    if obj.archived:
        obj.archived = False
        obj.updated_at = datetime.utcnow()
        session.add(obj)
        record_history(session, entity_type="tech_asset", entity_id=obj.id, action="unarchived", changes=[{"field":"archived","old":True,"new":False}])
        session.commit()
        session.refresh(obj)
    return _serialize(obj, session)


@router.delete("/{asset_id}")
def delete_tech_asset(asset_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, TechAsset, asset_id)
    paths = delete_attachments_for_owner(session, "tech_asset", obj.id)
    for h in list_history(session, "tech_asset", obj.id):
        session.delete(h)
    session.delete(obj)
    session.commit()
    for p in paths:
        delete_file(p)
    return {"ok": True}


@router.get("/{asset_id}/history", response_model=list[HistoryEntryOut])
def tech_asset_history(asset_id: int, session: Session = Depends(get_session)):
    get_or_404(session, TechAsset, asset_id)
    rows = list_history(session, "tech_asset", asset_id)
    out = []
    for r in rows:
        try:
            changes = json.loads(r.changes_json or "[]")
        except Exception:
            changes = []
        out.append(HistoryEntryOut(id=r.id, entity_type=r.entity_type, entity_id=r.entity_id, action=r.action, changed_at=r.changed_at, changes=changes))
    return out
