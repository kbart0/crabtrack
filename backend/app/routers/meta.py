from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from ..db import get_session
from ..models import HomeAsset, TechAsset, Bill

router = APIRouter(prefix="/api/meta", tags=["meta"])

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


def _distinct(session: Session, model, column) -> list[str]:
    rows = session.exec(select(column).where(column.is_not(None))).all()
    vals = []
    for r in rows:
        v = (r or "").strip() if isinstance(r, str) else r
        if isinstance(v, str) and v:
            vals.append(v)
    return sorted(set(vals), key=lambda s: s.lower())


@router.get("/options")
def get_options(session: Session = Depends(get_session)):
    home_categories = sorted(set(DEFAULTS["home_assets"]["category"]) | set(_distinct(session, HomeAsset, HomeAsset.category)), key=str.lower)
    home_locations = sorted(set(DEFAULTS["home_assets"]["location"]) | set(_distinct(session, HomeAsset, HomeAsset.location)), key=str.lower)
    tech_categories = sorted(set(DEFAULTS["tech_assets"]["category"]) | set(_distinct(session, TechAsset, TechAsset.category)), key=str.lower)
    tech_locations = sorted(set(DEFAULTS["tech_assets"]["location"]) | set(_distinct(session, TechAsset, TechAsset.location)), key=str.lower)
    bill_categories = sorted(set(DEFAULTS["bills"]["category"]) | set(_distinct(session, Bill, Bill.category)), key=str.lower)
    bill_frequencies = DEFAULTS["bills"]["frequency"][:]  # keep order
    # include any custom frequencies at end
    for v in _distinct(session, Bill, Bill.frequency):
        if v not in bill_frequencies:
            bill_frequencies.append(v)
    return {
        "home_assets": {"category": home_categories, "location": home_locations},
        "tech_assets": {"category": tech_categories, "location": tech_locations},
        "bills": {"category": bill_categories, "frequency": bill_frequencies},
    }
