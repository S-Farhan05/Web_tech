from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AuthError
from app.core.security import create_access_token, verify_password
from app.models.user import User


def authenticate_user(db: Session, email: str, password: str) -> tuple[str, User]:
    normalized_email = email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if not user or not user.is_active or not verify_password(password, user.password_hash):
        raise AuthError("Invalid email or password.")
    token = create_access_token(user.id, user.role)
    return token, user


def get_active_user_by_id(db: Session, user_id: int) -> User:
    user = db.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
    if not user:
        raise AuthError("Invalid or expired token.")
    return user
