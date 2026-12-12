from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import get_session_factory
from app.models.user import User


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


def main() -> None:
    settings = get_settings()
    with get_session_factory()() as db:
        user = seed_admin(
            db,
            email=settings.ADMIN_EMAIL,
            password=settings.ADMIN_PASSWORD,
            full_name=settings.ADMIN_FULL_NAME,
        )
        print(f"Administrator ready: {user.email}")


if __name__ == "__main__":
    main()
