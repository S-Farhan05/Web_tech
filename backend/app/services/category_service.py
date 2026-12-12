from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError
from app.models.category import Category


def list_categories(db: Session) -> list[Category]:
    return list(db.scalars(select(Category).order_by(func.lower(Category.name), Category.id)))


def create_category(db: Session, name: str) -> Category:
    cleaned = name.strip()
    try:
        existing = db.scalar(
            select(Category).where(func.lower(Category.name) == cleaned.lower())
        )
        if existing:
            raise ConflictError("Category already exists.", code="duplicate_category")

        category = Category(name=cleaned)
        db.add(category)
        db.commit()
        db.refresh(category)
        return category
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError("Category already exists.", code="duplicate_category") from exc
    except Exception:
        db.rollback()
        raise
