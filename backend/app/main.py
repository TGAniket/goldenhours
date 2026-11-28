import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from .config import settings
from .db import engine
from .routers import auth, hospitals, journeys, matching, requests

log = logging.getLogger("goldenhour")
app = FastAPI(title="GoldenHour API", version="0.1.0",
              description="Prototype. Demo data only; not a clinical or emergency dispatch system. Call 112 in an emergency.")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
for r in (auth.router, hospitals.router, requests.router, matching.router, journeys.router):
    app.include_router(r)


@app.get("/health", tags=["meta"])
def health():
    try:
        with engine.connect() as c:
            c.execute(text("SELECT 1"))
        return {"status": "ok", "database": "ok"}
    except Exception as e:  # noqa
        return JSONResponse({"status": "degraded", "database": "error", "detail": str(e)[:200]}, status_code=503)


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    log.exception("Unhandled error")
    return JSONResponse({"detail": "Internal server error"}, status_code=500)
