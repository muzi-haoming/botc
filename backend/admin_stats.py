"""管理员运营统计、实时在线活跃与每局实时快照聚合模块（零数据库，轻量持久化）。

- 实时访问/开局指标以北京时间（UTC+8）按日聚合，访客 IP 经每日加盐哈希去重，不落盘明文 IP。
- 实时在线分两档统计：
  1) 正在带局（近 15 分钟有真实 /api/apply、/api/recommend、/api/savant_recommend 交互）
  2) 仅浏览围观（近 5 分钟访问过 /api/meta 但无对局交互）
- 每局实时快照（lake/sessions/YYYY-MM-DD.json）：按 game_id 原地 Upsert，同一局只占 1 份快照，
  彻底解决“试用/中途直接关网页导致对局记录丢失”的问题，并严格控制单日上限与保留天数。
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
_sessions_day = ""
_sessions_cache: dict[str, dict] | None = None
_last_sessions_flush = 0.0

# 实时在线内存滑动窗口（重启即清零，内存占用极小）
_live_browsers: dict[str, float] = {}
_live_players: dict[str, dict] = {}

_MAX_DAYS = 60
_MAX_SESSION_DAYS = 30
_MAX_SESSIONS_PER_DAY = 300
_PLAY_ACTIVE_SEC = 15 * 60   # 15 分钟内有真实对局操作视为“正在带局”
_BROWSE_ACTIVE_SEC = 5 * 60  # 5 分钟内访问页面视为“仅浏览围观”
_EXPORT_DIRS = ("feedback", "game", "sessions", "rec", "rec_outcome", "metrics")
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


def _sessions_dir() -> Path:
    return lake.lake_dir() / "sessions"


def _session_file(day: str) -> Path:
    return _sessions_dir() / f"{day}.json"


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


def _load_sessions_day_locked(day: str) -> dict[str, dict]:
    global _sessions_day, _sessions_cache
    if _sessions_cache is not None and _sessions_day == day:
        return _sessions_cache
    if _sessions_cache is not None and _sessions_day:
        _flush_sessions_locked(force=True)
    p = _session_file(day)
    loaded: dict[str, dict] = {}
    if p.exists():
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                loaded = raw
        except (OSError, ValueError):
            pass
    _sessions_day = day
    _sessions_cache = loaded
    return _sessions_cache


def _reset_cache_for_tests() -> None:
    global _metrics_cache, _last_flush, _sessions_day, _sessions_cache, _last_sessions_flush
    with _lock:
        _metrics_cache = None
        _last_flush = 0.0
        _sessions_day = ""
        _sessions_cache = None
        _last_sessions_flush = 0.0
        _live_browsers.clear()
        _live_players.clear()


def _flush_locked(force: bool = False) -> None:
    global _last_flush
    now = time.time()
    if not force and now - _last_flush < 20.0:
        return
    data = _load_metrics_locked()
    keys = sorted(data.keys())
    if len(keys) > _MAX_DAYS:
        for old in keys[:-_MAX_DAYS]:
            data.pop(old, None)
    p = _metrics_path()
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        tmp.replace(p)
        _last_flush = now
    except OSError as e:
        log.warning("写入访问指标失败: %s", e)


def _flush_sessions_locked(force: bool = False) -> None:
    global _last_sessions_flush
    if _sessions_cache is None or not _sessions_day:
        return
    now = time.time()
    if not force and now - _last_sessions_flush < 15.0:
        return
    # 控制单日上限，避免恶意刷开局撑爆磁盘（优先保留完结局和最近活跃局）
    if len(_sessions_cache) > _MAX_SESSIONS_PER_DAY:
        ranked = sorted(
            _sessions_cache.items(),
            key=lambda kv: (kv[1].get("phase") == "over", kv[1].get("updated_ts") or 0),
            reverse=True,
        )[:_MAX_SESSIONS_PER_DAY]
        _sessions_cache.clear()
        _sessions_cache.update(ranked)
    d = _sessions_dir()
    p = _session_file(_sessions_day)
    try:
        d.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(_sessions_cache, ensure_ascii=False), encoding="utf-8")
        tmp.replace(p)
        _last_sessions_flush = now
        # 自动清理超过 30 天的旧快照文件
        files = sorted(d.glob("*.json"))
        if len(files) > _MAX_SESSION_DAYS:
            for old in files[:-_MAX_SESSION_DAYS]:
                try:
                    old.unlink()
                except OSError:
                    pass
    except OSError as e:
        log.warning("写入实时对局快照失败: %s", e)


def _ip_hash(ip: str, day: str) -> str:
    global _salt_day, _salt
    if _salt_day != day:
        _salt_day, _salt = day, secrets.token_hex(8)
    return hashlib.sha256(f"{_salt}:{ip}".encode("utf-8")).hexdigest()[:12]


def _actor_key(ip: str, client_id: str, day: str) -> str:
    cid = (client_id or "").strip()[:24]
    if cid:
        return f"c:{cid}"
    if ip and ip not in ("?",):
        return f"i:{_ip_hash(ip, day)}"
    return ""


def _gc_live_locked(now: float) -> None:
    if len(_live_browsers) > 1000 or any(now - ts > 3600 for ts in _live_browsers.values()):
        for k in [k for k, ts in _live_browsers.items() if now - ts > _BROWSE_ACTIVE_SEC * 2]:
            _live_browsers.pop(k, None)
    if len(_live_players) > 1000 or any(now - v["ts"] > 3600 for v in _live_players.values()):
        for k in [k for k, v in _live_players.items() if now - v["ts"] > _PLAY_ACTIVE_SEC * 2]:
            _live_players.pop(k, None)


def record_presence(
    kind: str,
    ip: str = "",
    *,
    client_id: str = "",
    game_id: str = "",
    edition: str = "tb",
    phase: str = "",
    day: int = 0,
    n: int = 0,
    events_count: int = 0,
    room_id: str = "",
) -> None:
    """记录实时在线状态：browse（仅浏览首页）/ play（真实带局操作）。"""
    today = _today_cn()
    key = _actor_key(ip, client_id, today)
    if not key:
        return
    now = time.time()
    with _lock:
        _gc_live_locked(now)
        if kind == "browse":
            _live_browsers[key] = now
        elif kind == "play":
            _live_players[key] = {
                "ts": now,
                "game_id": (game_id or "")[:32],
                "edition": edition or "tb",
                "phase": phase or "",
                "day": int(day or 0),
                "n": int(n or 0),
                "events_count": int(events_count or 0),
                "room_id": (room_id or "")[:12],
            }


def record_game_session(
    st,
    anon_events: list[dict],
    *,
    game_id: str = "",
    client_id: str = "",
    room_id: str = "",
    ip: str = "",
    reason: str = "",
) -> None:
    """按 game_id 原地 Upsert 对局最新快照，确保试用/中途直接关网页的对局 100% 留档且绝不刷屏。"""
    if getattr(st, "phase", "setup") == "setup" or not anon_events:
        return
    today = _today_cn()
    now = time.time()
    gid = (game_id or "").strip()[:32]
    if not gid:
        gid = f"auto_{today}_{_ip_hash(ip or 'local', today)}_{st.ed}_{st.n}"
    last_ev = anon_events[-1] if anon_events else {}
    last_t = str(last_ev.get("t") or "")
    last_role = str(last_ev.get("role") or "")
    force = (last_t == "setup") or (st.phase == "over") or (reason in ("over", "reset"))

    with _lock:
        bag = _load_sessions_day_locked(today)
        prev = bag.get(gid) or {}
        started_ts = prev.get("started_ts") or now
        # 避免后到的普通请求把已经标记的 over/reset 覆盖掉
        final_reason = reason or prev.get("reason") or ("over" if st.phase == "over" else "")
        bag[gid] = {
            "game_id": gid,
            "client_id": (client_id or prev.get("client_id") or "")[:24],
            "room_id": (room_id or prev.get("room_id") or "")[:12],
            "started_ts": started_ts,
            "updated_ts": now,
            "edition": st.ed,
            "n": st.n,
            "day": st.day,
            "phase": st.phase,
            "winner": st.winner,
            "win_reason": st.win_reason or "",
            "reason": final_reason,
            "events_count": len(anon_events),
            "last_event": f"{last_t}:{last_role}" if last_role else last_t,
            "events": anon_events[:300],
        }
        _flush_sessions_locked(force=force)


def record_metric(kind: str, ip: str = "", *, force_flush: bool = False) -> None:
    """记录一次轻量交互指标：visits(访问) / setups(开局) / applies(推进) / recs(AI推荐) / feedbacks(反馈)。"""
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


def _read_sessions_dir() -> tuple[list[dict], int, list[dict]]:
    d = _sessions_dir()
    if not d.exists():
        return [], 0, []
    rows: list[dict] = []
    files_meta: list[dict] = []
    total_bytes = 0
    for p in sorted(d.glob("*.json")):
        try:
            sz = p.stat().st_size
            total_bytes += sz
            raw = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                cnt = 0
                for gid, item in raw.items():
                    if isinstance(item, dict):
                        rows.append({**item, "game_id": item.get("game_id") or gid})
                        cnt += 1
                files_meta.append({
                    "type": "sessions",
                    "name": p.name,
                    "rows": cnt,
                    "kb": round(sz / 1024, 2),
                })
        except (OSError, ValueError):
            continue
    return rows, total_bytes, files_meta


def export_lake_tar_gz() -> tuple[bytes, str]:
    """安全打包数据湖白名单目录为 .tar.gz（不跟随符号链接，总大小限 50MB 防 OOM）。"""
    with _lock:
        _flush_locked(force=True)
        _flush_sessions_locked(force=True)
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


def _build_live_locked(now: float) -> dict:
    _gc_live_locked(now)
    active_players = {k: v for k, v in _live_players.items() if now - v["ts"] <= _PLAY_ACTIVE_SEC}
    browsing_only = [
        k for k, ts in _live_browsers.items()
        if now - ts <= _BROWSE_ACTIVE_SEC and k not in active_players
    ]
    # 活跃对局去重（按 game_id 或 actor_key）
    games_map: dict[str, dict] = {}
    for k, v in active_players.items():
        gk = v.get("game_id") or k
        cur = games_map.get(gk)
        if not cur or v["ts"] > cur["ts"]:
            games_map[gk] = v
    active_list = []
    for v in sorted(games_map.values(), key=lambda x: x["ts"], reverse=True)[:12]:
        active_list.append({
            "edition": v.get("edition") or "tb",
            "n": v.get("n") or 0,
            "day": v.get("day") or 0,
            "phase": v.get("phase") or "",
            "events_count": v.get("events_count") or 0,
            "room_id": v.get("room_id") or "",
            "idle_sec": max(0, int(now - v["ts"])),
        })
    return {
        "active_users": len(active_players),
        "active_games": len(games_map),
        "browsing_users": len(browsing_only),
        "window_play_min": _PLAY_ACTIVE_SEC // 60,
        "window_browse_min": _BROWSE_ACTIVE_SEC // 60,
        "active_list": active_list,
    }


def build_overview(daily_llm_used: int, daily_llm_limit: int, llm_cfg: dict) -> dict:
    """聚合数据湖、实时在线、全量对局快照（含试用/中途/完结）与轻量访问指标。"""
    now = time.time()
    with _lock:
        _flush_locked(force=True)
        _flush_sessions_locked(force=True)
        metrics = json.loads(json.dumps(_load_metrics_locked()))
        live = _build_live_locked(now)

    games, b_game, f_game = _read_jsonl_dir("game")
    sessions, b_sess, f_sess = _read_sessions_dir()
    recs, b_rec, f_rec = _read_jsonl_dir("rec")
    outcomes, b_out, f_out = _read_jsonl_dir("rec_outcome")
    feedbacks, b_fb, f_fb = _read_jsonl_dir("feedback")
    lake_bytes = b_game + b_sess + b_rec + b_out + b_fb
    lake_files = sorted([*f_fb, *f_rec, *f_out, *f_game, *f_sess], key=lambda x: (x["name"], x["type"]), reverse=True)

    try:
        disk_free_gb = round(shutil.disk_usage(lake.lake_dir()).free / (1024 ** 3), 2)
    except OSError:
        disk_free_gb = None

    today = _today_cn()
    today_m = metrics.get(today, {})

    # 合并 sessions（实时/试用/中途/完结）与历史 game/*.jsonl（按 game_id 去重，保留更完整版本）
    merged: dict[str, dict] = {}
    for idx, r in enumerate(games):
        pl = r.get("payload") or {}
        meta = pl.get("meta") or {}
        gid = r.get("game_id") or f"legacy_{idx}_{int(r.get('ts') or 0)}"
        ts = float(r.get("ts") or 0)
        merged[gid] = {
            "game_id": gid,
            "started_ts": ts,
            "updated_ts": ts,
            "edition": pl.get("edition") or "tb",
            "n": pl.get("n") or 0,
            "day": pl.get("day") or 0,
            "phase": pl.get("phase") or "",
            "winner": pl.get("winner"),
            "win_reason": pl.get("win_reason") or "",
            "events_count": len(pl.get("events") or []),
            "last_event": str((pl.get("events") or [{}])[-1].get("t") or "") if pl.get("events") else "",
            "reason": meta.get("reason") or ("over" if pl.get("phase") == "over" else ""),
            "room_id": meta.get("room_id") or "",
            "source": "archive",
            "raw_record": r,
        }

    for s in sessions:
        gid = s.get("game_id") or ""
        if not gid:
            continue
        cur = merged.get(gid)
        s_cnt = int(s.get("events_count") or len(s.get("events") or []))
        s_ts = float(s.get("updated_ts") or s.get("started_ts") or 0)
        # 若已有同 game_id 的历史归档，优先保留事件更多或已完结的一份
        if cur and (cur["phase"] == "over" and s.get("phase") != "over"):
            continue
        if cur and cur["events_count"] > s_cnt and cur["updated_ts"] >= s_ts:
            continue
        merged[gid] = {
            "game_id": gid,
            "started_ts": float(s.get("started_ts") or s_ts),
            "updated_ts": s_ts,
            "edition": s.get("edition") or "tb",
            "n": s.get("n") or 0,
            "day": s.get("day") or 0,
            "phase": s.get("phase") or "",
            "winner": s.get("winner"),
            "win_reason": s.get("win_reason") or "",
            "events_count": s_cnt,
            "last_event": s.get("last_event") or "",
            "reason": s.get("reason") or "",
            "room_id": s.get("room_id") or "",
            "source": "session",
            "raw_record": s,
        }

    all_games = list(merged.values())
    for g in all_games:
        if g["phase"] == "over":
            g["status"] = "completed"
        elif g["reason"] == "reset":
            g["status"] = "reset"
        elif now - g["updated_ts"] <= _PLAY_ACTIVE_SEC:
            g["status"] = "active"
        else:
            g["status"] = "dropped"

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

    for g in all_games:
        d = _day_of(g["updated_ts"])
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

    completed_games = sum(1 for g in all_games if g["status"] == "completed")
    active_games_cnt = sum(1 for g in all_games if g["status"] == "active")
    dropped_games_cnt = sum(1 for g in all_games if g["status"] == "dropped")
    reset_games_cnt = sum(1 for g in all_games if g["status"] == "reset")
    avg_players = round(
        sum(int(g.get("n") or 0) for g in all_games) / len(all_games), 1
    ) if all_games else 0.0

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
    for g in sorted(all_games, key=lambda x: x["updated_ts"], reverse=True)[:60]:
        recent_games.append({
            "time": _fmt_cn(g["updated_ts"]),
            "started_time": _fmt_cn(g["started_ts"]),
            "game_id": g["game_id"],
            "status": g["status"],
            "edition": g["edition"],
            "n": g["n"],
            "day": g["day"],
            "phase": g["phase"],
            "winner": g["winner"],
            "win_reason": g["win_reason"],
            "events_count": g["events_count"],
            "last_event": g["last_event"],
            "reason": g["reason"],
            "room_id": g["room_id"],
            "raw_record": g["raw_record"],
        })

    return {
        "server": {
            "time": _fmt_cn(now),
            "model": llm_cfg["model"],
            "thinking": llm_cfg["thinking"],
            "llm_configured": bool(llm_cfg["api_key"]),
            "daily_llm_used": daily_llm_used,
            "daily_llm_limit": daily_llm_limit,
            "lake_kb": round(lake_bytes / 1024, 1),
            "disk_free_gb": disk_free_gb,
        },
        "live": live,
        "summary": {
            "today_uv": int(today_m.get("uv", 0)),
            "today_visits": int(today_m.get("visits", 0)),
            "today_setups": int(today_m.get("setups", 0)),
            "today_applies": int(today_m.get("applies", 0)),
            "total_uv_days": total_uv_sum,
            "total_visits": total_visits,
            "total_setups": total_setups,
            "total_games": len(all_games),
            "completed_games": completed_games,
            "active_games": active_games_cnt,
            "dropped_games": dropped_games_cnt,
            "reset_games": reset_games_cnt,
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
