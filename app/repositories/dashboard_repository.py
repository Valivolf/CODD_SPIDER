"""Current registry counts and bounded attention lists for the home page."""
from __future__ import annotations

from collections import Counter
from datetime import date

from app.core.equipment import CATEGORY_KIND_SIM
from app.db.database import get_connection

_SIM_PROBLEMS = frozenset({"изъята оператором", "трафик израсходован"})
_CONNECTION_PROBLEMS = frozenset({"offline", "port_unavailable", "no_power"})


def _connection(status: str, checked_at: str | None, has_port: bool) -> str:
    if status == "Работает":
        return "online"
    if status == "Есть только пинг":
        return "port_unavailable" if has_port else "ping_only"
    if status == "Нет питания":
        return "no_power"
    if status == "Не работает" and checked_at:
        return "offline"
    return "unknown"


def _verification(value: str, today: date) -> tuple[str, int | None]:
    try:
        expires = date.fromisoformat(value)
    except ValueError:
        return "missing", None
    days = (expires - today).days
    if days < 0:
        return "overdue", days
    if days <= 30:
        return "soon", days
    return ("next" if days <= 90 else "valid"), days


async def registry(today: date, *, include_attention: bool) -> dict:
    async with get_connection() as conn:
        cursor = await conn.execute("""
            select p.id, coalesce(p.status, ''), p.health_checked_at, p.port_down_since,
                   trim(coalesce(p.port, '')) <> '', coalesce(c.name, 'Без категории'),
                   coalesce(p.verification_valid_until, '')
            from points p left join point_categories c on c.id = p.category_id
        """)
        points = await cursor.fetchall()

    links: Counter[str] = Counter()
    types: Counter[str] = Counter()
    verifications: Counter[str] = Counter()
    down = []
    overdue = []
    not_working = 0
    for point_id, status, checked, since, has_port, category, expires in points:
        link = _connection(status, checked, has_port)
        verification, days = _verification(expires, today)
        links[link] += 1
        if status == "Не работает" or link in _CONNECTION_PROBLEMS:
            not_working += 1
        types[category] += 1
        verifications[verification] += 1
        if include_attention and link in _CONNECTION_PROBLEMS:
            down.append({"point_id": point_id, "status": link, "since": since})
        if include_attention and days is not None and days < 0:
            overdue.append({"point_id": point_id, "expires": expires, "days_overdue": -days})

    down.sort(key=lambda row: (row["since"] or "9999", row["point_id"]))
    overdue.sort(key=lambda row: (-row["days_overdue"], row["point_id"]))
    return {
        "total": len(points),
        "not_working": not_working,
        "connection": dict(links),
        "types": [{"label": name, "count": count} for name, count in sorted(types.items(), key=lambda row: (-row[1], row[0]))],
        "verification": dict(verifications),
        "down": down[:6],
        "overdue": overdue[:4],
    }


async def requests() -> dict:
    async with get_connection() as conn:
        cursor = await conn.execute("""
            select status, count(*) from (
                select status from verification_requests
                union all select status from access_issue_requests
                union all select status from demontage_requests
            ) group by status
        """)
        counts = dict(await cursor.fetchall())
    return {
        "pending": counts.get("pending", 0),
        "declined": counts.get("declined", 0),
        "processed": sum(count for status, count in counts.items() if status not in {"pending", "declined"}),
    }


async def sims() -> dict:
    async with get_connection() as conn:
        cursor = await conn.execute("""
            select coalesce(s.name, 'нет данных'), count(*)
            from equipment e
            join equipment_models m on m.id = e.model_id
            join equipment_categories c on c.id = m.category_id
            left join equipment_statuses s on s.id = e.status_id
            where c.kind = ?
            group by coalesce(s.name, 'нет данных')
            order by count(*) desc, s.name
        """, (CATEGORY_KIND_SIM,))
        statuses = await cursor.fetchall()
        cursor = await conn.execute("select pylower(trim(name)) from equipment_statuses")
        configured = {name for (name,) in await cursor.fetchall()}
        cursor = await conn.execute("""
            select e.id, e.point_id, e.serial_number, s.name
            from equipment e
            join equipment_models m on m.id = e.model_id
            join equipment_categories c on c.id = m.category_id
            join equipment_statuses s on s.id = e.status_id
            where c.kind = ? and pylower(trim(s.name)) in (?, ?)
            order by e.id
            limit 4
        """, (CATEGORY_KIND_SIM, *sorted(_SIM_PROBLEMS)))
        attention = await cursor.fetchall()

    problem_count = sum(count for name, count in statuses if name.strip().lower() in _SIM_PROBLEMS)
    return {
        "statuses": [{"label": name, "count": count} for name, count in statuses],
        "problem_count": problem_count if _SIM_PROBLEMS <= configured else None,
        "attention": [
            {"id": item_id, "point_id": point_id, "serial_number": serial, "status": status}
            for item_id, point_id, serial, status in attention
        ],
    }
