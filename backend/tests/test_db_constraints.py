import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session


def _seed_user_category_product(db: Session) -> tuple[int, int, int]:
    user_id = db.execute(
        text(
            "INSERT INTO users (email, password_hash, full_name, role) "
            "VALUES ('admin@test.local', 'hash', 'Test Admin', 'administrator') RETURNING id"
        )
    ).scalar_one()
    category_id = db.execute(
        text("INSERT INTO categories (name) VALUES ('Electronics') RETURNING id")
    ).scalar_one()
    product_id = db.execute(
        text(
            "INSERT INTO products (sku, name, category_id, price, low_stock_threshold) "
            "VALUES ('SKU-001', 'Mouse', :category_id, 25.00, 5) RETURNING id"
        ),
        {"category_id": category_id},
    ).scalar_one()
    db.execute(
        text("INSERT INTO inventory (product_id, quantity_on_hand) VALUES (:pid, 10)"),
        {"pid": product_id},
    )
    db.commit()
    return user_id, category_id, product_id


def test_negative_stock_rejected_by_database(db_session: Session) -> None:
    _, _, product_id = _seed_user_category_product(db_session)

    with pytest.raises(IntegrityError):
        db_session.execute(
            text("UPDATE inventory SET quantity_on_hand = -1 WHERE product_id = :pid"),
            {"pid": product_id},
        )
        db_session.commit()
    db_session.rollback()


def test_order_item_zero_quantity_rejected(db_session: Session) -> None:
    user_id, _, product_id = _seed_user_category_product(db_session)
    order_id = db_session.execute(
        text(
            "INSERT INTO orders (order_number, customer_name, status, total_amount, created_by) "
            "VALUES ('ORD000001', 'Alice', 'pending', 0.00, :uid) RETURNING id"
        ),
        {"uid": user_id},
    ).scalar_one()
    db_session.commit()

    with pytest.raises(IntegrityError):
        db_session.execute(
            text(
                "INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total) "
                "VALUES (:oid, :pid, 0, 25.00, 0.00)"
            ),
            {"oid": order_id, "pid": product_id},
        )
        db_session.commit()
    db_session.rollback()


def test_invalid_order_status_rejected(db_session: Session) -> None:
    user_id, _, _ = _seed_user_category_product(db_session)

    with pytest.raises(IntegrityError):
        db_session.execute(
            text(
                "INSERT INTO orders "
                "(order_number, customer_name, status, total_amount, created_by) "
                "VALUES ('ORD000002', 'Bob', 'shipped', 10.00, :uid)"
            ),
            {"uid": user_id},
        )
        db_session.commit()
    db_session.rollback()


def test_mismatched_line_total_rejected(db_session: Session) -> None:
    user_id, _, product_id = _seed_user_category_product(db_session)
    order_id = db_session.execute(
        text(
            "INSERT INTO orders (order_number, customer_name, status, total_amount, created_by) "
            "VALUES ('ORD000003', 'Carol', 'pending', 50.00, :uid) RETURNING id"
        ),
        {"uid": user_id},
    ).scalar_one()
    db_session.commit()

    with pytest.raises(IntegrityError):
        db_session.execute(
            text(
                "INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total) "
                "VALUES (:oid, :pid, 2, 25.00, 40.00)"
            ),
            {"oid": order_id, "pid": product_id},
        )
        db_session.commit()
    db_session.rollback()


def test_order_item_nonexistent_product_rejected(db_session: Session) -> None:
    user_id, _, _ = _seed_user_category_product(db_session)
    order_id = db_session.execute(
        text(
            "INSERT INTO orders (order_number, customer_name, status, total_amount, created_by) "
            "VALUES ('ORD000004', 'Dan', 'pending', 25.00, :uid) RETURNING id"
        ),
        {"uid": user_id},
    ).scalar_one()
    db_session.commit()

    with pytest.raises(IntegrityError):
        db_session.execute(
            text(
                "INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total) "
                "VALUES (:oid, 999999, 1, 25.00, 25.00)"
            ),
            {"oid": order_id},
        )
        db_session.commit()
    db_session.rollback()


def test_duplicate_product_in_same_order_and_restrict_delete_rejected(
    db_session: Session,
) -> None:
    user_id, category_id, product_id = _seed_user_category_product(db_session)
    order_id = db_session.execute(
        text(
            "INSERT INTO orders (order_number, customer_name, status, total_amount, created_by) "
            "VALUES ('ORD000005', 'Eve', 'pending', 25.00, :uid) RETURNING id"
        ),
        {"uid": user_id},
    ).scalar_one()
    db_session.execute(
        text(
            "INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total) "
            "VALUES (:oid, :pid, 1, 25.00, 25.00)"
        ),
        {"oid": order_id, "pid": product_id},
    )
    db_session.commit()

    with pytest.raises(IntegrityError):
        db_session.execute(
            text(
                "INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total) "
                "VALUES (:oid, :pid, 2, 25.00, 50.00)"
            ),
            {"oid": order_id, "pid": product_id},
        )
        db_session.commit()
    db_session.rollback()

    with pytest.raises(IntegrityError):
        db_session.execute(
            text("DELETE FROM categories WHERE id = :cid"),
            {"cid": category_id},
        )
        db_session.commit()
    db_session.rollback()
