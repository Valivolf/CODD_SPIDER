"""Поиск комплексов для отдельной страницы бухгалтерии."""
from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from app.core.deps import require_perm
from app.models.user import UserOut
from app.repositories import accounting_inventory_cards_repository, points_repository
from app.services.accounting_xlsx import export_accounting_xlsx

router = APIRouter(
    prefix="/api/accounting",
    tags=["accounting"],
    dependencies=[Depends(require_perm("accounting.view"))],
)


class AccountingExportIn(BaseModel):
    point_ids: list[str] = Field(min_length=1, max_length=5000)


class InventoryCardData(BaseModel):
    card_number: str = Field(default="", max_length=200)
    full_name: str = Field(default="", max_length=1000)
    purpose: str = Field(default="", max_length=2000)
    manufacturer: str = Field(default="", max_length=1000)
    object_type: str = Field(default="", max_length=200)
    amortization_group: str = Field(default="", max_length=200)
    okpo: str = Field(default="", max_length=200)
    account_number: str = Field(default="", max_length=200)
    analytic_group_number: str = Field(default="", max_length=200)
    opening_date: str = Field(default="", max_length=20)
    responsible_person: str = Field(default="", max_length=500)
    brand_model: str = Field(default="", max_length=1000)
    factory_number: str = Field(default="", max_length=300)
    registry_number: str = Field(default="", max_length=300)
    release_date: str = Field(default="", max_length=20)
    commissioning_date: str = Field(default="", max_length=20)
    right_kind: str = Field(default="", max_length=500)
    right_date: str = Field(default="", max_length=20)
    right_number: str = Field(default="", max_length=300)
    initial_cost: str = Field(default="", max_length=100)
    book_value: str = Field(default="", max_length=100)
    residual_value: str = Field(default="", max_length=100)
    useful_life_months: str = Field(default="", max_length=100)
    useful_life_until: str = Field(default="", max_length=20)
    monthly_rate: str = Field(default="", max_length=100)
    annual_rate: str = Field(default="", max_length=100)
    depreciation_method: str = Field(default="", max_length=500)
    depreciation_start: str = Field(default="", max_length=20)
    depreciation_end: str = Field(default="", max_length=20)
    accrued_depreciation: str = Field(default="", max_length=100)
    acceptance_document: str = Field(default="", max_length=1000)
    acceptance_date: str = Field(default="", max_length=20)
    acceptance_number: str = Field(default="", max_length=300)
    disposal_document: str = Field(default="", max_length=1000)
    disposal_date: str = Field(default="", max_length=20)
    disposal_number: str = Field(default="", max_length=300)
    disposal_reason: str = Field(default="", max_length=1000)
    warranty_number: str = Field(default="", max_length=300)
    warranty_date: str = Field(default="", max_length=20)
    warranty_until: str = Field(default="", max_length=20)
    short_characteristic: str = Field(default="", max_length=12000)
    filled_by_name: str = Field(default="", max_length=500)
    filled_by_position: str = Field(default="", max_length=500)

    @field_validator(
        "opening_date", "release_date", "commissioning_date", "right_date",
        "useful_life_until", "depreciation_start", "depreciation_end",
        "acceptance_date", "disposal_date", "warranty_date", "warranty_until",
    )
    @classmethod
    def valid_iso_date(cls, value: str) -> str:
        if value:
            try:
                dt.date.fromisoformat(value)
            except ValueError as exc:
                raise ValueError("дата должна быть в формате ГГГГ-ММ-ДД") from exc
        return value


class InventoryCardSaveIn(BaseModel):
    expected_revision: int = Field(ge=0)
    card: InventoryCardData


@router.post("/export")
async def accounting_export(payload: AccountingExportIn):
    ids = list(dict.fromkeys(payload.point_ids))
    if any(not pid or len(pid) > 4000 for pid in ids):
        raise HTTPException(400, "Некорректный номер АПК")
    items, _ = await points_repository.search_accounting_points(point_ids=ids, limit=len(ids))
    if len(items) != len(ids):
        raise HTTPException(409, "Часть выбранных АПК удалена или больше не содержит бухгалтерских сведений. Обновите список и выберите комплексы повторно.")
    content = await run_in_threadpool(export_accounting_xlsx, items)
    return Response(content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="accounting-apk.xlsx"',
                             "Cache-Control": "private, no-store", "X-Points-Exported": str(len(items))})


@router.get("/points")
async def accounting_points(
    response: Response,
    q: str = Query(default="", max_length=200),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    all: bool = Query(default=False),
):
    items, total = await points_repository.search_accounting_points(
        q.strip(), limit, offset, registered_only=not all)
    response.headers["X-Total-Count"] = str(total)
    return items


@router.get("/candidates")
async def accounting_candidates(response: Response, inventory: str = Query(min_length=1, max_length=200),
                                offset: int = Query(default=0, ge=0)):
    if not inventory.strip():
        raise HTTPException(400, "Введите инвентарный номер")
    items, total = await points_repository.search_accounting_points(
        limit=50, offset=offset, registered_only=False, inventory=inventory)
    response.headers["X-Total-Count"] = str(total)
    # Selection never returns credentials or silently picks the first match.
    return [{k: v for k, v in p.items() if k not in ("accounting_fields", "accounting_revision", "lat", "lon")} for p in items]


@router.get("/point")
async def accounting_point(point_id: str = Query(min_length=1)):
    items, _ = await points_repository.search_accounting_points(registered_only=False, point_id=point_id, limit=1)
    if not items:
        raise HTTPException(404, "Комплекс не найден")
    return items[0]


@router.get("/inventory-card")
async def inventory_card(point_id: str = Query(min_length=1, max_length=4000)):
    items, _ = await points_repository.search_accounting_points(
        registered_only=False, point_id=point_id, limit=1
    )
    if not items:
        raise HTTPException(404, "АПК не найден")
    stored = await accounting_inventory_cards_repository.get_card(point_id)
    point = items[0]
    result = stored or {"card": {}, "revision": 0, "updated_at": "", "updated_by": ""}
    result["point"] = {
        "id": point["id"],
        "inventory_number": point["inventory_number"],
        "accounting_inventory": point["accounting_inventory"],
        "accounting_name": point["accounting_name"],
    }
    # Older clients could create a row with an entirely empty payload. Such a
    # row is not a filled card and must still invite the user to complete it.
    result["filled"] = bool(
        stored and any(str(value).strip() for value in result.get("card", {}).values())
    )
    return result


@router.put("/inventory-card")
async def save_inventory_card(
    payload: InventoryCardSaveIn,
    point_id: str = Query(min_length=1, max_length=4000),
    user: UserOut = Depends(require_perm("accounting.edit")),
):
    values = payload.card.model_dump()
    for key, value in values.items():
        values[key] = value.strip() if key != "short_characteristic" else value.strip("\r\n")
    if not any(value.strip() for value in values.values()):
        raise HTTPException(400, "Нельзя сохранить полностью пустую инвентарную карточку")
    try:
        saved = await accounting_inventory_cards_repository.save_card(
            point_id,
            values,
            expected_revision=payload.expected_revision,
            updated_by=user.username,
        )
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except accounting_inventory_cards_repository.InventoryCardConflict as exc:
        raise HTTPException(409, str(exc)) from exc
    saved["filled"] = True
    return saved
