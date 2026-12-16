"""通用 JSONL 数据湖落盘模块（Append-Only）。

按类型与 UTC 日期分区写入：{LAKE_DIR}/{type}/{YYYY-MM-DD}.jsonl。
统一信封结构（schema_version, type, ts, client_id, game_id, payload），
便于后续扩展语音/转写等新类型，也方便直接同步对象存储或转 Parquet 做模型训练。
写盘失败仅记录日志，绝不影响主流程。
"""
import json
import logging
import os
import shutil
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

log = logging.getLogger("botc.lake")
_lock = threading.Lock()
_last_warn: dict[str, float] = {}
SCHEMA_VERSION = 1
MAX_LINE_BYTES = 64 * 1024  # 单条 JSONL 上限 64KB，防恶意超长记录灌盘


def lake_dir() -> Path:
    raw = os.getenv("LAKE_DIR")
    return Path(raw) if raw else Path(__file__).parent / "data" / "lake"


def _max_daily_bytes() -> int:
    return int(os.getenv("LAKE_MAX_DAILY_MB") or 50) * 1024 * 1024


def _min_free_bytes() -> int:
    return int(os.getenv("LAKE_MIN_FREE_MB") or 2048) * 1024 * 1024


def _warn_once(key: str, msg: str, *args) -> None:
    now = time.time()
    if now - _last_warn.get(key, 0.0) >= 60.0:
        _last_warn[key] = now
        log.warning(msg, *args)


def append(record_type: str, payload: dict, *, client_id: str = "", game_id: str = "") -> bool:
    """追加一条记录到数据湖。record_type 仅允许小写字母、数字和下划线。"""
    if not record_type or not all(c.isalnum() or c == "_" for c in record_type):
        return False
    now = time.time()
    day = datetime.fromtimestamp(now, tz=timezone.utc).strftime("%Y-%m-%d")
    entry = {
        "schema_version": SCHEMA_VERSION,
        "type": record_type,
        "ts": round(now, 3),
        "client_id": (client_id or "")[:64],
        "game_id": (game_id or "")[:64],
        "payload": payload,
    }
    line = json.dumps(entry, ensure_ascii=False, default=str) + "\n"
    line_size = len(line.encode("utf-8"))
    if line_size > MAX_LINE_BYTES:
        _warn_once(f"line:{record_type}", "数据湖跳过超长记录 type=%s bytes=%d", record_type, line_size)
        return False
    target = lake_dir() / record_type / f"{day}.jsonl"
    try:
        with _lock:
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists() and target.stat().st_size + line_size > _max_daily_bytes():
                _warn_once(f"daily:{record_type}:{day}", "数据湖触发单日体积上限 type=%s day=%s", record_type, day)
                return False
            if shutil.disk_usage(target.parent).free < _min_free_bytes():
                _warn_once("disk_low", "磁盘可用空间低于安全阈值，暂停写入数据湖")
                return False
            with target.open("a", encoding="utf-8", newline="\n") as f:
                f.write(line)
        return True
    except OSError as e:
        log.error("数据湖写入失败 type=%s err=%s", record_type, e)
        return False
