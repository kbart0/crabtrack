"""Shared CSV parsing and import helpers for Home Assets, Tech Assets, and Bills."""

import csv
import io
import re
import types
from datetime import date, datetime
from typing import Any, Union, get_args, get_origin

from fastapi import HTTPException, UploadFile
from pydantic import BaseModel, ValidationError
from sqlmodel import Session

from ..schemas import ImportResult, ImportRowError
from .history import record_history

MAX_CSV_BYTES = 5 * 1024 * 1024

# Aliases for friendly/exported column labels that include units or extra punctuation.
HEADER_ALIASES = {
    "amount_usd": "amount",
    "purchase_price_usd": "purchase_price",
    "due_day_1_31": "due_day",
    "autopay_enabled": "autopay",
    "ip": "ip_address",
    "internal_dns_name": "internal_dns",
    "tailscale_dns_name": "tailscale_dns",
    "mac": "mac_address",
}


def normalize_header(name: str) -> str:
    key = re.sub(r"[^a-z0-9]+", "_", (name or "").strip().lower()).strip("_")
    return HEADER_ALIASES.get(key, key)


def parse_bool(value: str, field_name: str) -> bool:
    v = value.strip().lower()
    if v in {"true", "yes", "y", "1", "on"}:
        return True
    if v in {"false", "no", "n", "0", "off", ""}:
        return False
    raise ValueError(f"{field_name} must be Yes/No or True/False")


def parse_float(value: str, field_name: str) -> float:
    cleaned = value.strip().replace("$", "").replace(",", "").strip()
    try:
        return float(cleaned)
    except ValueError as e:
        raise ValueError(f"{field_name} must be a number") from e


def parse_int(value: str, field_name: str) -> int:
    try:
        return int(value.strip())
    except ValueError as e:
        raise ValueError(f"{field_name} must be a whole number") from e


def parse_date(value: str, field_name: str) -> date:
    text = value.strip()
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%m-%d-%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"{field_name} must be a date (YYYY-MM-DD)")


def _coerce(value: Any, annotation: Any, field_name: str) -> Any:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    origin = get_origin(annotation)
    args = get_args(annotation)
    if origin in (Union, types.UnionType):
        non_none = [a for a in args if a is not type(None)]
        if len(non_none) == 1:
            return _coerce(value, non_none[0], field_name)
    if annotation is bool:
        return parse_bool(str(value), field_name)
    if annotation is int:
        return parse_int(str(value), field_name)
    if annotation is float:
        return parse_float(str(value), field_name)
    if annotation is date:
        return parse_date(str(value), field_name)
    return str(value).strip() or None


def read_csv_rows(file: UploadFile, allowed_fields: set[str]) -> list[tuple[int, dict[str, str]]]:
    raw = file.file.read(MAX_CSV_BYTES + 1)
    if len(raw) > MAX_CSV_BYTES:
        raise HTTPException(status_code=400, detail="CSV file is too large (5 MB maximum)")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = raw.decode("cp1252")
        except UnicodeDecodeError as e:
            raise HTTPException(status_code=400, detail="CSV file could not be decoded as text") from e

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file is empty or missing headers")

    mapping: dict[str, str] = {}
    for header in reader.fieldnames:
        key = normalize_header(header)
        if key in allowed_fields and key not in mapping:
            mapping[header] = key

    if not mapping:
        raise HTTPException(
            status_code=400,
            detail="CSV has no recognized columns. Export CSV from this page for a template.",
        )

    rows: list[tuple[int, dict[str, str]]] = []
    for line_no, row in enumerate(reader, start=2):
        cleaned = {}
        for header, key in mapping.items():
            value = row.get(header)
            if value is not None and str(value).strip() != "":
                cleaned[key] = str(value).strip()
        if cleaned:
            rows.append((line_no, cleaned))
    return rows


def format_error(exc: Exception) -> str:
    if isinstance(exc, ValidationError):
        parts = []
        for err in exc.errors()[:3]:
            loc = ".".join(str(p) for p in err.get("loc", []))
            parts.append(f"{loc}: {err.get('msg', 'invalid')}" if loc else err.get("msg", "invalid"))
        return "; ".join(parts)
    if isinstance(exc, HTTPException):
        return str(exc.detail)
    return str(exc) or "Invalid row"


def coerce_row(raw: dict[str, str], schema: type[BaseModel]) -> dict[str, Any]:
    fields = schema.model_fields
    out: dict[str, Any] = {}
    for key, value in raw.items():
        if key in fields:
            out[key] = _coerce(value, fields[key].annotation, key)
    return out


def import_csv_rows(
    *,
    session: Session,
    file: UploadFile,
    model: type,
    create_schema: type[BaseModel],
    entity_type: str,
    allowed_fields: set[str],
    key_fields: list[str],
    normalize: Any,
) -> ImportResult:
    rows = read_csv_rows(file, allowed_fields)
    imported = 0
    errors: list[ImportRowError] = []

    for line_no, raw in rows:
        try:
            data = coerce_row(raw, create_schema)
            payload = create_schema(**data)
            clean = normalize(payload.model_dump())
            obj = model(**clean)
            obj.updated_at = datetime.utcnow()
            session.add(obj)
            session.flush()
            record_history(
                session,
                entity_type=entity_type,
                entity_id=obj.id,
                action="created",
                changes=[
                    {
                        "field": k,
                        "old": None,
                        "new": getattr(obj, k).isoformat() if hasattr(getattr(obj, k), "isoformat") else getattr(obj, k),
                    }
                    for k in key_fields
                ],
            )
            session.commit()
            imported += 1
        except Exception as e:
            session.rollback()
            errors.append(ImportRowError(row=line_no, reason=format_error(e)))

    return ImportResult(imported=imported, skipped=len(errors), errors=errors)
