from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from ..db import get_session
from ..models import Bill, PillOption
from ..services.options import DEFAULTS, get_pill_colors_map

router = APIRouter(prefix="/api/meta", tags=["meta"])

__all__ = ["router", "DEFAULTS"]


def _distinct(session: Session, model, column) -> list[str]:
    rows = session.exec(select(column).where(column.is_not(None))).all()
    vals = []
    for r in rows:
        v = (r or "").strip() if isinstance(r, str) else r
        if isinstance(v, str) and v:
            vals.append(v)
    return sorted(set(vals), key=lambda s: s.lower())


def _names_and_colors(rows: list[PillOption]) -> tuple[list[str], dict[str, str]]:
    names = sorted({r.name for r in rows}, key=str.lower)
    colors = {r.name: r.color for r in rows if r.color}
    return names, colors


@router.get("/options")
def get_options(session: Session = Depends(get_session)):
    option_rows = list(session.exec(select(PillOption)).all())

    def rows_for(scope: str, kind: str) -> list[PillOption]:
        return [r for r in option_rows if r.scope == scope and r.kind == kind]

    home_categories, home_cat_colors = _names_and_colors(rows_for("home_assets", "category"))
    home_locations, home_loc_colors = _names_and_colors(rows_for("home_assets", "location"))
    tech_categories, tech_cat_colors = _names_and_colors(rows_for("tech_assets", "category"))
    tech_locations, tech_loc_colors = _names_and_colors(rows_for("tech_assets", "location"))
    bill_categories, bill_cat_colors = _names_and_colors(rows_for("bills", "category"))

    bill_frequencies = DEFAULTS["bills"]["frequency"][:]  # keep order
    # include any custom frequencies at end
    for v in _distinct(session, Bill, Bill.frequency):
        if v not in bill_frequencies:
            bill_frequencies.append(v)

    return {
        "home_assets": {"category": home_categories, "location": home_locations},
        "tech_assets": {"category": tech_categories, "location": tech_locations},
        "bills": {"category": bill_categories, "frequency": bill_frequencies},
        "category_colors": {
            "home_assets": home_cat_colors,
            "tech_assets": tech_cat_colors,
            "bills": bill_cat_colors,
        },
        "location_colors": {
            "home_assets": home_loc_colors,
            "tech_assets": tech_loc_colors,
        },
        "pill_colors": get_pill_colors_map(session),
    }
