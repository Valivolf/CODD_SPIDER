"""Serve only the React shell and its versioned assets under /app."""
from __future__ import annotations

import re
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.config import ROOT_DIR

DIST_DIR = ROOT_DIR / "frontend" / "dist"
_ASSET = re.compile(r"[A-Za-z0-9_-]+\.(?:css|js)")
_PAGES = ("", "login", "change-password", "dashboard", "apk")


def build_router(dist: Path = DIST_DIR) -> APIRouter:
    router = APIRouter(include_in_schema=False)

    @router.api_route("/app/assets/{name}", methods=["GET", "HEAD"])
    async def asset(name: str):
        path = dist / "assets" / name
        if not _ASSET.fullmatch(name) or not path.is_file():
            raise HTTPException(404, "Ресурс не найден")
        return FileResponse(path, headers={"Cache-Control": "public, max-age=31536000, immutable"})

    @router.api_route("/app", methods=["GET", "HEAD"])
    @router.api_route("/app/{path:path}", methods=["GET", "HEAD"])
    async def shell(path: str = ""):
        page = path.rstrip("/")
        if "." in page or page == "assets" or page.startswith("assets/"):
            raise HTTPException(404, "Ресурс не найден")
        index = dist / "index.html"
        if not index.is_file():
            raise HTTPException(503, "Новый интерфейс не собран. Текущая версия доступна по адресу /.")
        return FileResponse(
            index,
            status_code=200 if page in _PAGES else 404,
            headers={"Cache-Control": "no-store"},
        )

    return router


router = build_router()
