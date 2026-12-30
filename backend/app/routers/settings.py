from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from ..db import get_session
from ..models import Bill, HomeAsset, PillOption, TechAsset
from ..schemas import (
    PillColorsUpdate,
    PillOptionCreate,
    PillOptionOut,
    PillOptionUpdate,
    PillOptionUpdateOut,
    SettingsOut,
)
from ..services.history import record_history
from ..services.options import (
    SCOPE_KINDS,
    find_option,
    get_pill_colors_map,
    reset_pill_colors,
    update_pill_colors_map,
)

router = APIRouter(prefix="/api/settings", tags=["settings"])

_TARGET_FOR_OPTION = {
    ("home_assets", "category"): (HomeAsset, "category", "home_asset"),
    ("home_assets", "location"): (HomeAsset, "location", "home_asset"),
    ("tech_assets", "category"): (TechAsset, "category", "tech_asset"),
    ("tech_assets", "location"): (TechAsset, "location", "tech_asset"),
    ("bills", "category"): (Bill, "category", "bill"),
}


def _options_list(session: Session) -> list[PillOptionOut]:
    rows = list(session.exec(select(PillOption)).all())
    rows.sort(key=lambda r: (r.scope, r.kind, r.name.lower()))
    return [PillOptionOut.model_validate(r.model_dump()) for r in rows]


def _settings_payload(session: Session) -> SettingsOut:
    return SettingsOut(options=_options_list(session), pill_colors=get_pill_colors_map(session))


def _get_option_or_404(session: Session, option_id: int) -> PillOption:
    obj = session.get(PillOption, option_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="Option not found")
    return obj


def _rename_records(session: Session, scope: str, kind: str, old_name: str, new_name: str) -> int:
    target = _TARGET_FOR_OPTION.get((scope, kind))
    if target is None:
        return 0
    model, field_name, entity_type = target
    col = getattr(model, field_name)
    rows = list(session.exec(select(model).where(col == old_name)).all())
    now = datetime.utcnow()
    for obj in rows:
        setattr(obj, field_name, new_name)
        obj.updated_at = now
        session.add(obj)
        record_history(
            session,
            entity_type=entity_type,
            entity_id=obj.id,
            action="updated",
            changes=[{"field": field_name, "old": old_name, "new": new_name}],
        )
    return len(rows)


@router.get("", response_model=SettingsOut)
def get_settings(session: Session = Depends(get_session)):
    return _settings_payload(session)


@router.post("/options", response_model=PillOptionOut)
def create_option(payload: PillOptionCreate, session: Session = Depends(get_session)):
    if payload.scope not in SCOPE_KINDS or payload.kind not in SCOPE_KINDS[payload.scope]:
        raise HTTPException(status_code=400, detail="Invalid section or option type")
    if find_option(session, payload.scope, payload.kind, payload.name) is not None:
        raise HTTPException(status_code=400, detail=f'"{payload.name}" already exists in this list')
    obj = PillOption(scope=payload.scope, kind=payload.kind, name=payload.name, color=payload.color)
    session.add(obj)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=400, detail=f'"{payload.name}" already exists in this list')
    session.refresh(obj)
    return PillOptionOut.model_validate(obj.model_dump())


@router.put("/options/{option_id}", response_model=PillOptionUpdateOut)
def update_option(option_id: int, payload: PillOptionUpdate, session: Session = Depends(get_session)):
    obj = _get_option_or_404(session, option_id)
    fields_set = payload.model_fields_set
    updated_items = 0

    if "name" in fields_set and payload.name is not None:
        new_name = payload.name.strip()
        old_name = obj.name
        if find_option(session, obj.scope, obj.kind, new_name, exclude_id=obj.id) is not None:
            raise HTTPException(status_code=400, detail=f'"{new_name}" already exists in this list')
        if new_name != old_name:
            updated_items = _rename_records(session, obj.scope, obj.kind, old_name, new_name)
            obj.name = new_name

    if "color" in fields_set:
        obj.color = payload.color

    session.add(obj)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=400, detail="An option with that name already exists in this list")
    session.refresh(obj)
    return PillOptionUpdateOut(option=PillOptionOut.model_validate(obj.model_dump()), updated_items=updated_items)


@router.delete("/options/{option_id}")
def delete_option(option_id: int, session: Session = Depends(get_session)):
    obj = _get_option_or_404(session, option_id)
    session.delete(obj)
    session.commit()
    return {"ok": True}


@router.put("/pill-colors")
def update_general_pill_colors(payload: PillColorsUpdate, session: Session = Depends(get_session)):
    colors = update_pill_colors_map(session, payload.colors)
    return {"pill_colors": colors}


@router.post("/reset-colors", response_model=SettingsOut)
def reset_all_colors(session: Session = Depends(get_session)):
    reset_pill_colors(session)
    session.commit()
    return _settings_payload(session)
