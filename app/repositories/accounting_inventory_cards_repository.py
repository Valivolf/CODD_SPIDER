"""Persistence for the accounting inventory card, form 0504031."""
from __future__ import annotations

import datetime as dt
import json
from typing import Any

from app.db.database import get_connection


class InventoryCardConflict(ValueError):
    """The card was changed after the client loaded it."""


async def get_card(point_id: str) -> dict[str, Any] | None:
    async with get_connection() as conn:
        cur = await conn.execute(
            "select payload, revision, updated_at, updated_by "
            "from accounting_inventory_cards where point_id = ?",
            (point_id,),
        )
        row = await cur.fetchone()
    if not row:
        return None
    try:
        payload = json.loads(row[0])
    except (TypeError, json.JSONDecodeError):
        payload = {}
    return {
        "card": payload if isinstance(payload, dict) else {},
        "revision": row[1],
        "updated_at": row[2],
        "updated_by": row[3],
    }


async def save_card(
    point_id: str,
    payload: dict[str, str],
    *,
    expected_revision: int,
    updated_by: str,
) -> dict[str, Any]:
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    async with get_connection() as conn:
        await conn.execute("begin immediate")
        cur = await conn.execute("select 1 from points where id = ?", (point_id,))
        if not await cur.fetchone():
            raise LookupError("АПК не найден")
        cur = await conn.execute(
            "select revision from accounting_inventory_cards where point_id = ?", (point_id,)
        )
        row = await cur.fetchone()
        current_revision = int(row[0]) if row else 0
        if expected_revision != current_revision:
            raise InventoryCardConflict(
                "Карточка уже изменена другим пользователем. Откройте её заново, чтобы не потерять изменения."
            )
        next_revision = current_revision + 1
        await conn.execute(
            """insert into accounting_inventory_cards
                   (point_id, payload, revision, updated_at, updated_by)
               values (?, ?, ?, ?, ?)
               on conflict(point_id) do update set
                   payload = excluded.payload,
                   revision = excluded.revision,
                   updated_at = excluded.updated_at,
                   updated_by = excluded.updated_by""",
            (point_id, encoded, next_revision, now, updated_by),
        )
        await conn.commit()
    return {
        "card": payload,
        "revision": next_revision,
        "updated_at": now,
        "updated_by": updated_by,
    }
