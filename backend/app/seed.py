import argparse
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import get_session_factory
from app.models.category import Category
from app.models.order import Order
from app.models.product import Product
from app.models.user import User
from app.schemas.order import OrderCreate, OrderItemCreate
from app.schemas.product import ProductCreate
from app.services.category_service import create_category
from app.services.order_service import cancel_order, complete_order, place_order
from app.services.product_service import create_product


def seed_admin(
    db: Session,
    email: str,
    password: str,
    full_name: str = "StockFlow Administrator",
) -> User:
    normalized_email = email.strip().lower()
    if not normalized_email or not password:
        raise ValueError("ADMIN_EMAIL and ADMIN_PASSWORD must be configured.")

    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing:
        return existing

    admin = User(
        email=normalized_email,
        password_hash=hash_password(password),
        full_name=full_name.strip() or "StockFlow Administrator",
        role="administrator",
        is_active=True,
    )
    try:
        db.add(admin)
        db.commit()
        db.refresh(admin)
    except Exception:
        db.rollback()
        raise
    return admin


def seed_sample_data(db: Session, admin_user: User) -> None:
    sample_categories = [
        "[Sample] Electronics",
        "[Sample] Office Supplies",
        "[Sample] Networking",
        "[Sample] Storage",
    ]
    categories_by_name: dict[str, Category] = {}
    for cat_name in sample_categories:
        existing = db.scalar(
            select(Category).where(func.lower(Category.name) == cat_name.lower())
        )
        categories_by_name[cat_name] = existing or create_category(db, cat_name)

    sample_products = [
        (
            "SAMPLE_001",
            "[Sample] USB Mouse",
            "[Sample] Wired optical mouse for catalog testing.",
            "[Sample] Electronics",
            Decimal("25.00"),
            10,
            45,
        ),
        (
            "SAMPLE_002",
            "[Sample] Mechanical Keyboard",
            "[Sample] Compact keyboard seeded below low stock threshold.",
            "[Sample] Electronics",
            Decimal("75.00"),
            5,
            3,
        ),
        (
            "SAMPLE_003",
            "[Sample] Limited Demo Unit",
            "[Sample] Single unit item reserved for concurrency testing.",
            "[Sample] Electronics",
            Decimal("40.00"),
            1,
            1,
        ),
        (
            "SAMPLE_004",
            "[Sample] Notebook Pack",
            "[Sample] Ruled paper pack for office catalog.",
            "[Sample] Office Supplies",
            Decimal("12.50"),
            10,
            60,
        ),
        (
            "SAMPLE_005",
            "[Sample] Ergonomic Desk Stand",
            "[Sample] Aluminum laptop stand.",
            "[Sample] Office Supplies",
            Decimal("49.00"),
            8,
            28,
        ),
        (
            "SAMPLE_006",
            "[Sample] Whiteboard Marker Set",
            "[Sample] Four color dry erase marker pack.",
            "[Sample] Office Supplies",
            Decimal("9.50"),
            15,
            12,
        ),
        (
            "SAMPLE_007",
            "[Sample] Gigabit Switch 8 Port",
            "[Sample] Unmanaged desktop ethernet switch.",
            "[Sample] Networking",
            Decimal("59.00"),
            5,
            22,
        ),
        (
            "SAMPLE_008",
            "[Sample] Cat6 Patch Cable 5m",
            "[Sample] Shielded ethernet patch cord.",
            "[Sample] Networking",
            Decimal("8.00"),
            20,
            80,
        ),
        (
            "SAMPLE_009",
            "[Sample] WiFi 6 Access Point",
            "[Sample] Dual band ceiling mount access point.",
            "[Sample] Networking",
            Decimal("129.00"),
            4,
            15,
        ),
        (
            "SAMPLE_010",
            "[Sample] NVMe SSD 1TB",
            "[Sample] Internal solid state drive.",
            "[Sample] Storage",
            Decimal("89.00"),
            6,
            34,
        ),
        (
            "SAMPLE_011",
            "[Sample] Portable Backup Drive",
            "[Sample] USB 3 external drive seeded below threshold.",
            "[Sample] Storage",
            Decimal("64.00"),
            5,
            4,
        ),
        (
            "SAMPLE_012",
            "[Sample] USB Flash Drive 64GB",
            "[Sample] Compact flash drive for backups.",
            "[Sample] Storage",
            Decimal("14.00"),
            15,
            50,
        ),
    ]

    products_by_sku: dict[str, Product] = {}
    for sku, name, desc, cat_name, price, threshold, initial_qty in sample_products:
        existing_product = db.scalar(
            select(Product).where(func.lower(Product.sku) == sku.lower())
        )
        if existing_product:
            products_by_sku[sku] = existing_product
            continue

        created = create_product(
            db,
            ProductCreate(
                sku=sku,
                name=name,
                description=desc,
                category_id=categories_by_name[cat_name].id,
                price=price,
                low_stock_threshold=threshold,
                initial_quantity=initial_qty,
            ),
        )
        loaded = db.get(Product, created.id)
        assert loaded is not None
        products_by_sku[sku] = loaded

    existing_sample_orders = db.scalar(
        select(func.count())
        .select_from(Order)
        .where(Order.customer_name.ilike("[Sample]%"))
    )
    if existing_sample_orders == 0:
        sample_order_specs = [
            (
                "[Sample] Customer One",
                "sample1@example.com",
                [("SAMPLE_001", 2), ("SAMPLE_004", 3)],
                "completed",
            ),
            (
                "[Sample] Customer Two",
                "sample2@example.com",
                [("SAMPLE_007", 1), ("SAMPLE_008", 5)],
                "completed",
            ),
            (
                "[Sample] Customer Three",
                "sample3@example.com",
                [("SAMPLE_010", 2)],
                "completed",
            ),
            (
                "[Sample] Customer Four",
                "sample4@example.com",
                [("SAMPLE_005", 1), ("SAMPLE_012", 4)],
                "completed",
            ),
            (
                "[Sample] Customer Five",
                "sample5@example.com",
                [("SAMPLE_009", 1), ("SAMPLE_008", 4)],
                "pending",
            ),
            (
                "[Sample] Customer Six",
                "sample6@example.com",
                [("SAMPLE_001", 3), ("SAMPLE_012", 2)],
                "pending",
            ),
            (
                "[Sample] Customer Seven",
                None,
                [("SAMPLE_004", 5), ("SAMPLE_005", 2)],
                "pending",
            ),
            (
                "[Sample] Customer Eight",
                "sample8@example.com",
                [("SAMPLE_010", 1), ("SAMPLE_007", 2)],
                "cancelled",
            ),
        ]

        for customer_name, contact, items_spec, target_status in sample_order_specs:
            order = place_order(
                db,
                admin_user.id,
                OrderCreate(
                    customer_name=customer_name,
                    customer_contact=contact,
                    items=[
                        OrderItemCreate(
                            product_id=products_by_sku[sku].id,
                            quantity=qty,
                        )
                        for sku, qty in items_spec
                    ],
                ),
            )
            if target_status == "completed":
                complete_order(db, order.id)
            elif target_status == "cancelled":
                cancel_order(db, order.id)


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed StockFlow database.")
    parser.add_argument(
        "--sample-data",
        action="store_true",
        help="Also insert clearly labelled sample categories, products, and orders.",
    )
    args = parser.parse_args()

    settings = get_settings()
    with get_session_factory()() as db:
        user = seed_admin(
            db,
            email=settings.ADMIN_EMAIL,
            password=settings.ADMIN_PASSWORD,
            full_name=settings.ADMIN_FULL_NAME,
        )
        print(f"Administrator ready: {user.email}")
        if args.sample_data:
            seed_sample_data(db, user)
            print("Clearly labelled sample data ready.")


if __name__ == "__main__":
    main()
