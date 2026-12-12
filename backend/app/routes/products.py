from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.product import (
    ProductCreate,
    ProductListResponse,
    ProductOut,
    ProductUpdate,
    StockAdjustmentRequest,
    StockAdjustmentResponse,
)
from app.services.inventory_service import adjust_stock
from app.services.product_service import (
    create_product,
    deactivate_product,
    get_product_by_id,
    list_products,
    update_product,
)

router = APIRouter(prefix="/products", tags=["products"])


@router.get("", response_model=ProductListResponse)
def get_products(
    search: str | None = None,
    category_id: int | None = Query(default=None, gt=0),
    low_stock_only: bool = False,
    include_inactive: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int | None = Query(default=None, ge=1, le=100),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProductListResponse:
    return list_products(
        db,
        search=search,
        category_id=category_id,
        low_stock_only=low_stock_only,
        include_inactive=include_inactive,
        page=page,
        page_size=page_size,
    )


@router.get("/{product_id}", response_model=ProductOut)
def get_product(
    product_id: int = Path(gt=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProductOut:
    return get_product_by_id(db, product_id)


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def post_product(
    payload: ProductCreate,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProductOut:
    return create_product(db, payload)


@router.put("/{product_id}", response_model=ProductOut)
def put_product(
    payload: ProductUpdate,
    product_id: int = Path(gt=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProductOut:
    return update_product(db, product_id, payload)


@router.delete("/{product_id}", response_model=ProductOut)
def delete_product(
    product_id: int = Path(gt=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProductOut:
    return deactivate_product(db, product_id)


@router.post("/{product_id}/stock_adjustment", response_model=StockAdjustmentResponse)
def post_stock_adjustment(
    payload: StockAdjustmentRequest,
    product_id: int = Path(gt=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StockAdjustmentResponse:
    return adjust_stock(db, product_id, payload.adjustment)
