from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.routes.auth import router as auth_router
from app.routes.categories import router as categories_router
from app.routes.dashboard import router as dashboard_router
from app.routes.health import router as health_router
from app.routes.orders import router as orders_router
from app.routes.products import router as products_router


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(title="StockFlow API", version="1.0.0")

    application.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.CORS_ORIGIN],
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    register_exception_handlers(application)
    application.include_router(health_router, prefix="/api")
    application.include_router(auth_router, prefix="/api")
    application.include_router(categories_router, prefix="/api")
    application.include_router(products_router, prefix="/api")
    application.include_router(orders_router, prefix="/api")
    application.include_router(dashboard_router, prefix="/api")
    return application


app = create_app()
