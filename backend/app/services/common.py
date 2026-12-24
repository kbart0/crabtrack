import ipaddress
import re
from typing import Any

from fastapi import HTTPException
from sqlmodel import Session, select

from ..models import Attachment, ChangeHistory

MAC_RE = re.compile(r"^([0-9A-Fa-f]{2}([-:])){5}[0-9A-Fa-f]{2}$|^[0-9A-Fa-f]{4}(\.[0-9A-Fa-f]{4}){2}$|^[0-9A-Fa-f]{12}$")
FQDN_RE = re.compile(r"^(?=.{1,253}$)(?!-)([A-Za-z0-9-]{1,63}\.)+[A-Za-z]{2,63}$")


def normalize_empty(value: Any) -> Any:
    if isinstance(value, str):
        v = value.strip()
        return v if v != "" else None
    return value


def validate_ip(value: str | None, field_name: str) -> None:
    if value is None:
        return
    try:
        ipaddress.ip_address(value)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"{field_name} must be a valid IP address") from e


def validate_fqdn(value: str | None, field_name: str) -> None:
    if value is None:
        return
    if not FQDN_RE.match(value):
        raise HTTPException(status_code=400, detail=f"{field_name} must be a valid FQDN")


def validate_mac(value: str | None, field_name: str) -> None:
    if value is None:
        return
    if not MAC_RE.match(value):
        raise HTTPException(status_code=400, detail=f"{field_name} must be a valid MAC address")


def get_or_404(session: Session, model: type, obj_id: int):
    obj = session.get(model, obj_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Not found")
    return obj


def list_attachments(session: Session, owner_type: str, owner_id: int) -> list[Attachment]:
    return list(session.exec(
        select(Attachment)
        .where(Attachment.owner_type == owner_type, Attachment.owner_id == owner_id)
        .order_by(Attachment.uploaded_at.desc(), Attachment.id.desc())
    ).all())


def list_history(session: Session, entity_type: str, entity_id: int) -> list[ChangeHistory]:
    return list(session.exec(
        select(ChangeHistory)
        .where(ChangeHistory.entity_type == entity_type, ChangeHistory.entity_id == entity_id)
        .order_by(ChangeHistory.changed_at.desc(), ChangeHistory.id.desc())
    ).all())


def delete_attachments_for_owner(session: Session, owner_type: str, owner_id: int) -> list[str]:
    rows = list_attachments(session, owner_type, owner_id)
    paths = [r.stored_path for r in rows]
    for r in rows:
        session.delete(r)
    return paths
