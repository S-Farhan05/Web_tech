from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.order import OrderCreate, OrderListResponse, OrderOut, OrderStatus
from app.services.order_service import (
    cancel_order,
    complete_order,
    get_order_by_id,
    list_orders,
    place_order,
)

router = APIRouter(prefix="/orders", tags=["orders"])


@router.get("", response_model=OrderListResponse)
def get_orders(
    status: OrderStatus | None = None,
    search: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int | None = Query(default=None, ge=1, le=100),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderListResponse:
    return list_orders(
        db,
        status=status,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.get("/{order_id}", response_model=OrderOut)
def get_order(
    order_id: int = Path(gt=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    return get_order_by_id(db, order_id)


@router.post("", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def post_order(
    payload: OrderCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    return place_order(db, current_user.id, payload)


@router.post("/{order_id}/complete", response_model=OrderOut)
def post_complete_order(
    order_id: int = Path(gt=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    return complete_order(db, order_id)


@router.post("/{order_id}/cancel", response_model=OrderOut)
def post_cancel_order(
    order_id: int = Path(gt=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    return cancel_order(db, order_id)
