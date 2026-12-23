from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class HomeAsset(Base):
    __tablename__ = "home_assets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    location: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    make: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    model: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    serial_number: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, index=True)
    style: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    purchased_from: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    purchase_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    purchase_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    lifetime_warranty: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    warranty_expires: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    warranty_details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    photos: Mapped[list["HomeAssetPhoto"]] = relationship(
        back_populates="home_asset",
        cascade="all, delete-orphan",
        order_by="HomeAssetPhoto.id.asc()",
    )
    attachments: Mapped[list["AssetAttachment"]] = relationship(
        primaryjoin="and_(AssetAttachment.domain=='home', foreign(AssetAttachment.asset_id)==HomeAsset.id)",
        viewonly=True,
        order_by="AssetAttachment.id.asc()",
    )


class HomeAssetPhoto(Base):
    __tablename__ = "home_asset_photos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    home_asset_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("home_assets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    filename: Mapped[str] = mapped_column(String(300), nullable=False)
    caption: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    home_asset: Mapped["HomeAsset"] = relationship(back_populates="photos")


class TechAsset(Base):
    __tablename__ = "tech_assets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    location: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    make: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    model: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    serial_number: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, index=True)

    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    internal_dns: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    tailscale_ip: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    tailscale_dns: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    mac_address: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)

    os: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    cpu: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    ram: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    disk: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)

    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    attachments: Mapped[list["AssetAttachment"]] = relationship(
        primaryjoin="and_(AssetAttachment.domain=='tech', foreign(AssetAttachment.asset_id)==TechAsset.id)",
        viewonly=True,
        order_by="AssetAttachment.id.asc()",
    )


class AssetAttachment(Base):
    __tablename__ = "asset_attachments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    domain: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # 'home' or 'tech'
    asset_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    filename: Mapped[str] = mapped_column(String(300), nullable=False)
    original_name: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class AssetHistory(Base):
    __tablename__ = "asset_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    domain: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # 'home' or 'tech'
    asset_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(32), nullable=False)  # 'created', 'updated', 'archived', 'unarchived'
    changes_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Bill(Base):
    __tablename__ = "bills"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    frequency: Mapped[Optional[str]] = mapped_column(String(50), nullable=True, index=True)
    renewal_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    due_day: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    autopay: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )
