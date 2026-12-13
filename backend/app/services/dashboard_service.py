from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, joinedload

from app.models.inventory import Inventory
from app.models.order import Order
from app.models.product import Product
from app.schemas.dashboard import (
    DashboardSummaryOut,
    LowStockProductOut,
    RecentOrderOut,
)


def get_dashboard_summary(db: Session) -> DashboardSummaryOut:
    active_products_count, total_stock_units = db.execute(
        select(
            func.count(Product.id),
            func.coalesce(func.sum(Inventory.quantity_on_hand), 0),
        )
        .join(Inventory, Inventory.product_id == Product.id)
        .where(Product.is_active.is_(True))
    ).one()

    pending_orders_count, completed_orders_count, total_sales_amount = db.execute(
        select(
            func.coalesce(
                func.sum(case((Order.status == "pending", 1), else_=0)), 0
            ),
            func.coalesce(
                func.sum(case((Order.status == "completed", 1), else_=0)), 0
            ),
            func.coalesce(
                func.sum(
                    case((Order.status == "completed", Order.total_amount), else_=0)
                ),
                Decimal("0.00"),
            ),
        )
    ).one()

    low_stock_rows = list(
        db.scalars(
            select(Product)
            .join(Product.inventory)
            .options(joinedload(Product.category), joinedload(Product.inventory))
            .where(
                Product.is_active.is_(True),
                Inventory.quantity_on_hand <= Product.low_stock_threshold,
            )
            .order_by(Inventory.quantity_on_hand.asc(), func.lower(Product.name))
        )
    )

    recent_order_rows = list(
        db.scalars(
            select(Order)
            .order_by(Order.created_at.desc(), Order.id.desc())
            .limit(5)
        )
    )

    low_stock_products = [
        LowStockProductOut(
            id=p.id,
            sku=p.sku,
            name=p.name,
            category_name=p.category.name,
            quantity_on_hand=p.inventory.quantity_on_hand,
            low_stock_threshold=p.low_stock_threshold,
        )
        for p in low_stock_rows
    ]

    recent_orders = [
        RecentOrderOut(
            id=o.id,
            order_number=o.order_number,
            customer_name=o.customer_name,
            status=o.status,
            total_amount=o.total_amount,
            created_at=o.created_at,
        )
        for o in recent_order_rows
    ]

    return DashboardSummaryOut(
        active_products_count=int(active_products_count),
        total_stock_units=int(total_stock_units),
        pending_orders_count=int(pending_orders_count),
        completed_orders_count=int(completed_orders_count),
        low_stock_count=len(low_stock_products),
        total_sales_amount=Decimal(total_sales_amount).quantize(Decimal("0.01")),
        low_stock_products=low_stock_products,
        recent_orders=recent_orders,
    )
