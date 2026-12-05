"""The one FastAPI app.  Run from the repo root:  uvicorn core.main:app"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from . import api, config, integrations, payments, seed, ws

log = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app: FastAPI):
    seed.prepare()
    if seed.seed_if_empty():
        log.info("loaded seed data")
    log.info("recovered %d unfinished payments", payments.recover())
    log.info("integrations: %s", integrations.status())
    yield


app = FastAPI(title="FinNexus OS", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1024)  # snapshots carry up to 1000 transactions
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_origin_regex=config.CORS_ORIGIN_REGEX,
    allow_methods=["GET", "POST", "PUT"],  # all the API uses
    allow_headers=["Authorization", "Content-Type"],
)

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",  # balances and transactions must not sit in shared caches
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",  # ignored over plain http
}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    return response


@app.exception_handler(payments.PaymentInterrupted)
async def interrupted(request: Request, error: payments.PaymentInterrupted):
    return JSONResponse(
        {"detail": "payment interrupted", "request_event_id": error.request_event_id},
        status_code=503,
    )


@app.exception_handler(payments.PaymentError)
async def bad_payment(request: Request, error: payments.PaymentError):
    code = 409 if isinstance(error, payments.IdempotencyConflict) else 400
    return JSONResponse({"detail": str(error)}, status_code=code)


@app.get("/health")
def health():
    return {"ok": True, "integrations": integrations.status()}


app.include_router(api.router)
app.include_router(ws.router)
for module_router in integrations.routers():
    app.include_router(module_router)
