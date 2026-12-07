"""Compact projection for the React registry. Credentials remain in the point API."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Response

from app.core import accounting, permissions
from app.core.deps import require_perm
from app.db.database import get_connection
from app.models.user import UserOut
from app.repositories.dashboard_repository import _connection, _verification
from app.services import apk_group_auto

router = APIRouter(prefix="/api/apk-registry", tags=["points"])

_FIELD_NAMES = {
    "муниципальное образование": "municipality", "автодорога": "road", "дорога": "road",
    "километраж": "kilometer", "заводской номер": "factory_number",
    "инвентарный номер": "accounting_inventory",
}


@router.get("")
async def registry(response: Response, user: UserOut = Depends(require_perm("points.view"))):
    if accounting.is_accountant(user):
        raise HTTPException(403, "Используйте бухгалтерский реестр")
    response.headers["Cache-Control"] = "private, no-store"
    await apk_group_auto.sync_if_stale()
    include_sims = permissions.has_any(user.permissions, ("equipment.view", "warehouse.view"))
    today = date.today()
    async with get_connection() as conn:
        cursor = await conn.execute("""
            select p.id, p.address, p.description, p.lat, p.lon, c.id category_id, coalesce(c.name, '') category_name,
                   p.status, p.power_source, p.fault_reason, p.inventory_number, p.sim_number,
                   p.verification_valid_until, p.health_checked_at, p.port_down_since,
                   trim(coalesce(p.port,'')) <> '' has_port,
                   exists(select 1 from accounting_inventory_cards i
                          where i.point_id = p.id and exists(
                              select 1 from json_each(i.payload) j where trim(coalesce(j.value,'')) <> ''
                          )) has_inventory_card
            from points p left join point_categories c on c.id = p.category_id order by p.id
        """)
        columns = [field[0] for field in cursor.description]
        rows = {row[0]: dict(zip(columns, row)) for row in await cursor.fetchall()}
        for item in rows.values():
            item["connection"] = _connection(item["status"], item["health_checked_at"], item.pop("has_port"))
            item["verification"] = _verification(item["verification_valid_until"] or "", today)[0]
            item["groups"] = []

        cursor = await conn.execute("""
            select v.point_id, pylower(trim(f.name)), v.value
            from point_category_field_values v join point_category_fields f on f.id = v.field_id
            join points p on p.id = v.point_id and (f.category_id is null or f.category_id = p.category_id)
            where trim(v.value) <> '' order by f.category_id is null, f.id
        """)
        for point_id, name, value in await cursor.fetchall():
            if name in _FIELD_NAMES:
                rows[point_id].setdefault(_FIELD_NAMES[name], value)

        cursor = await conn.execute("""
            select g.point_id, a.name from apk_group_points g join apk_groups a on a.id = g.group_id
            order by a.name
        """)
        for point_id, name in await cursor.fetchall():
            if point_id in rows:
                rows[point_id]["groups"].append(name)

        if include_sims:
            cursor = await conn.execute("""
                select p.id, s.name
                from points p join equipment e on e.serial_number = p.sim_number
                join equipment_models m on m.id = e.model_id
                join equipment_categories c on c.id = m.category_id and c.kind = 'sim'
                join equipment_statuses s on s.id = e.status_id
            """)
            for point_id, name in await cursor.fetchall():
                rows[point_id]["sim_status"] = name
    return list(rows.values())
