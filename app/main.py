from __future__ import annotations

import csv
import io
import json
import os
import shutil
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Literal, Optional
from urllib.parse import urlparse
from uuid import uuid4

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from sqlalchemy import asc, desc, func, or_
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models import AssetAttachment, AssetHistory, HomeAsset, HomeAssetPhoto, TechAsset

DATA_DIR = Path(os.getenv("DATA_DIR", "/data"))
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(DATA_DIR / "uploads")))
HOME_PHOTO_DIR = UPLOAD_DIR / "home"
ATTACHMENTS_DIR = UPLOAD_DIR / "attachments"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
HOME_PHOTO_DIR.mkdir(parents=True, exist_ok=True)
ATTACHMENTS_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_PHOTO_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}

HOME_CATEGORIES = [
    "Appliance",
    "Electronic",
    "Furniture",
    "Other",
    "Tool",
]

HOME_LOCATIONS = [
    "Basement",
    "Bedroom",
    "Full bathroom",
    "Garage",
    "Half bathroom",
    "Hall closet",
    "Kitchen",
    "Living room",
    "Office",
]

TECH_CATEGORIES = [
    "Computer",
    "IOT",
    "Network",
    "Other",
    "Portable",
    "Server",
    "Virtual",
]

TECH_LOCATIONS = [
    "Server Rack / Closet",
    "Office",
    "Basement",
    "Bedroom",
    "Garage",
    "Living Room",
]

HOME_SORT_COLUMNS = {
    "name": func.lower(HomeAsset.name),
    "category": func.lower(HomeAsset.category),
    "location": func.lower(HomeAsset.location),
    "created_at": HomeAsset.created_at,
}

TECH_SORT_COLUMNS = {
    "name": func.lower(TechAsset.name),
    "category": func.lower(TechAsset.category),
    "location": func.lower(TechAsset.location),
    "created_at": TechAsset.created_at,
}


HOME_HISTORY_FIELDS = [
    ("name", "Name"),
    ("category", "Category"),
    ("location", "Location"),
    ("make", "Make"),
    ("model", "Model"),
    ("serial_number", "Serial Number"),
    ("style", "Style"),
    ("url", "Reference URL"),
    ("purchased_from", "Purchased From"),
    ("purchase_price", "Purchase Price"),
    ("purchase_date", "Purchase Date"),
    ("lifetime_warranty", "Lifetime Warranty"),
    ("warranty_expires", "Warranty Expires"),
    ("warranty_details", "Warranty Details"),
    ("notes", "Notes"),
    ("archived", "Archived"),
]

TECH_HISTORY_FIELDS = [
    ("name", "Name"),
    ("category", "Category"),
    ("location", "Location"),
    ("make", "Make"),
    ("model", "Model"),
    ("serial_number", "Serial Number"),
    ("ip_address", "IP Address"),
    ("internal_dns", "Internal DNS"),
    ("tailscale_ip", "Tailscale IP"),
    ("tailscale_dns", "Tailscale DNS"),
    ("mac_address", "MAC Address"),
    ("os", "OS"),
    ("cpu", "CPU"),
    ("ram", "RAM"),
    ("disk", "Disk"),
    ("notes", "Notes"),
    ("archived", "Archived"),
]


def _serialize_field_val(val) -> str:
    if val is None:
        return "-"
    if isinstance(val, bool):
        return "Yes" if val else "No"
    if isinstance(val, Decimal):
        return f"${val:.2f}"
    if isinstance(val, date):
        return val.isoformat()
    text = str(val).strip()
    return text if text else "-"


def snapshot_asset(asset, domain: Literal["home", "tech"]) -> dict[str, str]:
    fields = HOME_HISTORY_FIELDS if domain == "home" else TECH_HISTORY_FIELDS
    return {label: _serialize_field_val(getattr(asset, attr)) for attr, label in fields}


def diff_snapshots(before: dict[str, str], after: dict[str, str]) -> dict[str, dict[str, str]]:
    diffs: dict[str, dict[str, str]] = {}
    for label, old_val in before.items():
        new_val = after.get(label, "-")
        if old_val != new_val:
            diffs[label] = {"old": old_val, "new": new_val}
    return diffs


def record_history(
    db: Session,
    domain: Literal["home", "tech"],
    asset_id: int,
    action: Literal["created", "updated", "archived", "unarchived"],
    payload: dict,
    created_at: Optional[datetime] = None,
) -> None:
    entry = AssetHistory(
        domain=domain,
        asset_id=asset_id,
        action=action,
        changes_json=json.dumps(payload, sort_keys=True),
    )
    if created_at is not None:
        entry.created_at = created_at
    db.add(entry)


