from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, StrictInt, field_validator


def _require_non_empty(value: str, label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{label} cannot be empty.")
    return cleaned


def _validate_money(value: Decimal) -> Decimal:
    if not value.is_finite():
        raise ValueError("Price must be a finite decimal.")
    if value < Decimal("0"):
        raise ValueError("Price must be zero or greater.")
    exponent = value.as_tuple().exponent
    if isinstance(exponent, int) and exponent < -2:
        raise ValueError("Price can have at most two decimal places.")
    return value.quantize(Decimal("0.01"))


class _ProductFieldsBase(BaseModel):
    sku: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    category_id: int = Field(gt=0)
    price: Decimal
    low_stock_threshold: int = Field(ge=0)

    @field_validator("sku")
    @classmethod
    def validate_sku(cls, value: str) -> str:
        return _require_non_empty(value, "SKU")

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _require_non_empty(value, "Product name")

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None

    @field_validator("price")
    @classmethod
    def validate_price(cls, value: Decimal) -> Decimal:
        return _validate_money(value)


class ProductCreate(_ProductFieldsBase):
    initial_quantity: int = Field(ge=0)


class ProductUpdate(_ProductFieldsBase):
    is_active: bool | None = None


class ProductOut(BaseModel):
    id: int
    sku: str
    name: str
    description: str | None
    category_id: int
    category_name: str
    price: Decimal
    low_stock_threshold: int
    quantity_on_hand: int
    is_low_stock: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ProductListResponse(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    page_size: int


class StockAdjustmentRequest(BaseModel):
    adjustment: StrictInt


class StockAdjustmentResponse(BaseModel):
    product_id: int
    quantity_on_hand: int
    is_low_stock: bool
    updated_at: datetime
