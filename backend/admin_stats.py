"""管理员运营统计与数据湖只读聚合模块（零数据库，轻量持久化每日访客/开局指标）。

- 实时访问/开局指标以北京时间（UTC+8）按日聚合，访客 IP 经每日加盐哈希去重，不落盘明文 IP。
- 统计页查询时综合读取 metrics/daily.json 与数据湖 feedback / rec / rec_outcome / game 分区。
"""
from __future__ import annotations

import hashlib
import io
import json
import logging
import secrets
import shutil
import tarfile
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import lake

log = logging.getLogger("botc.admin")
CN_TZ = timezone(timedelta(hours=8))
_lock = threading.Lock()
_salt_day = ""
_salt = ""
_metrics_cache: dict[str, dict] | None = None
_last_flush = 0.0
_MAX_DAYS = 60
_EXPORT_DIRS = ("feedback", "game", "rec", "rec_outcome", "metrics")
_MAX_EXPORT_BYTES = 50 * 1024 * 1024  # 网页一键导出上限 50MB，防止 512MB 容器内存峰值 OOM


def _today_cn() -> str:
    return datetime.now(CN_TZ).strftime("%Y-%m-%d")


def _fmt_cn(ts: float | int | None) -> str:
    if not ts:
        return "-"
    try:
        return datetime.fromtimestamp(float(ts), tz=CN_TZ).strftime("%Y-%m-%d %H:%M:%S")
    except (OSError, ValueError, TypeError):
        return "-"


def _metrics_path() -> Path:
    return lake.lake_dir() / "metrics" / "daily.json"


def _load_metrics_locked() -> dict[str, dict]:
    global _metrics_cache
    if _metrics_cache is not None:
        return _metrics_cache
    p = _metrics_path()
    if p.exists():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                _metrics_cache = data
                return _metrics_cache
        except (OSError, ValueError):
            pass
    _metrics_cache = {}
    return _metrics_cache


def _reset_cache_for_tests() -> None:
    global _metrics_cache, _last_flush
    with _lock:
        _metrics_cache = None
        _last_flush = 0.0


def _flush_locked(force: bool = False) -> None:
    global _last_flush
    now = time.time()
    if not force and now - _last_flush < 20.0:
        return
    data = _load_metrics_locked()
    # 仅保留最近 60 天汇总，控制文件极小
    keys = sorted(data.keys())
    if len(keys) > _MAX_DAYS:
        for old in keys[:-_MAX_DAYS]:
            data.pop(old, None)
    p = _metrics_path()
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        # 仅保存计数与 uv 数值（不落盘完整哈希集合以外的数据；为支持重启后继续去重，保留当日截断哈希列表上限 2000）
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        tmp.replace(p)
        _last_flush = now
    except OSError as e:
        log.warning("写入访问指标失败: %s", e)


def _ip_hash(ip: str, day: str) -> str:
    global _salt_day, _salt
    if _salt_day != day:
        _salt_day, _salt = day, secrets.token_hex(8)
    return hashlib.sha256(f"{_salt}:{ip}".encode("utf-8")).hexdigest()[:12]


def record_metric(kind: str, ip: str = "", *, force_flush: bool = False) -> None:
    """记录一次轻量交互指标：meta(访问) / setup(开局) / apply(推进) / rec(AI推荐) / feedback(反馈)。"""
    day = _today_cn()
    with _lock:
        data = _load_metrics_locked()
        row = data.setdefault(day, {
            "visits": 0,
            "setups": 0,
            "applies": 0,
            "recs": 0,
            "feedbacks": 0,
            "uv_hashes": [],
            "uv": 0,
        })
        if kind in ("visits", "setups", "applies", "recs", "feedbacks"):
            row[kind] = int(row.get(kind, 0)) + 1
        if ip and ip not in ("?", "127.0.0.1", "::1"):
            hashes = row.setdefault("uv_hashes", [])
            h = _ip_hash(ip, day)
            if h not in hashes and len(hashes) < 2000:
                hashes.append(h)
                row["uv"] = len(hashes)
        _flush_locked(force=force_flush)


