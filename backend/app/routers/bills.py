import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select
import csv, io

from ..db import get_session
from ..models import Bill
from ..schemas import BillCreate, BillOut, BillUpdate, HistoryEntryOut, ImportResult
from ..services.common import get_or_404, list_history, normalize_empty
from ..services.csv_import import import_csv_rows
from ..services.history import creation_changes, diff_models, record_history
from ..services.options import register_options_for_record

router = APIRouter(prefix="/api/bills", tags=["bills"])

FIELDS = [
    "name","category","amount","due_day","renewal_date","frequency","autopay","notes","archived"
]


def _normalize_payload(data: dict) -> dict:
    out = {k: normalize_empty(v) for k, v in data.items()}
    if out.get("frequency") is None:
        out["frequency"] = "Monthly"
    return out


def _serialize(obj: Bill) -> BillOut:
    return BillOut(**obj.model_dump())


@router.get("", response_model=list[BillOut])
def list_bills(
    archived: str = Query("active", pattern="^(active|archived|all)$"),
    q: Optional[str] = None,
    sort: str = Query("name"),
    dir: str = Query("asc", pattern="^(asc|desc)$"),
    session: Session = Depends(get_session),
):
    stmt = select(Bill)
    if archived == "active":
        stmt = stmt.where(Bill.archived == False)  # noqa: E712
    elif archived == "archived":
        stmt = stmt.where(Bill.archived == True)  # noqa: E712
    rows = list(session.exec(stmt).all())

    if q:
        ql = q.lower().strip()
        def hay(a: Bill):
            return " ".join([
                str(a.name or ""), str(a.category or ""), str(a.amount or ""), str(a.frequency or ""),
                str(a.notes or ""), str(a.due_day or ""), "yes" if a.autopay else "no"
            ]).lower()
        rows = [r for r in rows if ql in hay(r)]

    sort_key_map = {
        "name": lambda r: (r.name or "").lower(),
        "category": lambda r: (r.category or "").lower(),
        "amount": lambda r: float(r.amount or 0),
        "frequency": lambda r: (r.frequency or "").lower(),
        "autopay": lambda r: bool(r.autopay),
        "due_day": lambda r: (r.due_day if r.due_day is not None else 99),
        "updated_at": lambda r: r.updated_at,
    }
    key = sort_key_map.get(sort, sort_key_map["name"])
    rows.sort(key=key, reverse=(dir == "desc"))
    return [_serialize(r) for r in rows]


@router.post("", response_model=BillOut)
def create_bill(payload: BillCreate, session: Session = Depends(get_session)):
    data = _normalize_payload(payload.model_dump())
    obj = Bill(**data)
    obj.updated_at = datetime.utcnow()
    session.add(obj)
    register_options_for_record(session, "bills", data)
    session.commit()
    session.refresh(obj)
    record_history(session, entity_type="bill", entity_id=obj.id, action="created", changes=creation_changes(obj, FIELDS))
    session.commit()
    session.refresh(obj)
    return _serialize(obj)


@router.get("/export")
def export_bills(
    archived: str = Query("all", pattern="^(active|archived|all)$"),
    q: Optional[str] = None,
    sort: str = Query("name"),
    dir: str = Query("asc", pattern="^(asc|desc)$"),
    session: Session = Depends(get_session),
):
    items = list_bills(archived=archived, q=q, sort=sort, dir=dir, session=session)
    buf = io.StringIO()
    fieldnames = ["id"] + FIELDS + ["created_at","updated_at"]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for item in items:
        row = item.model_dump()
        row = {k: row.get(k) for k in fieldnames}
        writer.writerow(row)
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=bills.csv"})


@router.post("/import", response_model=ImportResult)
def import_bills(file: UploadFile = File(...), session: Session = Depends(get_session)):
    return import_csv_rows(
        session=session,
        file=file,
        model=Bill,
        create_schema=BillCreate,
        entity_type="bill",
        allowed_fields=set(FIELDS),
        fields=FIELDS,
        normalize=_normalize_payload,
    )


@router.get("/{bill_id}", response_model=BillOut)
def get_bill(bill_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, Bill, bill_id)
    return _serialize(obj)


@router.put("/{bill_id}", response_model=BillOut)
def update_bill(bill_id: int, payload: BillUpdate, session: Session = Depends(get_session)):
    obj = get_or_404(session, Bill, bill_id)
    data = _normalize_payload(payload.model_dump())
    changes = diff_models(obj, data, FIELDS)
    for k, v in data.items():
        setattr(obj, k, v)
    obj.updated_at = datetime.utcnow()
    session.add(obj)
    if changes:
        record_history(session, entity_type="bill", entity_id=obj.id, action="updated", changes=changes)
    register_options_for_record(session, "bills", data)
    session.commit()
    session.refresh(obj)
    return _serialize(obj)


@router.post("/{bill_id}/archive", response_model=BillOut)
def archive_bill(bill_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, Bill, bill_id)
    if not obj.archived:
        obj.archived = True
        obj.updated_at = datetime.utcnow()
        session.add(obj)
        record_history(session, entity_type="bill", entity_id=obj.id, action="archived", changes=[{"field":"archived","old":False,"new":True}])
        session.commit()
        session.refresh(obj)
    return _serialize(obj)


@router.post("/{bill_id}/unarchive", response_model=BillOut)
def unarchive_bill(bill_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, Bill, bill_id)
    if obj.archived:
        obj.archived = False
        obj.updated_at = datetime.utcnow()
        session.add(obj)
        record_history(session, entity_type="bill", entity_id=obj.id, action="unarchived", changes=[{"field":"archived","old":True,"new":False}])
        session.commit()
        session.refresh(obj)
    return _serialize(obj)


@router.delete("/{bill_id}")
def delete_bill(bill_id: int, session: Session = Depends(get_session)):
    obj = get_or_404(session, Bill, bill_id)
    for h in list_history(session, "bill", obj.id):
        session.delete(h)
    session.delete(obj)
    session.commit()
    return {"ok": True}


@router.get("/{bill_id}/history", response_model=list[HistoryEntryOut])
def bill_history(bill_id: int, session: Session = Depends(get_session)):
    get_or_404(session, Bill, bill_id)
    rows = list_history(session, "bill", bill_id)
    out = []
    for r in rows:
        try:
            changes = json.loads(r.changes_json or "[]")
        except Exception:
            changes = []
        out.append(HistoryEntryOut(id=r.id, entity_type=r.entity_type, entity_id=r.entity_id, action=r.action, changed_at=r.changed_at, changes=changes))
    return out
