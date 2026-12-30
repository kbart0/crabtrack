"""Configurable category/location options and pill colors."""

import json
import re
from typing import Any, Optional

from sqlalchemy import func
from sqlmodel import Session, select

from ..models import AppSetting, Bill, HomeAsset, PillOption, TechAsset

DEFAULTS = {
    "home_assets": {
        "category": ["Appliance", "Electronic", "Furniture", "Other", "Tool"],
        "location": ["Basement", "Bedroom", "Full Bathroom", "Garage", "Half Bathroom", "Hall Closet", "Kitchen", "Living Room", "Office"],
    },
    "tech_assets": {
        "category": ["Computer", "IOT", "Network", "Portable", "Server", "Virtual"],
        "location": ["Basement", "Cloud", "Kitchen", "Living Room", "Office"],
    },
    "bills": {
        "category": ["Dev", "Home", "Insurance", "Media", "Payment", "Shopping", "Software", "Utility", "Work"],
        "frequency": ["As You Go", "Every 2 Weeks", "Monthly", "Quarterly", "Yearly"],
    },
}

# Which option kinds are customizable in Settings per section.
SCOPE_KINDS: dict[str, tuple[str, ...]] = {
    "home_assets": ("category", "location"),
    "tech_assets": ("category", "location"),
    "bills": ("category",),
}

GENERAL_PILL_COLOR_KEYS: tuple[str, ...] = (
    "status_active",
    "status_archived",
    "autopay_yes",
    "autopay_no",
    "frequency",
    "type_home",
    "type_tech",
    "type_bills",
)

HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
SEED_FLAG_KEY = "options_seeded"
PILL_COLORS_KEY = "pill_colors"

_MODEL_FOR_SCOPE: dict[str, Any] = {
    "home_assets": HomeAsset,
    "tech_assets": TechAsset,
    "bills": Bill,
}


def clean_hex_color(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    v = value.strip().lower()
    if not v:
        return None
    if not HEX_COLOR_RE.match(v):
        raise ValueError("Color must be a 6-digit hex value like #3b82f6")
    return v


def find_option(session: Session, scope: str, kind: str, name: str, exclude_id: Optional[int] = None) -> Optional[PillOption]:
    clean = (name or "").strip()
    if not clean:
        return None
    stmt = (
        select(PillOption)
        .where(PillOption.scope == scope)
        .where(PillOption.kind == kind)
        .where(func.lower(PillOption.name) == clean.lower())
    )
    if exclude_id is not None:
        stmt = stmt.where(PillOption.id != exclude_id)
    return session.exec(stmt).first()


def ensure_option(session: Session, scope: str, kind: str, name: Any) -> None:
    """Ensure a category/location value exists in the configurable option list (without committing)."""
    if kind not in SCOPE_KINDS.get(scope, ()):
        return
    clean = str(name or "").strip()
    if not clean:
        return
    if find_option(session, scope, kind, clean) is None:
        session.add(PillOption(scope=scope, kind=kind, name=clean, color=None))
        session.flush()


def register_options_for_record(session: Session, scope: str, data: dict[str, Any]) -> None:
    for kind in SCOPE_KINDS.get(scope, ()):
        if data.get(kind):
            ensure_option(session, scope, kind, data[kind])


def _distinct_values(session: Session, model: Any, attr: str) -> list[str]:
    column = getattr(model, attr)
    rows = session.exec(select(column).where(column.is_not(None))).all()
    out = set()
    for r in rows:
        if isinstance(r, str) and r.strip():
            out.add(r.strip())
    return sorted(out, key=str.lower)


def seed_options(engine: Any) -> None:
    """Seed default + existing DB category/location values once (never re-seed deleted defaults)."""
    with Session(engine) as session:
        if session.get(AppSetting, SEED_FLAG_KEY) is not None:
            return
        for scope in ("home_assets", "tech_assets", "bills"):
            model = _MODEL_FOR_SCOPE[scope]
            for kind in SCOPE_KINDS[scope]:
                names = list(DEFAULTS.get(scope, {}).get(kind, [])) + _distinct_values(session, model, kind)
                for name in names:
                    ensure_option(session, scope, kind, name)
        session.add(AppSetting(key=SEED_FLAG_KEY, value="1"))
        session.commit()


def get_pill_colors_map(session: Session) -> dict[str, Optional[str]]:
    row = session.get(AppSetting, PILL_COLORS_KEY)
    stored: dict[str, Any] = {}
    if row and row.value:
        try:
            parsed = json.loads(row.value)
            if isinstance(parsed, dict):
                stored = parsed
        except ValueError:
            stored = {}
    out: dict[str, Optional[str]] = {}
    for key in GENERAL_PILL_COLOR_KEYS:
        val = stored.get(key)
        out[key] = val if isinstance(val, str) and HEX_COLOR_RE.match(val) else None
    return out


def update_pill_colors_map(session: Session, updates: dict[str, Optional[str]]) -> dict[str, Optional[str]]:
    current = get_pill_colors_map(session)
    for k, v in updates.items():
        if k in GENERAL_PILL_COLOR_KEYS:
            current[k] = clean_hex_color(v)
    payload = {k: v for k, v in current.items() if v is not None}
    row = session.get(AppSetting, PILL_COLORS_KEY)
    if row is None:
        row = AppSetting(key=PILL_COLORS_KEY, value=json.dumps(payload))
    else:
        row.value = json.dumps(payload)
    session.add(row)
    session.commit()
    return get_pill_colors_map(session)


def reset_pill_colors(session: Session) -> None:
    for opt in session.exec(select(PillOption).where(PillOption.color.is_not(None))).all():
        opt.color = None
        session.add(opt)
    row = session.get(AppSetting, PILL_COLORS_KEY)
    if row is None:
        session.add(AppSetting(key=PILL_COLORS_KEY, value="{}"))
    else:
        row.value = "{}"
        session.add(row)