def get_asset_history(db: Session, domain: Literal["home", "tech"], asset_id: int) -> list[dict]:
    rows = (
        db.query(AssetHistory)
        .filter(AssetHistory.domain == domain, AssetHistory.asset_id == asset_id)
        .order_by(AssetHistory.created_at.asc(), AssetHistory.id.asc())
        .all()
    )
    items: list[dict] = []
    for r in rows:
        try:
            parsed = json.loads(r.changes_json or "{}")
        except json.JSONDecodeError:
            parsed = {}
        items.append(
            {
                "id": r.id,
                "action": r.action,
                "timestamp": r.created_at.strftime("%Y-%m-%d %H:%M UTC") if r.created_at else "-",
                "data": parsed,
            }
        )
    return items

app = FastAPI(title="Home & Tech Asset Inventory")

templates = Jinja2Templates(directory="app/templates")
templates.env.globals["HOME_CATEGORIES"] = HOME_CATEGORIES
templates.env.globals["HOME_LOCATIONS"] = HOME_LOCATIONS
templates.env.globals["TECH_CATEGORIES"] = TECH_CATEGORIES
templates.env.globals["TECH_LOCATIONS"] = TECH_LOCATIONS

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")


def clean_str(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


def parse_date(value: Optional[str]) -> Optional[date]:
    cleaned = clean_str(value)
    if not cleaned:
        return None
    try:
        return date.fromisoformat(cleaned)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid date format '{cleaned}'. Expected YYYY-MM-DD.")


def parse_decimal(value: Optional[str]) -> Optional[Decimal]:
    cleaned = clean_str(value)
    if not cleaned:
        return None
    normalized = cleaned.replace("$", "").replace(",", "")
    try:
        return Decimal(normalized).quantize(Decimal("0.01"))
    except InvalidOperation:
        raise HTTPException(status_code=400, detail=f"Invalid price '{cleaned}'.")


def sanitize_url(value: Optional[str]) -> Optional[str]:
    cleaned = clean_str(value)
    if not cleaned:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        return cleaned
    return None


def apply_sorting(query, sort: str, direction: str, column_map: dict, default_col, id_col):
    col = column_map.get(sort, default_col)
    order_fn = desc if direction.lower() == "desc" else asc
    return query.order_by(order_fn(col), desc(id_col))


def build_home_query(
    db: Session,
    q: str = "",
    category: str = "",
    location: str = "",
    include_archived: bool = False,
):
    query = db.query(HomeAsset).options(
        selectinload(HomeAsset.photos),
        selectinload(HomeAsset.attachments),
    )

    if not include_archived:
        query = query.filter(HomeAsset.archived.is_(False))

    clean_cat = clean_str(category)
    if clean_cat:
        query = query.filter(HomeAsset.category == clean_cat)

    clean_loc = clean_str(location)
    if clean_loc:
        query = query.filter(HomeAsset.location == clean_loc)

    clean_q = clean_str(q)
    if clean_q:
        term = f"%{clean_q}%"
        query = query.filter(
            or_(
                HomeAsset.name.ilike(term),
                HomeAsset.make.ilike(term),
                HomeAsset.model.ilike(term),
                HomeAsset.serial_number.ilike(term),
                HomeAsset.style.ilike(term),
                HomeAsset.purchased_from.ilike(term),
                HomeAsset.warranty_details.ilike(term),
                HomeAsset.notes.ilike(term),
            )
        )

    return query


def build_tech_query(
    db: Session,
    q: str = "",
    category: str = "",
    location: str = "",
    include_archived: bool = False,
):
    query = db.query(TechAsset).options(selectinload(TechAsset.attachments))

    if not include_archived:
        query = query.filter(TechAsset.archived.is_(False))

    clean_cat = clean_str(category)
    if clean_cat:
        query = query.filter(TechAsset.category == clean_cat)

    clean_loc = clean_str(location)
    if clean_loc:
        query = query.filter(TechAsset.location == clean_loc)

    clean_q = clean_str(q)
    if clean_q:
        term = f"%{clean_q}%"
        query = query.filter(
            or_(
                TechAsset.name.ilike(term),
                TechAsset.make.ilike(term),
                TechAsset.model.ilike(term),
                TechAsset.serial_number.ilike(term),
                TechAsset.ip_address.ilike(term),
                TechAsset.internal_dns.ilike(term),
                TechAsset.tailscale_ip.ilike(term),
                TechAsset.tailscale_dns.ilike(term),
                TechAsset.mac_address.ilike(term),
                TechAsset.os.ilike(term),
                TechAsset.cpu.ilike(term),
                TechAsset.ram.ilike(term),
                TechAsset.disk.ilike(term),
                TechAsset.notes.ilike(term),
            )
        )

    return query


def save_attachments(
    db: Session,
    domain: Literal["home", "tech"],
    asset_id: int,
    files: list[UploadFile],
    saved_paths: list[Path],
) -> None:
    target_dir = ATTACHMENTS_DIR / domain
    target_dir.mkdir(parents=True, exist_ok=True)

    for upload in files:
        if not upload or not upload.filename:
            continue
        orig_name = Path(upload.filename).name[:255]
        ext = Path(orig_name).suffix.lower()
        unique_name = f"{datetime.now(timezone.utc).strftime('%Y%m%d')}_{uuid4().hex}{ext}"
        dest = target_dir / unique_name
        with dest.open("wb") as buffer:
            shutil.copyfileobj(upload.file, buffer)
        saved_paths.append(dest)

        db.add(
            AssetAttachment(
                domain=domain,
                asset_id=asset_id,
                filename=f"attachments/{domain}/{unique_name}",
                original_name=orig_name,
                content_type=upload.content_type,
            )
        )


@app.get("/", response_class=HTMLResponse)
def index(
    request: Request,
    tab: Literal["home", "tech"] = "home",
    q: str = "",
    category: str = "",
    location: str = "",
    include_archived: bool = False,
    sort: str = "name",
    dir: str = "asc",
    db: Session = Depends(get_db),
):
    home_query = build_home_query(db, include_archived=include_archived)
    tech_query = build_tech_query(db, include_archived=include_archived)

    home_safe_sort = sort if sort in HOME_SORT_COLUMNS else "name"
    tech_safe_sort = sort if sort in TECH_SORT_COLUMNS else "name"
    safe_dir = "asc" if dir.lower() == "asc" else "desc"

    home_assets = apply_sorting(
        home_query, home_safe_sort, safe_dir, HOME_SORT_COLUMNS, HomeAsset.name, HomeAsset.id
    ).all()
    tech_assets = apply_sorting(
        tech_query, tech_safe_sort, safe_dir, TECH_SORT_COLUMNS, TechAsset.name, TechAsset.id
    ).all()

    return templates.TemplateResponse(
        "index.html",
        {
            "request": request,
            "active_tab": tab,
            "home_assets": home_assets,
            "tech_assets": tech_assets,
            "include_archived": include_archived,
            "q": q,
            "category": category,
            "location": location,
            "sort": home_safe_sort if tab == "home" else tech_safe_sort,
            "dir": safe_dir,
        },
    )


# ---------------------------------------------------------------------------
# List / Filter / Sort Partials
# ---------------------------------------------------------------------------


@app.get("/assets/home", response_class=HTMLResponse)
def list_home_assets_partial(
    request: Request,
    q: str = "",
    category: str = "",
    location: str = "",
    include_archived: bool = False,
    sort: str = "name",
    dir: str = "asc",
    db: Session = Depends(get_db),
):
    query = build_home_query(db, q=q, category=category, location=location, include_archived=include_archived)
    safe_sort = sort if sort in HOME_SORT_COLUMNS else "name"
    safe_dir = "desc" if dir.lower() == "desc" else "asc"
    assets = apply_sorting(
        query, safe_sort, safe_dir, HOME_SORT_COLUMNS, HomeAsset.name, HomeAsset.id
    ).all()

    return templates.TemplateResponse(
        "partials/home_asset_table.html",
        {"request": request, "assets": assets, "sort": safe_sort, "dir": safe_dir},
    )


@app.get("/assets/tech", response_class=HTMLResponse)
def list_tech_assets_partial(
    request: Request,
    q: str = "",
    category: str = "",
    location: str = "",
    include_archived: bool = False,
    sort: str = "name",
    dir: str = "asc",
    db: Session = Depends(get_db),
):
    query = build_tech_query(db, q=q, category=category, location=location, include_archived=include_archived)
    safe_sort = sort if sort in TECH_SORT_COLUMNS else "name"
    safe_dir = "desc" if dir.lower() == "desc" else "asc"
    assets = apply_sorting(
        query, safe_sort, safe_dir, TECH_SORT_COLUMNS, TechAsset.name, TechAsset.id
    ).all()

    return templates.TemplateResponse(
        "partials/tech_asset_table.html",
        {"request": request, "assets": assets, "sort": safe_sort, "dir": safe_dir},
    )


# ---------------------------------------------------------------------------
# Create Routes
# ---------------------------------------------------------------------------


@app.post("/assets/home", response_class=HTMLResponse)
async def create_home_asset(
    request: Request,
    name: str = Form(...),
    category: str = Form(...),
    location: str = Form(...),
    make: Optional[str] = Form(None),
    model: Optional[str] = Form(None),
    serial_number: Optional[str] = Form(None),
    style: Optional[str] = Form(None),
    url: Optional[str] = Form(None),
    purchased_from: Optional[str] = Form(None),
    purchase_price: Optional[str] = Form(None),
    purchase_date: Optional[str] = Form(None),
    lifetime_warranty: bool = Form(False),
    warranty_expires: Optional[str] = Form(None),
    warranty_details: Optional[str] = Form(None),
    notes: Optional[str] = Form(None),
    archived: bool = Form(False),
    photos: list[UploadFile] = File(default=[]),
    attachments: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
):
    clean_name = clean_str(name)
    clean_category = clean_str(category)
    clean_location = clean_str(location)
    if not clean_name or not clean_category or not clean_location:
        raise HTTPException(status_code=400, detail="Name, category, and location are required.")

    asset = HomeAsset(
        name=clean_name,
        category=clean_category,
        location=clean_location,
        make=clean_str(make),
        model=clean_str(model),
        serial_number=clean_str(serial_number),
        style=clean_str(style),
        url=sanitize_url(url),
        purchased_from=clean_str(purchased_from),
        purchase_price=parse_decimal(purchase_price),
        purchase_date=parse_date(purchase_date),
        lifetime_warranty=lifetime_warranty,
        warranty_expires=None if lifetime_warranty else parse_date(warranty_expires),
        warranty_details=clean_str(warranty_details),
        notes=clean_str(notes),
        archived=archived,
    )
    db.add(asset)
    db.flush()

    saved_files: list[Path] = []
    try:
        for upload in photos:
            if not upload or not upload.filename:
                continue
            ext = Path(upload.filename).suffix.lower()
            if ext not in ALLOWED_PHOTO_EXTENSIONS:
                raise HTTPException(status_code=400, detail=f"Unsupported photo format '{ext}'.")
            unique_name = f"{datetime.now(timezone.utc).strftime('%Y%m%d')}_{uuid4().hex}{ext}"
            dest = HOME_PHOTO_DIR / unique_name
            with dest.open("wb") as buffer:
                shutil.copyfileobj(upload.file, buffer)
            saved_files.append(dest)
            db.add(
                HomeAssetPhoto(
                    home_asset_id=asset.id,
                    filename=f"home/{unique_name}",
                    caption=Path(upload.filename).stem[:200],
                )
            )
        save_attachments(db, "home", asset.id, attachments, saved_files)
        record_history(
            db,
            "home",
            asset.id,
            "created",
            snapshot_asset(asset, "home"),
            created_at=asset.created_at,
        )
        db.commit()
    except Exception:
        db.rollback()
        for path in saved_files:
            if path.exists():
                path.unlink()
        raise

    created = (
        db.query(HomeAsset)
        .options(selectinload(HomeAsset.photos), selectinload(HomeAsset.attachments))
        .filter(HomeAsset.id == asset.id)
        .first()
    )
    history = get_asset_history(db, "home", created.id)
    return templates.TemplateResponse("partials/home_asset_modal.html", {"request": request, "asset": created, "history": history, "mode": "view"}, headers={"HX-Trigger": "refreshHomeTable"})


@app.post("/assets/tech", response_class=HTMLResponse)
async def create_tech_asset(
    request: Request,
    name: str = Form(...),
    category: str = Form(...),
    location: str = Form(...),
    make: Optional[str] = Form(None),
    model: Optional[str] = Form(None),
    serial_number: Optional[str] = Form(None),
    ip_address: Optional[str] = Form(None),
    internal_dns: Optional[str] = Form(None),
    tailscale_ip: Optional[str] = Form(None),
    tailscale_dns: Optional[str] = Form(None),
    mac_address: Optional[str] = Form(None),
    os_name: Optional[str] = Form(None, alias="os"),
    cpu: Optional[str] = Form(None),
    ram: Optional[str] = Form(None),
    disk: Optional[str] = Form(None),
    notes: Optional[str] = Form(None),
    archived: bool = Form(False),
    attachments: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
):
    clean_name = clean_str(name)
    clean_category = clean_str(category)
    clean_location = clean_str(location)
    if not clean_name or not clean_category or not clean_location:
        raise HTTPException(status_code=400, detail="Name, category, and location are required.")

    asset = TechAsset(
        name=clean_name,
        category=clean_category,
        location=clean_location,
        make=clean_str(make),
        model=clean_str(model),
        serial_number=clean_str(serial_number),
        ip_address=clean_str(ip_address),
        internal_dns=clean_str(internal_dns),
        tailscale_ip=clean_str(tailscale_ip),
        tailscale_dns=clean_str(tailscale_dns),
        mac_address=clean_str(mac_address),
        os=clean_str(os_name),
        cpu=clean_str(cpu),
        ram=clean_str(ram),
        disk=clean_str(disk),
        notes=clean_str(notes),
        archived=archived,
    )
    db.add(asset)
    db.flush()

    saved_files: list[Path] = []
    try:
        save_attachments(db, "tech", asset.id, attachments, saved_files)
        record_history(
            db,
            "tech",
            asset.id,
            "created",
            snapshot_asset(asset, "tech"),
            created_at=asset.created_at,
        )
        db.commit()
    except Exception:
        db.rollback()
        for path in saved_files:
            if path.exists():
                path.unlink()
        raise

    created = (
        db.query(TechAsset)
        .options(selectinload(TechAsset.attachments))
        .filter(TechAsset.id == asset.id)
        .first()
    )
    history = get_asset_history(db, "tech", created.id)
    return templates.TemplateResponse("partials/tech_asset_modal.html", {"request": request, "asset": created, "history": history, "mode": "view"}, headers={"HX-Trigger": "refreshTechTable"})


# ---------------------------------------------------------------------------
# Row / Detail / Inline Edit Routes
# ---------------------------------------------------------------------------


@app.get("/assets/{domain}/{asset_id}/row", response_class=HTMLResponse)
def get_asset_row(
    request: Request,
    domain: Literal["home", "tech"],
    asset_id: int,
    db: Session = Depends(get_db),
):
    if domain == "home":
        asset = (
            db.query(HomeAsset)
            .options(selectinload(HomeAsset.photos), selectinload(HomeAsset.attachments))
            .filter(HomeAsset.id == asset_id)
            .first()
        )
        template_name = "partials/home_asset_row.html"
    else:
        asset = (
            db.query(TechAsset)
            .options(selectinload(TechAsset.attachments))
            .filter(TechAsset.id == asset_id)
            .first()
        )
        template_name = "partials/tech_asset_row.html"

    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found.")
    return templates.TemplateResponse(template_name, {"request": request, "asset": asset})



@app.get("/assets/{domain}/new", response_class=HTMLResponse)
def get_new_asset_modal(
    request: Request,
    domain: Literal["home", "tech", "bill"],
):
    if domain == "home":
        return templates.TemplateResponse(
            "partials/home_asset_modal.html",
            {"request": request, "asset": None, "history": [], "mode": "create"},
        )
    if domain == "tech":
        return templates.TemplateResponse(
            "partials/tech_asset_modal.html",
            {"request": request, "asset": None, "history": [], "mode": "create"},
        )
    return templates.TemplateResponse(
        "partials/bill_modal.html",
        {"request": request, "asset": None, "history": [], "mode": "create"},
    )

@app.get("/assets/{domain}/{asset_id}/detail", response_class=HTMLResponse)
def get_asset_detail(
    request: Request,
    domain: Literal["home", "tech"],
    asset_id: int,
    db: Session = Depends(get_db),
):
    if domain == "home":
        asset = (
            db.query(HomeAsset)
            .options(selectinload(HomeAsset.photos), selectinload(HomeAsset.attachments))
            .filter(HomeAsset.id == asset_id)
            .first()
        )
        if not asset:
            raise HTTPException(status_code=404, detail="Home asset not found.")
        history = get_asset_history(db, "home", asset.id)
        return templates.TemplateResponse("partials/home_asset_modal.html", {"request": request, "asset": asset, "history": history, "mode": "view"})

    asset = (
        db.query(TechAsset)
        .options(selectinload(TechAsset.attachments))
        .filter(TechAsset.id == asset_id)
        .first()
    )
    if not asset:
        raise HTTPException(status_code=404, detail="Tech asset not found.")
    history = get_asset_history(db, "tech", asset.id)
    return templates.TemplateResponse("partials/tech_asset_modal.html", {"request": request, "asset": asset, "history": history, "mode": "view"})


@app.get("/assets/{domain}/{asset_id}/edit", response_class=HTMLResponse)
def get_asset_edit_modal(
    request: Request,
    domain: Literal["home", "tech"],
    asset_id: int,
    db: Session = Depends(get_db),
):
    if domain == "home":
        asset = (
            db.query(HomeAsset)
            .options(selectinload(HomeAsset.photos), selectinload(HomeAsset.attachments))
            .filter(HomeAsset.id == asset_id)
            .first()
        )
        template_name = "partials/home_asset_modal.html"
    else:
        asset = (
            db.query(TechAsset)
            .options(selectinload(TechAsset.attachments))
            .filter(TechAsset.id == asset_id)
            .first()
        )
        template_name = "partials/tech_asset_modal.html"

    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found.")
    history = get_asset_history(db, domain, asset.id)
    return templates.TemplateResponse(
        template_name,
        {"request": request, "asset": asset, "history": history, "mode": "edit"},
    )


@app.put("/assets/home/{asset_id}", response_class=HTMLResponse)
async def update_home_asset(
    request: Request,
    asset_id: int,
    name: str = Form(...),
    category: str = Form(...),
    location: str = Form(...),
    make: Optional[str] = Form(None),
    model: Optional[str] = Form(None),
    serial_number: Optional[str] = Form(None),
    style: Optional[str] = Form(None),
    url: Optional[str] = Form(None),
    purchased_from: Optional[str] = Form(None),
    purchase_price: Optional[str] = Form(None),
    purchase_date: Optional[str] = Form(None),
    lifetime_warranty: bool = Form(False),
    warranty_expires: Optional[str] = Form(None),
    warranty_details: Optional[str] = Form(None),
    notes: Optional[str] = Form(None),
    archived: bool = Form(False),
    add_photos: list[UploadFile] = File(default=[]),
    add_attachments: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
):
    asset = (
        db.query(HomeAsset)
        .options(selectinload(HomeAsset.photos), selectinload(HomeAsset.attachments))
        .filter(HomeAsset.id == asset_id)
        .first()
    )
    if not asset:
        raise HTTPException(status_code=404, detail="Home asset not found.")

    clean_name = clean_str(name)
    clean_category = clean_str(category)
    clean_location = clean_str(location)
    if not clean_name or not clean_category or not clean_location:
        raise HTTPException(status_code=400, detail="Name, category, and location are required.")

    before_snap = snapshot_asset(asset, "home")
    asset.name = clean_name
    asset.category = clean_category
    asset.location = clean_location
    asset.make = clean_str(make)
    asset.model = clean_str(model)
    asset.serial_number = clean_str(serial_number)
    asset.style = clean_str(style)
    asset.url = sanitize_url(url)
    asset.purchased_from = clean_str(purchased_from)
    asset.purchase_price = parse_decimal(purchase_price)
    asset.purchase_date = parse_date(purchase_date)
    asset.lifetime_warranty = lifetime_warranty
    asset.warranty_expires = None if lifetime_warranty else parse_date(warranty_expires)
    asset.warranty_details = clean_str(warranty_details)
    asset.notes = clean_str(notes)
    asset.archived = archived

    saved_files: list[Path] = []
    try:
        for upload in add_photos:
            if not upload or not upload.filename:
                continue
            ext = Path(upload.filename).suffix.lower()
            if ext not in ALLOWED_PHOTO_EXTENSIONS:
                raise HTTPException(status_code=400, detail=f"Unsupported photo format '{ext}'.")
            unique_name = f"{datetime.now(timezone.utc).strftime('%Y%m%d')}_{uuid4().hex}{ext}"
            dest = HOME_PHOTO_DIR / unique_name
            with dest.open("wb") as buffer:
                shutil.copyfileobj(upload.file, buffer)
            saved_files.append(dest)
            db.add(
                HomeAssetPhoto(
                    home_asset_id=asset.id,
                    filename=f"home/{unique_name}",
                    caption=Path(upload.filename).stem[:200],
                )
            )
        save_attachments(db, "home", asset.id, add_attachments, saved_files)
        after_snap = snapshot_asset(asset, "home")
        diffs = diff_snapshots(before_snap, after_snap)
        if diffs:
            record_history(db, "home", asset.id, "updated", diffs)
        db.commit()
    except Exception:
        db.rollback()
        for path in saved_files:
            if path.exists():
                path.unlink()
        raise

    updated = (
        db.query(HomeAsset)
        .options(selectinload(HomeAsset.photos), selectinload(HomeAsset.attachments))
        .filter(HomeAsset.id == asset.id)
        .first()
    )
    history = get_asset_history(db, "home", updated.id)
    return templates.TemplateResponse("partials/home_asset_modal.html", {"request": request, "asset": updated, "history": history, "mode": "view"}, headers={"HX-Trigger": "refreshHomeTable"})


@app.put("/assets/tech/{asset_id}", response_class=HTMLResponse)
async def update_tech_asset(
    request: Request,
    asset_id: int,
    name: str = Form(...),
    category: str = Form(...),
    location: str = Form(...),
    make: Optional[str] = Form(None),
    model: Optional[str] = Form(None),
    serial_number: Optional[str] = Form(None),
    ip_address: Optional[str] = Form(None),
    internal_dns: Optional[str] = Form(None),
    tailscale_ip: Optional[str] = Form(None),
    tailscale_dns: Optional[str] = Form(None),
    mac_address: Optional[str] = Form(None),
    os_name: Optional[str] = Form(None, alias="os"),
    cpu: Optional[str] = Form(None),
    ram: Optional[str] = Form(None),
    disk: Optional[str] = Form(None),
    notes: Optional[str] = Form(None),
    archived: bool = Form(False),
    add_attachments: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
):
    asset = (
        db.query(TechAsset)
        .options(selectinload(TechAsset.attachments))
        .filter(TechAsset.id == asset_id)
        .first()
    )
    if not asset:
        raise HTTPException(status_code=404, detail="Tech asset not found.")

    clean_name = clean_str(name)
    clean_category = clean_str(category)
    clean_location = clean_str(location)
    if not clean_name or not clean_category or not clean_location:
        raise HTTPException(status_code=400, detail="Name, category, and location are required.")

    before_snap = snapshot_asset(asset, "tech")
    asset.name = clean_name
    asset.category = clean_category
    asset.location = clean_location
    asset.make = clean_str(make)
    asset.model = clean_str(model)
    asset.serial_number = clean_str(serial_number)
    asset.ip_address = clean_str(ip_address)
    asset.internal_dns = clean_str(internal_dns)
    asset.tailscale_ip = clean_str(tailscale_ip)
    asset.tailscale_dns = clean_str(tailscale_dns)
    asset.mac_address = clean_str(mac_address)
    asset.os = clean_str(os_name)
    asset.cpu = clean_str(cpu)
    asset.ram = clean_str(ram)
    asset.disk = clean_str(disk)
    asset.notes = clean_str(notes)
    asset.archived = archived

    saved_files: list[Path] = []
    try:
        save_attachments(db, "tech", asset.id, add_attachments, saved_files)
        after_snap = snapshot_asset(asset, "tech")
        diffs = diff_snapshots(before_snap, after_snap)
        if diffs:
            record_history(db, "tech", asset.id, "updated", diffs)
        db.commit()
    except Exception:
        db.rollback()
        for path in saved_files:
            if path.exists():
                path.unlink()
        raise

    updated = (
        db.query(TechAsset)
        .options(selectinload(TechAsset.attachments))
        .filter(TechAsset.id == asset.id)
        .first()
    )
    history = get_asset_history(db, "tech", updated.id)
    return templates.TemplateResponse("partials/tech_asset_modal.html", {"request": request, "asset": updated, "history": history, "mode": "view"}, headers={"HX-Trigger": "refreshTechTable"})


# ---------------------------------------------------------------------------
# Attachment Upload & Delete Routes (usable from Modals & Edit Rows)
# ---------------------------------------------------------------------------


@app.post("/assets/{domain}/{asset_id}/attachments", response_class=HTMLResponse)
async def upload_asset_attachments(
    request: Request,
    domain: Literal["home", "tech"],
    asset_id: int,
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    model_cls = HomeAsset if domain == "home" else TechAsset
    asset = db.query(model_cls).filter(model_cls.id == asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found.")

    saved_files: list[Path] = []
    try:
        save_attachments(db, domain, asset_id, files, saved_files)
        db.commit()
    except Exception:
        db.rollback()
        for path in saved_files:
            if path.exists():
                path.unlink()
        raise

    attachments = (
        db.query(AssetAttachment)
        .filter(AssetAttachment.domain == domain, AssetAttachment.asset_id == asset_id)
        .order_by(AssetAttachment.id.asc())
        .all()
    )
    return templates.TemplateResponse(
        "partials/attachments_list.html",
        {"request": request, "domain": domain, "asset_id": asset_id, "attachments": attachments},
    )


@app.delete("/assets/{domain}/{asset_id}/attachments/{attachment_id}", response_class=HTMLResponse)
def delete_asset_attachment(
    domain: Literal["home", "tech"],
    asset_id: int,
    attachment_id: int,
    db: Session = Depends(get_db),
):
    att = (
        db.query(AssetAttachment)
        .filter(
            AssetAttachment.id == attachment_id,
            AssetAttachment.domain == domain,
            AssetAttachment.asset_id == asset_id,
        )
        .first()
    )
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found.")

    upload_root = UPLOAD_DIR.resolve()
    file_path = (upload_root / att.filename).resolve()
    if file_path.is_relative_to(upload_root) and file_path.is_file():
        file_path.unlink(missing_ok=True)

    db.delete(att)
    db.commit()
    return ""


# ---------------------------------------------------------------------------
# Archive & Photo Delete Routes
# ---------------------------------------------------------------------------


@app.patch("/assets/{domain}/{asset_id}/archive", response_class=HTMLResponse)
def toggle_archive_asset(
    request: Request,
    domain: Literal["home", "tech"],
    asset_id: int,
    include_archived: bool = False,
    from_modal: bool = False,
    db: Session = Depends(get_db),
):
    if domain == "home":
        asset = (
            db.query(HomeAsset)
            .options(selectinload(HomeAsset.photos), selectinload(HomeAsset.attachments))
            .filter(HomeAsset.id == asset_id)
            .first()
        )
        if not asset:
            raise HTTPException(status_code=404, detail="Home asset not found.")
        asset.archived = not asset.archived
        record_history(
            db,
            "home",
            asset.id,
            "archived" if asset.archived else "unarchived",
            {"Archived": {"old": "No" if asset.archived else "Yes", "new": "Yes" if asset.archived else "No"}},
        )
        db.commit()
        db.refresh(asset)
        if from_modal:
            history = get_asset_history(db, "home", asset.id)
            return templates.TemplateResponse(
                "partials/home_asset_modal.html",
                {"request": request, "asset": asset, "history": history, "mode": "view"},
                headers={"HX-Trigger": "refreshHomeTable"},
            )
        if not include_archived and asset.archived:
            return ""
        return templates.TemplateResponse("partials/home_asset_row.html", {"request": request, "asset": asset})

    asset = (
        db.query(TechAsset)
        .options(selectinload(TechAsset.attachments))
        .filter(TechAsset.id == asset_id)
        .first()
    )
    if not asset:
        raise HTTPException(status_code=404, detail="Tech asset not found.")
    asset.archived = not asset.archived
    record_history(
        db,
        "tech",
        asset.id,
        "archived" if asset.archived else "unarchived",
        {"Archived": {"old": "No" if asset.archived else "Yes", "new": "Yes" if asset.archived else "No"}},
    )
    db.commit()
    db.refresh(asset)
    if from_modal:
        history = get_asset_history(db, "tech", asset.id)
        return templates.TemplateResponse(
            "partials/tech_asset_modal.html",
            {"request": request, "asset": asset, "history": history, "mode": "view"},
            headers={"HX-Trigger": "refreshTechTable"},
        )
    if not include_archived and asset.archived:
        return ""
    return templates.TemplateResponse("partials/tech_asset_row.html", {"request": request, "asset": asset})


@app.delete("/assets/home/{asset_id}/photos/{photo_id}", response_class=HTMLResponse)
def delete_home_asset_photo(
    asset_id: int,
    photo_id: int,
    db: Session = Depends(get_db),
):
    photo = (
        db.query(HomeAssetPhoto)
        .filter(HomeAssetPhoto.id == photo_id, HomeAssetPhoto.home_asset_id == asset_id)
        .first()
    )
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found.")

    upload_root = UPLOAD_DIR.resolve()
    file_path = (upload_root / photo.filename).resolve()
    if file_path.is_relative_to(upload_root) and file_path.is_file():
        file_path.unlink(missing_ok=True)

    db.delete(photo)
    db.commit()
    return ""


# ---------------------------------------------------------------------------
# CSV Export Routes
# ---------------------------------------------------------------------------


@app.get("/assets/home/export.csv")
def export_home_assets_csv(
    q: str = "",
    category: str = "",
    location: str = "",
    include_archived: bool = False,
    sort: str = "name",
    dir: str = "asc",
    db: Session = Depends(get_db),
):
    query = build_home_query(db, q=q, category=category, location=location, include_archived=include_archived)
    safe_sort = sort if sort in HOME_SORT_COLUMNS else "name"
    safe_dir = "desc" if dir.lower() == "desc" else "asc"
    assets = apply_sorting(
        query, safe_sort, safe_dir, HOME_SORT_COLUMNS, HomeAsset.name, HomeAsset.id
    ).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "id", "name", "category", "location", "make", "model", "serial_number",
        "style", "url", "purchased_from", "purchase_price", "purchase_date",
        "lifetime_warranty", "warranty_expires", "warranty_details",
        "photos", "attachments", "notes", "archived", "created_at",
    ])
    for asset in assets:
        writer.writerow([
            asset.id, asset.name, asset.category, asset.location,
            asset.make or "", asset.model or "", asset.serial_number or "",
            asset.style or "", asset.url or "",
            asset.purchased_from or "",
            f"{asset.purchase_price:.2f}" if asset.purchase_price is not None else "",
            asset.purchase_date.isoformat() if asset.purchase_date else "",
            asset.lifetime_warranty,
            asset.warranty_expires.isoformat() if asset.warranty_expires else "",
            asset.warranty_details or "",
            "; ".join(p.filename for p in asset.photos),
            "; ".join(a.original_name for a in asset.attachments),
            asset.notes or "", asset.archived,
            asset.created_at.isoformat() if asset.created_at else "",
        ])

    buf.seek(0)
    filename = f"home_assets_{'all' if include_archived else 'active'}_{datetime.now(timezone.utc).strftime('%Y%m%d')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/assets/tech/export.csv")
