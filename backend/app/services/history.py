import json
from datetime import date, datetime
from typing import Any

from sqlmodel import Session

from ..models import ChangeHistory


def _normalize(value: Any) -> Any:
    if isinstance(value, datetime):
        # store as ISO; assume UTC from app
        return value.replace(microsecond=0).isoformat() + "Z"
    if isinstance(value, date):
        return value.isoformat()
    return value


def diff_models(old: Any, new_data: dict[str, Any], fields: list[str]) -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []
    for field in fields:
        old_val = _normalize(getattr(old, field, None))
        new_val = _normalize(new_data.get(field))
        # treat empty string and None as equivalent for optional text fields? keep exact for clarity except trim handled earlier
        if old_val != new_val:
            changes.append({"field": field, "old": old_val, "new": new_val})
    return changes


def creation_changes(obj: Any, fields: list[str]) -> list[dict[str, Any]]:
    """Diffs for a newly created row: every populated field (None -> value)."""
    changes: list[dict[str, Any]] = []
    for field in fields:
        value = getattr(obj, field, None)
        # Skip unset/blank optional fields and default-false booleans to avoid noise
        if value is None or value == "" or value is False:
            continue
        changes.append({"field": field, "old": None, "new": _normalize(value)})
    return changes


def record_history(
    session: Session,
    *,
    entity_type: str,
    entity_id: int,
    action: str,
    changes: list[dict[str, Any]] | None = None,
) -> None:
    entry = ChangeHistory(
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        changes_json=json.dumps(changes or []),
    )
    session.add(entry)