def _read_jsonl_dir(record_type: str) -> tuple[list[dict], int, list[dict]]:
    d = lake.lake_dir() / record_type
    if not d.exists():
        return [], 0, []
    rows: list[dict] = []
    files_meta: list[dict] = []
    total_bytes = 0
    for p in sorted(d.glob("*.jsonl")):
        try:
            sz = p.stat().st_size
            total_bytes += sz
            cnt = 0
            with p.open("r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        obj = json.loads(line)
                        if isinstance(obj, dict):
                            rows.append(obj)
                            cnt += 1
                    except ValueError:
                        continue
            files_meta.append({
                "type": record_type,
                "name": p.name,
                "rows": cnt,
                "kb": round(sz / 1024, 2),
            })
        except OSError:
            continue
    return rows, total_bytes, files_meta


def export_lake_tar_gz() -> tuple[bytes, str]:
    """安全打包数据湖白名单目录为 .tar.gz（不跟随符号链接，总大小限 50MB 防 OOM）。"""
    with _lock:
        _flush_locked(force=True)
    root = lake.lake_dir()
    buf = io.BytesIO()
    total = 0
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for sub in _EXPORT_DIRS:
            d = root / sub
            if not d.is_dir() or d.is_symlink():
                continue
            for p in sorted(d.iterdir()):
                if not p.is_file() or p.is_symlink():
                    continue
                sz = p.stat().st_size
                total += sz
                if total > _MAX_EXPORT_BYTES:
                    raise ValueError("数据湖体积超过网页导出上限（50MB），请改用服务器命令行导出")
                tf.add(p, arcname=f"lake/{sub}/{p.name}")
    stamp = datetime.now(CN_TZ).strftime("%Y%m%d-%H%M%S")
    return buf.getvalue(), f"botc-lake-{stamp}.tar.gz"


def _day_of(ts: float | int | None) -> str:
    if not ts:
        return ""
    try:
        return datetime.fromtimestamp(float(ts), tz=CN_TZ).strftime("%Y-%m-%d")
    except (OSError, ValueError, TypeError):
        return ""


def build_overview(daily_llm_used: int, daily_llm_limit: int, llm_cfg: dict) -> dict:
    """聚合数据湖与轻量访问指标，生成管理员总览数据。"""
    with _lock:
        _flush_locked(force=True)
        metrics = json.loads(json.dumps(_load_metrics_locked()))

    games, b_game, f_game = _read_jsonl_dir("game")
    recs, b_rec, f_rec = _read_jsonl_dir("rec")
    outcomes, b_out, f_out = _read_jsonl_dir("rec_outcome")
    feedbacks, b_fb, f_fb = _read_jsonl_dir("feedback")
    lake_bytes = b_game + b_rec + b_out + b_fb
    lake_files = sorted([*f_fb, *f_rec, *f_out, *f_game], key=lambda x: (x["name"], x["type"]), reverse=True)

    try:
        disk_free_gb = round(shutil.disk_usage(lake.lake_dir()).free / (1024 ** 3), 2)
    except OSError:
        disk_free_gb = None

    today = _today_cn()
    today_m = metrics.get(today, {})

    # 14 天趋势（按北京时间）
    now_cn = datetime.now(CN_TZ)
    days_14 = [(now_cn - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(13, -1, -1)]
    trend_map = {
        d: {
            "day": d,
            "label": d[5:],
            "uv": int(metrics.get(d, {}).get("uv", 0)),
            "visits": int(metrics.get(d, {}).get("visits", 0)),
            "setups": int(metrics.get(d, {}).get("setups", 0)),
            "applies": int(metrics.get(d, {}).get("applies", 0)),
            "games": 0,
            "recs": 0,
            "feedbacks": 0,
        }
        for d in days_14
    }

    for r in games:
        d = _day_of(r.get("ts"))
        if d in trend_map:
            trend_map[d]["games"] += 1
    for r in recs:
        d = _day_of(r.get("ts"))
        if d in trend_map:
            trend_map[d]["recs"] += 1
    for r in feedbacks:
        d = _day_of(r.get("ts"))
        if d in trend_map:
            trend_map[d]["feedbacks"] += 1

    # 汇总统计
    completed_games = sum(1 for r in games if (r.get("payload") or {}).get("phase") == "over")
    avg_players = round(
        sum(int((r.get("payload") or {}).get("n") or 0) for r in games) / len(games), 1
    ) if games else 0.0

    fallback_recs = sum(
        1 for r in recs if ((r.get("payload") or {}).get("candidate") or {}).get("source") == "fallback"
    )
    adopted_outcomes = sum(1 for r in outcomes if (r.get("payload") or {}).get("adopted"))
    edited_outcomes = sum(1 for r in outcomes if (r.get("payload") or {}).get("edited"))

    fb_by_cat = {"suggestion": 0, "bug": 0, "ai": 0, "ui": 0}
    for r in feedbacks:
        c = (r.get("payload") or {}).get("category")
        if c in fb_by_cat:
            fb_by_cat[c] += 1

    total_setups = sum(int(m.get("setups", 0)) for m in metrics.values())
    total_visits = sum(int(m.get("visits", 0)) for m in metrics.values())
    total_uv_sum = sum(int(m.get("uv", 0)) for m in metrics.values())

    # 倒序列表：最近反馈（50 条）、最近推荐（30 条）、最近对局（30 局）
    recent_feedback = []
    for r in sorted(feedbacks, key=lambda x: x.get("ts") or 0, reverse=True)[:50]:
        pl = r.get("payload") or {}
        g = pl.get("game")
        recent_feedback.append({
            "time": _fmt_cn(r.get("ts")),
            "category": pl.get("category") or "suggestion",
            "content": pl.get("content") or "",
            "contact": pl.get("contact") or "",
            "page": pl.get("page") or "home",
            "room_id": pl.get("room_id") or "",
            "ua": pl.get("ua") or "",
            "game": {
                "edition": g.get("edition") or "tb",
                "n": g.get("n"),
                "phase": g.get("phase"),
                "day": g.get("day"),
                "events_count": len(g.get("events") or []),
                "events": g.get("events") or [],
            } if isinstance(g, dict) else None,
        })

    recent_recs = []
    for r in sorted(recs, key=lambda x: x.get("ts") or 0, reverse=True)[:30]:
        pl = r.get("payload") or {}
        cand = pl.get("candidate") or {}
        intent = pl.get("intent") or {}
        recent_recs.append({
            "time": _fmt_cn(r.get("ts")),
            "edition": pl.get("edition") or "tb",
            "rec_id": pl.get("rec_id") or "",
            "n": pl.get("n"),
            "day": pl.get("day"),
            "model": pl.get("model") or "",
            "source": cand.get("source") or "",
            "latency": pl.get("latency"),
            "intent_kind": intent.get("kind") or "balance",
            "intent_text": intent.get("text") or "",
            "fixed": cand.get("fixed") or [],
            "reason": cand.get("reason") or "",
            "error": pl.get("error") or "",
            "candidate": cand,
            "raw_output": pl.get("raw") or "",
            "raw_record": r,
        })

    recent_outcomes = []
    for r in sorted(outcomes, key=lambda x: x.get("ts") or 0, reverse=True)[:50]:
        pl = r.get("payload") or {}
        recent_outcomes.append({
            "time": _fmt_cn(r.get("ts")),
            "edition": pl.get("edition") or "tb",
            "rec_id": pl.get("rec_id") or "",
            "seat": pl.get("seat"),
            "role": pl.get("role") or "",
            "day": pl.get("day"),
            "adopted": bool(pl.get("adopted")),
            "edited": bool(pl.get("edited")),
            "final_info": pl.get("final_info"),
            "raw_record": r,
        })

    recent_games = []
    for r in sorted(games, key=lambda x: x.get("ts") or 0, reverse=True)[:30]:
        pl = r.get("payload") or {}
        meta = pl.get("meta") or {}
        recent_games.append({
            "time": _fmt_cn(r.get("ts")),
            "edition": pl.get("edition") or "tb",
            "n": pl.get("n"),
            "day": pl.get("day"),
            "phase": pl.get("phase"),
            "winner": pl.get("winner"),
            "win_reason": pl.get("win_reason") or "",
            "events_count": len(pl.get("events") or []),
            "reason": meta.get("reason") or "",
            "room_id": meta.get("room_id") or "",
            "raw_record": r,
        })

    return {
        "server": {
            "time": _fmt_cn(time.time()),
            "model": llm_cfg["model"],
            "thinking": llm_cfg["thinking"],
            "llm_configured": bool(llm_cfg["api_key"]),
            "daily_llm_used": daily_llm_used,
            "daily_llm_limit": daily_llm_limit,
            "lake_kb": round(lake_bytes / 1024, 1),
            "disk_free_gb": disk_free_gb,
        },
        "summary": {
            "today_uv": int(today_m.get("uv", 0)),
            "today_visits": int(today_m.get("visits", 0)),
            "today_setups": int(today_m.get("setups", 0)),
            "today_applies": int(today_m.get("applies", 0)),
            "total_uv_days": total_uv_sum,
            "total_visits": total_visits,
            "total_setups": total_setups,
            "total_games": len(games),
            "completed_games": completed_games,
            "avg_players": avg_players,
            "total_recs": len(recs),
            "fallback_recs": fallback_recs,
            "total_outcomes": len(outcomes),
            "adopted_outcomes": adopted_outcomes,
            "edited_outcomes": edited_outcomes,
            "total_feedback": len(feedbacks),
            "feedback_by_cat": fb_by_cat,
        },
        "trend_14d": [trend_map[d] for d in days_14],
        "lake_files": lake_files,
        "recent_feedback": recent_feedback,
        "recent_recs": recent_recs,
        "recent_outcomes": recent_outcomes,
        "recent_games": recent_games,
    }
