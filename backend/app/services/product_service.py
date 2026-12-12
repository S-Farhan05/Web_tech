from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.errors import ConflictError, NotFoundError
from app.models.category import Category
from app.models.inventory import Inventory
from app.models.product import Product
from app.schemas.product import (
    ProductCreate,
    ProductListResponse,
    ProductOut,
    ProductUpdate,
)


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def to_product_out(product: Product) -> ProductOut:
    qty = product.inventory.quantity_on_hand
    return ProductOut(
        id=product.id,
        sku=product.sku,
        name=product.name,
        description=product.description,
        category_id=product.category_id,
        category_name=product.category.name,
        price=product.price,
        low_stock_threshold=product.low_stock_threshold,
        quantity_on_hand=qty,
        is_low_stock=qty <= product.low_stock_threshold,
        is_active=product.is_active,
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


def create_product(db: Session, payload: ProductCreate) -> ProductOut:
    try:
        category = db.scalar(
            select(Category).where(Category.id == payload.category_id)
        )
        if not category:
            raise NotFoundError("Category not found.")

        existing_sku = db.scalar(
            select(Product).where(func.lower(Product.sku) == payload.sku.lower())
        )
        if existing_sku:
            raise ConflictError("Product SKU already exists.", code="duplicate_sku")

        product = Product(
            sku=payload.sku,
            name=payload.name,
            description=payload.description,
            category_id=payload.category_id,
            price=payload.price,
            low_stock_threshold=payload.low_stock_threshold,
            is_active=True,
        )
        db.add(product)
        db.flush()

        inventory = Inventory(
            product_id=product.id,
            quantity_on_hand=payload.initial_quantity,
        )
        db.add(inventory)
        db.commit()

        loaded = db.scalar(
            select(Product)
            .options(joinedload(Product.category), joinedload(Product.inventory))
            .where(Product.id == product.id)
        )
        assert loaded is not None
        return to_product_out(loaded)
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError("Product SKU already exists.", code="duplicate_sku") from exc
    except Exception:
        db.rollback()
        raise


def list_products(
    db: Session,
    *,
    search: str | None = None,
    category_id: int | None = None,
    low_stock_only: bool = False,
    include_inactive: bool = False,
    page: int = 1,
    page_size: int | None = None,
) -> ProductListResponse:
    effective_page_size = page_size or get_settings().DEFAULT_PAGE_SIZE

    stmt = (
        select(Product)
        .join(Product.inventory)
        .options(joinedload(Product.category), joinedload(Product.inventory))
    )

    if not include_inactive:
        stmt = stmt.where(Product.is_active.is_(True))
    if category_id is not None:
        stmt = stmt.where(Product.category_id == category_id)
    if low_stock_only:
        stmt = stmt.where(Inventory.quantity_on_hand <= Product.low_stock_threshold)
    if search and search.strip():
        pattern = f"%{_escape_like(search.strip())}%"
        stmt = stmt.where(
            or_(
                Product.name.ilike(pattern, escape="\\"),
                Product.sku.ilike(pattern, escape="\\"),
            )
        )

    count_stmt = select(func.count()).select_from(
        stmt.options().with_only_columns(Product.id).order_by(None).subquery()
    )
    total = db.scalar(count_stmt) or 0

    rows = list(
        db.scalars(
            stmt.order_by(func.lower(Product.name), Product.id)
            .offset((page - 1) * effective_page_size)
            .limit(effective_page_size)
        )
    )

    return ProductListResponse(
        items=[to_product_out(p) for p in rows],
        total=total,
        page=page,
        page_size=effective_page_size,
    )


def get_product_by_id(db: Session, product_id: int) -> ProductOut:
    product = db.scalar(
        select(Product)
        .options(joinedload(Product.category), joinedload(Product.inventory))
        .where(Product.id == product_id)
    )
    if not product:
        raise NotFoundError("Product not found.")
    return to_product_out(product)


def update_product(
    db: Session, product_id: int, payload: ProductUpdate
) -> ProductOut:
    try:
        product = db.scalar(select(Product).where(Product.id == product_id))
        if not product:
            raise NotFoundError("Product not found.")

        category = db.scalar(
            select(Category).where(Category.id == payload.category_id)
        )
        if not category:
            raise NotFoundError("Category not found.")

        dup_sku = db.scalar(
            select(Product).where(
                Product.id != product_id,
                func.lower(Product.sku) == payload.sku.lower(),
            )
        )
        if dup_sku:
            raise ConflictError("Product SKU already exists.", code="duplicate_sku")

        product.sku = payload.sku
        product.name = payload.name
        product.description = payload.description
        product.category_id = payload.category_id
        product.price = payload.price
        product.low_stock_threshold = payload.low_stock_threshold
        if payload.is_active is not None:
            product.is_active = payload.is_active

        db.commit()
        db.expire_all()

        loaded = db.scalar(
            select(Product)
            .options(joinedload(Product.category), joinedload(Product.inventory))
            .where(Product.id == product_id)
        )
        assert loaded is not None
        return to_product_out(loaded)
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError("Product SKU already exists.", code="duplicate_sku") from exc
    except Exception:
        db.rollback()
        raise


def deactivate_product(db: Session, product_id: int) -> ProductOut:
    try:
        product = db.scalar(
            select(Product)
            .options(joinedload(Product.category), joinedload(Product.inventory))
            .where(Product.id == product_id)
        )
        if not product:
            raise NotFoundError("Product not found.")

        product.is_active = False
        db.commit()
        db.refresh(product)
        return to_product_out(product)
    except Exception:
        db.rollback()
        raise
