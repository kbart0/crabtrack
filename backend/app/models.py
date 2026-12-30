from datetime import datetime, date
from typing import Optional

from sqlalchemy import Column, Text, UniqueConstraint
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.utcnow()


class TimestampMixin(SQLModel):
    created_at: datetime = Field(default_factory=utcnow, index=True)
    updated_at: datetime = Field(default_factory=utcnow, index=True)
    archived: bool = Field(default=False, index=True)


class HomeAsset(TimestampMixin, table=True):
    __tablename__ = "home_assets"

    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    category: str = Field(index=True)
    location: str = Field(index=True)
    make: Optional[str] = None
    model: Optional[str] = None
    style: Optional[str] = None
    serial_number: Optional[str] = None
    purchased_from: Optional[str] = None
    purchase_price: Optional[float] = None  # USD
    purchase_date: Optional[date] = None
    lifetime_warranty: bool = Field(default=False)
    warranty_expires: Optional[date] = None
    warranty_details: Optional[str] = Field(default=None, sa_column=Column(Text))
    url: Optional[str] = None
    notes: Optional[str] = Field(default=None, sa_column=Column(Text))


class TechAsset(TimestampMixin, table=True):
    __tablename__ = "tech_assets"

    id: Optional[int] = Field(default=None, primary_key=True)
    hostname: str = Field(index=True)
    category: str = Field(index=True)
    location: str = Field(index=True)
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
    notes: Optional[str] = Field(default=None, sa_column=Column(Text))


class Bill(TimestampMixin, table=True):
    __tablename__ = "bills"

    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    category: str = Field(index=True)
    amount: float
    due_day: Optional[int] = Field(default=None, ge=1, le=31)
    renewal_date: Optional[date] = None
    frequency: str = Field(default="Monthly")
    autopay: bool = Field(default=False)
    notes: Optional[str] = Field(default=None, sa_column=Column(Text))


class Attachment(SQLModel, table=True):
    __tablename__ = "attachments"

    id: Optional[int] = Field(default=None, primary_key=True)
    owner_type: str = Field(index=True)  # home_asset | tech_asset
    owner_id: int = Field(index=True)
    kind: str = Field(index=True)  # photo | attachment
    original_name: str
    stored_path: str
    content_type: Optional[str] = None
    size_bytes: int = 0
    uploaded_at: datetime = Field(default_factory=utcnow)


class ChangeHistory(SQLModel, table=True):
    __tablename__ = "change_history"

    id: Optional[int] = Field(default=None, primary_key=True)
    entity_type: str = Field(index=True)  # home_asset | tech_asset | bill
    entity_id: int = Field(index=True)
    action: str  # created | updated | archived | unarchived | deleted
    changed_at: datetime = Field(default_factory=utcnow, index=True)
    changes_json: str = Field(default="[]", sa_column=Column(Text))


class PillOption(SQLModel, table=True):
    __tablename__ = "pill_options"
    __table_args__ = (UniqueConstraint("scope", "kind", "name", name="uq_pill_option_scope_kind_name"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    scope: str = Field(index=True)  # home_assets | tech_assets | bills
    kind: str = Field(index=True)  # category | location
    name: str = Field(index=True)
    color: Optional[str] = None  # hex #rrggbb or None for default color


class AppSetting(SQLModel, table=True):
    __tablename__ = "app_settings"

    key: str = Field(primary_key=True)
    value: str = Field(default="", sa_column=Column(Text))
