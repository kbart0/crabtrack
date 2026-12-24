from datetime import date, datetime
from typing import Any, Optional

from pydantic import BaseModel, Field, field_validator


class AttachmentOut(BaseModel):
    id: int
    owner_type: str
    owner_id: int
    kind: str
    original_name: str
    content_type: Optional[str] = None
    size_bytes: int
    uploaded_at: datetime


class HistoryEntryOut(BaseModel):
    id: int
    entity_type: str
    entity_id: int
    action: str
    changed_at: datetime
    changes: list[dict[str, Any]] = Field(default_factory=list)


class ImportRowError(BaseModel):
    row: int
    reason: str


class ImportResult(BaseModel):
    imported: int
    skipped: int
    errors: list[ImportRowError] = Field(default_factory=list)


class HomeAssetBase(BaseModel):
    name: str
    category: str
    location: str
    make: Optional[str] = None
    model: Optional[str] = None
    style: Optional[str] = None
    serial_number: Optional[str] = None
    purchased_from: Optional[str] = None
    purchase_price: Optional[float] = None
    purchase_date: Optional[date] = None
    lifetime_warranty: bool = False
    warranty_expires: Optional[date] = None
    warranty_details: Optional[str] = None
    url: Optional[str] = None
    notes: Optional[str] = None
    archived: bool = False

    @field_validator("name", "category", "location")
    @classmethod
    def required_trimmed(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("This field is required")
        return v

    @field_validator("purchase_price")
    @classmethod
    def price_non_negative(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and v < 0:
            raise ValueError("Price must be >= 0")
        return v


class HomeAssetCreate(HomeAssetBase):
    pass


class HomeAssetUpdate(HomeAssetBase):
    pass


class HomeAssetOut(HomeAssetBase):
    id: int
    created_at: datetime
    updated_at: datetime
    attachments: list[AttachmentOut] = Field(default_factory=list)


class TechAssetBase(BaseModel):
    hostname: str
    category: str
    location: str
    make: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    ip_address: Optional[str] = None
    internal_dns: Optional[str] = None
    tailscale_ip: Optional[str] = None
    tailscale_dns: Optional[str] = None
    mac_address: Optional[str] = None
    os: Optional[str] = None
    cpu: Optional[str] = None
    ram: Optional[str] = None
    disk: Optional[str] = None
    notes: Optional[str] = None
    archived: bool = False

    @field_validator("hostname", "category", "location")
    @classmethod
    def required_trimmed(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("This field is required")
        return v


class TechAssetCreate(TechAssetBase):
    pass


class TechAssetUpdate(TechAssetBase):
    pass


class TechAssetOut(TechAssetBase):
    id: int
    created_at: datetime
    updated_at: datetime
    attachments: list[AttachmentOut] = Field(default_factory=list)


class BillBase(BaseModel):
    name: str
    category: str
    amount: float
    due_day: Optional[int] = Field(default=None, ge=1, le=31)
    renewal_date: Optional[date] = None
    frequency: str = "Monthly"
    autopay: bool = False
    notes: Optional[str] = None
    archived: bool = False

    @field_validator("name", "category")
    @classmethod
    def required_trimmed(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("This field is required")
        return v

    @field_validator("amount")
    @classmethod
    def amount_non_negative(cls, v: float) -> float:
        if v is None or v < 0:
            raise ValueError("Amount must be >= 0")
        return float(v)

    @field_validator("frequency")
    @classmethod
    def normalize_frequency(cls, v: str) -> str:
        v = (v or "").strip()
        return v or "Monthly"


class BillCreate(BillBase):
    pass


class BillUpdate(BillBase):
    pass


class BillOut(BillBase):
    id: int
    created_at: datetime
    updated_at: datetime
