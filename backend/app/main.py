import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from .db import init_db
from .routers import home_assets, tech_assets, bills, attachments, meta, settings
from . import about

app = FastAPI(title="Crab Track")

# CORS is mainly useful for local dev (Vite). In Docker we serve same-origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(home_assets.router)
app.include_router(tech_assets.router)
app.include_router(bills.router)
app.include_router(attachments.router)
app.include_router(meta.router)
app.include_router(settings.router)
app.include_router(about.router)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get("/health")
def health():
    return {"status": "ok"}


# Serve built frontend (copied into /app/static in Docker image)
STATIC_DIR = Path(os.getenv("STATIC_DIR", "/app/static"))
INDEX_FILE = STATIC_DIR / "index.html"

if STATIC_DIR.exists():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/")
    def spa_root():
        if INDEX_FILE.exists():
            return FileResponse(str(INDEX_FILE))
        return {"message": "Frontend not built"}

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str):
        # Let API routes 404 normally if they were missed above (they won't be),
        # but for any non-API frontend route return index.html for SPA routing.
        if full_path.startswith("api/") or full_path == "health":
            return {"detail": "Not Found"}
        target = STATIC_DIR / full_path
        if target.exists() and target.is_file():
            return FileResponse(str(target))
        if INDEX_FILE.exists():
            return FileResponse(str(INDEX_FILE))
        return {"detail": "Not Found"}