def export_tech_assets_csv(
    q: str = "",
    category: str = "",
    location: str = "",
    include_archived: bool = False,
    sort: str = "name",
    dir: str = "asc",
    db: Session = Depends(get_db),
):
    query = build_tech_query(db, q=q, category=category, location=location, include_archived=include_archived)
    safe_sort = sort if sort in TECH_SORT_COLUMNS else "name"
    safe_dir = "desc" if dir.lower() == "desc" else "asc"
    assets = apply_sorting(
        query, safe_sort, safe_dir, TECH_SORT_COLUMNS, TechAsset.name, TechAsset.id
    ).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "id", "name", "category", "location", "make", "model", "serial_number",
        "ip_address", "internal_dns", "tailscale_ip", "tailscale_dns", "mac_address",
        "os", "cpu", "ram", "disk", "attachments", "notes", "archived", "created_at",
    ])
    for asset in assets:
        writer.writerow([
            asset.id, asset.name, asset.category, asset.location,
            asset.make or "", asset.model or "", asset.serial_number or "",
            asset.ip_address or "", asset.internal_dns or "",
            asset.tailscale_ip or "", asset.tailscale_dns or "", asset.mac_address or "",
            asset.os or "", asset.cpu or "", asset.ram or "", asset.disk or "",
            "; ".join(a.original_name for a in asset.attachments),
            asset.notes or "", asset.archived,
            asset.created_at.isoformat() if asset.created_at else "",
        ])

    buf.seek(0)
    filename = f"tech_assets_{'all' if include_archived else 'active'}_{datetime.now(timezone.utc).strftime('%Y%m%d')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
