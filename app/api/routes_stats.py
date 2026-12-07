"""Single combined endpoint for the /stats dashboard — one request per
period change is simpler for the frontend than several small ones."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse

from app.core import accounting, permissions, stats_cache
from app.core.dates import format_date
from app.core.deps import require_perm
from app.models.user import UserOut
from app.repositories import dashboard_repository, stats_repository
from app.services import excel_service

_require_stats = require_perm("stats.view")
router = APIRouter(prefix="/api/stats", tags=["stats"], dependencies=[Depends(_require_stats)])


@router.get("/dashboard")
async def dashboard(user: UserOut = Depends(_require_stats)):
    """Keep record-level and operational blocks within their existing permissions."""
    allowed = user.permissions
    today = date.today()
    include_attention = permissions.has(allowed, "points.view") and not accounting.is_accountant(user)
    registry = await stats_cache.get_or_compute(
        ("dashboard-registry", today, include_attention),
        lambda: dashboard_repository.registry(today, include_attention=include_attention),
    )
    can_read_requests, _, _ = permissions.allowed("GET", "/api/notifications/pending-requests", allowed)
    can_read_sims = permissions.has(allowed, "equipment.view") and not (
        permissions.has(allowed, "accounting.view") and not permissions.has(allowed, "warehouse.edit")
    )
    return {
        **registry,
        "requests": await dashboard_repository.requests() if can_read_requests else None,
        "sims": await dashboard_repository.sims() if can_read_sims else None,
    }


@router.get("/summary")
async def summary(date_from: str, date_to: str):
    try:
        date.fromisoformat(date_from)
        date.fromisoformat(date_to)
    except ValueError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Неверный формат даты")
    if date_from > date_to:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Начальная дата позже конечной")

    return await stats_cache.get_or_compute((date_from, date_to), lambda: _compute_summary(date_from, date_to))


async def _compute_summary(date_from: str, date_to: str) -> dict:
    down = await stats_repository.currently_down_since()       # один раз на сводку: нужен и плитке «Отвалилось», и графику
    return {
        "visit_types": await stats_repository.visit_type_breakdown(date_from, date_to),
        "result_statuses": await stats_repository.result_status_breakdown(date_from, date_to),
        "outcomes": await stats_repository.outcome_breakdown(date_from, date_to),
        "current_status": await stats_repository.current_status_distribution(),
        "transitions": await stats_repository.transitions_summary(date_from, date_to, down),
        "daily_failures": await stats_repository.daily_failures(date_from, date_to, down),
        "category_matrix": await stats_repository.category_status_matrix(),
    }


@router.get("/status-export")
async def status_export(user: UserOut = Depends(_require_stats)):
    """«Выгрузка статусов АПК» — текущий срез (не зависит от периода на
    странице): лист «Сводка» как таблица «По категориям» на /stats, лист
    «Детально» — каждый комплекс со статусом, сколькими днями простоя, IP и
    адресом (см. excel_service.build_status_export)."""
    points = await stats_repository.points_status_detail()
    if not permissions.network_ok(user.permissions):
        for point in points:
            point["ip_address"] = ""
    out = excel_service.build_status_export(
        await stats_repository.category_status_matrix(),
        points,
    )
    return StreamingResponse(
        out,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="status-apk-{format_date(date.today())}.xlsx"'},
    )
