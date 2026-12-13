from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel


class LowStockProductOut(BaseModel):
    id: int
    sku: str
    name: str
    category_name: str
    quantity_on_hand: int
    low_stock_threshold: int


class RecentOrderOut(BaseModel):
    id: int
    order_number: str
    customer_name: str
    status: str
    total_amount: Decimal
    created_at: datetime


class DashboardSummaryOut(BaseModel):
    active_products_count: int
    total_stock_units: int
    pending_orders_count: int
    completed_orders_count: int
    low_stock_count: int
    total_sales_amount: Decimal
    low_stock_products: list[LowStockProductOut]
    recent_orders: list[RecentOrderOut]
