from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, StrictInt, field_validator

OrderStatus = Literal["pending", "completed", "cancelled"]


class OrderItemCreate(BaseModel):
    product_id: StrictInt = Field(gt=0)
    quantity: StrictInt = Field(gt=0)


class OrderCreate(BaseModel):
    customer_name: str = Field(min_length=1, max_length=200)
    customer_contact: str | None = Field(default=None, max_length=255)
    items: list[OrderItemCreate] = Field(min_length=1)

    @field_validator("customer_name")
    @classmethod
    def validate_customer_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Customer name cannot be empty.")
        return cleaned

    @field_validator("customer_contact")
    @classmethod
    def normalize_contact(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None


class OrderItemOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    quantity: int
    unit_price: Decimal
    line_total: Decimal


class OrderOut(BaseModel):
    id: int
    order_number: str
    customer_name: str
    customer_contact: str | None
    status: str
    total_amount: Decimal
    created_by: int
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None
    cancelled_at: datetime | None
    items: list[OrderItemOut]


class OrderSummaryOut(BaseModel):
    id: int
    order_number: str
    customer_name: str
    customer_contact: str | None
    status: str
    total_amount: Decimal
    item_count: int
    created_at: datetime


class OrderListResponse(BaseModel):
    items: list[OrderSummaryOut]
    total: int
    page: int
    page_size: int
