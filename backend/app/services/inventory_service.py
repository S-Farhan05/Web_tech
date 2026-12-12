from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.models.inventory import Inventory
from app.models.product import Product
from app.schemas.product import StockAdjustmentResponse


def adjust_stock(
    db: Session, product_id: int, adjustment: int
) -> StockAdjustmentResponse:
    try:
        inventory = db.scalar(
            select(Inventory)
            .where(Inventory.product_id == product_id)
            .with_for_update()
        )
        if not inventory:
            raise NotFoundError("Product not found.")

        product = db.scalar(select(Product).where(Product.id == product_id))
        assert product is not None

        new_quantity = inventory.quantity_on_hand + adjustment
        if new_quantity < 0:
            raise ConflictError(
                f"Stock cannot go below zero. Available stock: {inventory.quantity_on_hand}.",
                code="insufficient_stock",
                details={
                    "product_id": product_id,
                    "available": inventory.quantity_on_hand,
                    "adjustment": adjustment,
                },
            )

        inventory.quantity_on_hand = new_quantity
        db.commit()
        db.refresh(inventory)
        return StockAdjustmentResponse(
            product_id=inventory.product_id,
            quantity_on_hand=inventory.quantity_on_hand,
            is_low_stock=inventory.quantity_on_hand <= product.low_stock_threshold,
            updated_at=inventory.updated_at,
        )
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError("Stock cannot go below zero.", code="insufficient_stock") from exc
    except Exception:
        db.rollback()
        raise
