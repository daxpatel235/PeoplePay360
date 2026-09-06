"""PeoplePay360 API application."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import settings
from app.core.database import engine
from app.core.exceptions import AppException
from app.routers import analytics as analytics_router
from app.routers import attendance as attendance_router
from app.routers import audit as audit_router
from app.routers import auth as auth_router
from app.routers import contracts as contracts_router
from app.routers import documents as documents_router
from app.routers import employees as employees_router
from app.routers import me as me_router
from app.routers import notifications as notifications_router
from app.routers import onboarding as onboarding_router
from app.routers import organization as organization_router
from app.routers import payroll as payroll_router
from app.routers import payruns as payruns_router
from app.routers import payslips as payslips_router
from app.routers import recruitment as recruitment_router
from app.routers import salary_structures as salary_structures_router
from app.routers import timeoff as timeoff_router
from app.routers import timeoff_admin as timeoff_admin_router
from app.routers import working_schedules as working_schedules_router

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s %(levelname)-8s [%(name)s] %(message)s",
)
logger = logging.getLogger("peoplepay360")

@asynccontextmanager
async def lifespan(_: FastAPI):
    backend = "SQLite" if settings.is_sqlite else "PostgreSQL"
    logger.info("PeoplePay360 API starting (env=%s, db=%s)", settings.APP_ENV, backend)
    yield
    logger.info("PeoplePay360 API shutting down")


app = FastAPI(
    lifespan=lifespan,
    title="PeoplePay360 API",
    version="1.0.0",
    description=(
        "Offline-first HR and Payroll ERP backend.\n\n"
        "Employee -> Contract -> Working Schedule -> Attendance / Time Off -> "
        "Salary Structure -> Salary Rules -> Payrun -> Payslip -> Payment.\n\n"
        "All payroll figures are computed by a deterministic, configuration-driven "
        "engine; no amounts are hardcoded."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------------------------------
# Exception handling - every error leaves as {"error": {...}}
# --------------------------------------------------------------------------


@app.exception_handler(AppException)
async def handle_app_exception(_: Request, exc: AppException) -> JSONResponse:
    if exc.status_code >= 500:
        logger.error("%s: %s", exc.code, exc.message)
    return JSONResponse(status_code=exc.status_code, content=exc.to_dict())


@app.exception_handler(RequestValidationError)
async def handle_validation_error(
    _: Request, exc: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "The submitted data is invalid.",
                "details": [
                    {
                        "field": ".".join(str(p) for p in err.get("loc", [])[1:]),
                        "message": err.get("msg"),
                    }
                    for err in exc.errors()
                ],
            }
        },
    )


@app.exception_handler(Exception)
async def handle_unexpected(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An unexpected server error occurred.",
            }
        },
    )


# --------------------------------------------------------------------------
# Routes
# --------------------------------------------------------------------------

API_PREFIX = "/api/v1"
app.include_router(auth_router.router, prefix=API_PREFIX)
app.include_router(employees_router.router, prefix=API_PREFIX)
app.include_router(contracts_router.router, prefix=API_PREFIX)
app.include_router(attendance_router.router, prefix=API_PREFIX)
app.include_router(salary_structures_router.router, prefix=API_PREFIX)
app.include_router(payruns_router.router, prefix=API_PREFIX)
app.include_router(payslips_router.router, prefix=API_PREFIX)
app.include_router(payroll_router.router, prefix=API_PREFIX)
app.include_router(audit_router.router, prefix=API_PREFIX)
app.include_router(analytics_router.router, prefix=API_PREFIX)
app.include_router(working_schedules_router.router, prefix=API_PREFIX)
app.include_router(me_router.router, prefix=API_PREFIX)
app.include_router(organization_router.router, prefix=API_PREFIX)
app.include_router(recruitment_router.router, prefix=API_PREFIX)
app.include_router(onboarding_router.router, prefix=API_PREFIX)
app.include_router(documents_router.router, prefix=API_PREFIX)
app.include_router(notifications_router.router, prefix=API_PREFIX)
# Registered before the approval router: its static /time-off/types and
# /time-off/allocations paths must be matched before that router's
# /time-off/{request_id} parameter can swallow them.
app.include_router(timeoff_admin_router.router, prefix=API_PREFIX)
app.include_router(timeoff_router.router, prefix=API_PREFIX)


@app.get("/health", tags=["System"], summary="Health check")
def health() -> dict:
    """Reports API and database connectivity."""
    database = "connected"
    status_value = "ok"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:  # pragma: no cover - infrastructure failure path
        logger.error("Database health check failed: %s", exc)
        database = "unavailable"
        status_value = "degraded"
    return {"status": status_value, "database": database, "version": app.version}
