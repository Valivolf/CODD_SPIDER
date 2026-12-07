"""Резервные копии SQLite: ежедневная (calendar-ГГГГ-ММ-ДД.db, хранится backup_retention штук) и промежуточные снимки раз в 6 часов (recent-N.db, четыре по кругу) — если с базой
что-то случится днём, теряется не больше шести часов работы, а не сутки. Копия пишется во временный файл и только проверенная (quick_check) становится настоящей: оборванная
записью при нехватке места или остановке сервера копия не маскируется под хорошую. Результат проверки виден в «Состоянии системы»."""
from __future__ import annotations

import argparse
import asyncio
import logging
import os
import shutil
import sqlite3
import tempfile
import time
from contextlib import closing
from datetime import date
from pathlib import Path

from app.config import get_settings
from app.core import field_crypto, runtime_state

logger = logging.getLogger(__name__)

SECONDS_PER_DAY = 24 * 60 * 60
RECENT_EVERY = 6 * 3600
RECENT_SLOTS = 4


def _verify(path: Path, *, thorough: bool = False) -> tuple[bool, str]:
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=30)) as con:
        field_crypto.register_sqlite(con)
        con.create_function("pylower", 1, lambda v: v.lower() if isinstance(v, str) else v)
        check = "pragma integrity_check(3)" if thorough else "pragma quick_check(3)"
        rows = [r[0] for r in con.execute(check).fetchall()]
        con.execute("select count(*) from points").fetchone()
        if thorough and con.execute("pragma foreign_key_check").fetchone():
            return False, "Нарушена ссылочная целостность"
    return rows == ["ok"], "; ".join(str(r) for r in rows)[:200]


def write_snapshot(source: Path, target: Path, *, thorough: bool = False) -> None:
    """Create and verify a standalone snapshot before replacing the target."""
    if source.resolve() == target.resolve():
        raise ValueError("Исходная база и путь копии должны различаться")
    need = source.stat().st_size * 2
    free = shutil.disk_usage(target.parent).free
    if free < need:
        raise OSError(f"на диске мало места для копии: свободно {free // 1_000_000} МБ, нужно около {need // 1_000_000} МБ")

    fd, filename = tempfile.mkstemp(prefix=target.name + ".", suffix=".part", dir=target.parent)
    os.close(fd)
    tmp = Path(filename)
    try:
        with (
            closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True, timeout=30)) as src,
            closing(sqlite3.connect(tmp)) as dest,
        ):
            src.backup(dest)
            dest.execute("pragma journal_mode=delete").fetchone()
        ok, detail = _verify(tmp, thorough=thorough)
        if not ok:
            raise sqlite3.DatabaseError(f"копия не прошла проверку: {detail}")
        tmp.replace(target)
    finally:
        for suffix in ("", "-wal", "-shm", "-journal"):
            tmp.with_name(tmp.name + suffix).unlink(missing_ok=True)


def _write_backup(target: Path) -> None:
    try:
        write_snapshot(get_settings().db_path, target)
    except Exception:
        runtime_state.set_fact("backup_verified", {"ok": False, "detail": "Ошибка создания копии", "at": time.time(), "file": target.name})
        raise
    runtime_state.set_fact("backup_verified", {"ok": True, "detail": "ok", "at": time.time(), "file": target.name})


def _run_backup_sync() -> None:
    settings = get_settings()
    target = settings.backup_dir / f"calendar-{date.today().isoformat()}.db"
    if not target.exists():
        _write_backup(target)
        all_backups = sorted(settings.backup_dir.glob("calendar-*.db"))
        for old in all_backups[: max(0, len(all_backups) - settings.backup_retention)]:
            old.unlink(missing_ok=True)


def _run_recent_sync() -> None:
    """Промежуточный снимок: новый берётся, когда самому свежему больше шести часов (минус запас на цикл), и ложится в пустой или самый старый из четырёх слотов — так снимки
    покрывают сутки, а не набиваются подряд сразу после запуска."""
    settings = get_settings()
    slots = [settings.backup_dir / f"recent-{i}.db" for i in range(RECENT_SLOTS)]
    mtimes = [p.stat().st_mtime if p.exists() else 0 for p in slots]
    if time.time() - max(mtimes) < RECENT_EVERY - 600:
        return
    _write_backup(slots[mtimes.index(min(mtimes))])


async def run_backup() -> None:
    await asyncio.to_thread(_run_backup_sync)


async def daily_backup_loop() -> None:
    """При запуске — ежедневная копия (если сегодняшней ещё нет), дальше каждые полчаса: наступили новые сутки — ежедневная, прошло шесть часов — промежуточный снимок."""
    while True:
        try:
            await run_backup()
            await asyncio.to_thread(_run_recent_sync)
        except Exception:  # noqa: BLE001 — never let the loop die
            logger.exception("Плановое резервное копирование завершилось ошибкой")
        await asyncio.sleep(1800)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Согласованный снимок SQLite перед обновлением")
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    write_snapshot(args.source, args.target, thorough=True)
