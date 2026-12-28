"""血染钟楼线下电子魔典后端（无状态 FastAPI + JSONL 数据湖 + DeepSeek-V3 单方案推荐）。

- 规则状态：前端保存事件序列（localStorage），后端无状态校验与重放。
- 信息推荐：服务端统一配置 DeepSeek-V3（可开关思考模式），配三道防刷限流。
- 数据湖：异步追加写 JSONL（rec / rec_outcome / game），零数据库运维。
- 前端产物（frontend/dist）由本服务直接托管。
"""
import hmac
import json
import logging
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

import admin_stats
import lake
import recommend as rec
from game import RuleError, is_int, replay, sanitize_info, state_payload
from roles import ALL_ROLES, BY_TEAM, COMPOSITION, EDITION_ORDER, EDITIONS, FIRST_NIGHT, OTHER_NIGHTS, ROLES

load_dotenv(Path(__file__).parent / ".env")

DIST = Path(__file__).parent.parent / "frontend" / "dist"
MAX_BODY = 128 * 1024  # 请求体上限 128KB（足够整局事件归档，防恶意灌盘）
REC_RATE_PER_IP = int(os.getenv("REC_RATE_PER_IP") or 40)
DAILY_LLM_LIMIT = int(os.getenv("DAILY_LLM_LIMIT") or 1000)
TELEMETRY_RATE_PER_IP = int(os.getenv("TELEMETRY_RATE_PER_IP") or 120)
FEEDBACK_RATE_PER_IP = int(os.getenv("FEEDBACK_RATE_PER_IP") or 10)
MAX_IP_BUCKETS = int(os.getenv("MAX_IP_BUCKETS") or 10000)
CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com data:; "
    "img-src 'self' data: blob:; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "frame-ancestors 'none'"
)
_HEX_ID_RE = re.compile(r"^[0-9a-fA-F]{1,32}$")
_ROOM_ID_RE = re.compile(r"^[A-Za-z0-9]{1,12}$")
_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_FEEDBACK_CATEGORIES = {"suggestion", "bug", "ai", "ui"}

log = logging.getLogger("botc")
app = FastAPI(title="血染钟楼说书人魔典", docs_url=None, redoc_url=None, openapi_url=None)


# ---------------- 安全中间件与异常处理 ----------------
@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method == "POST":
        n = request.headers.get("content-length")
        if not (n and n.isdigit() and int(n) <= MAX_BODY):
            return JSONResponse({"detail": "请求体过大或缺少长度"}, status_code=413)
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    resp.headers["Content-Security-Policy"] = CSP_POLICY
    if request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.exception_handler(RuleError)
async def rule_error(_, e):
    return JSONResponse({"detail": str(e)}, status_code=400)


async def body(request: Request, kind=dict):
    try:
        b = await request.json()
    except ValueError:
        raise HTTPException(400, "请求格式不对（需要 UTF-8 JSON）")
    if not isinstance(b, kind):
        raise HTTPException(400, "请求格式不对")
    return b


# ---------------- 内存限流器（单 IP 滑动窗口 + 全局每日熔断） ----------------
_ip_buckets = {"rec": {}, "tel": {}, "fb": {}, "admin_fail": {}}
_bucket_gc_at = {"rec": 0.0, "tel": 0.0, "fb": 0.0, "admin_fail": 0.0}
_daily = {"day": "", "count": 0}
ADMIN_FAIL_LIMIT = 5  # 单 IP 每小时允许最多 5 次管理员密码错误，防暴力破解


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "?"


def _check_ip_rate(bucket_name: str, ip: str, limit: int) -> bool:
    now = time.time()
    bucket = _ip_buckets[bucket_name]
    if now - _bucket_gc_at[bucket_name] >= 60.0 or len(bucket) >= MAX_IP_BUCKETS:
        _bucket_gc_at[bucket_name] = now
        for k in [k for k, ts in bucket.items() if not ts or now - ts[-1] >= 3600]:
            del bucket[k]
    if ip not in bucket and len(bucket) >= MAX_IP_BUCKETS:
        return False
    recent = [t for t in bucket.get(ip, []) if now - t < 3600]
    if len(recent) >= limit:
        return False
    bucket[ip] = recent + [now]
    return True


def _consume_daily_llm() -> bool:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if _daily["day"] != today:
        _daily["day"], _daily["count"] = today, 0
    if _daily["count"] >= DAILY_LLM_LIMIT:
        return False
    _daily["count"] += 1
    return True


def _anonymize_events(events: list, n: int) -> list:
    """数据湖落盘前脱敏玩家姓名，避免持久化个人身份信息（PII）。"""
    if not events or not isinstance(events[0], dict):
        return events
    first = dict(events[0])
    if "names" in first:
        first["names"] = [f"{i}号" for i in range(1, n + 1)]
    return [first, *events[1:]]


# ---------------- 公共接口 ----------------
@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/meta")
def api_meta(request: Request):
    ip = _client_ip(request)
    admin_stats.record_metric("visits", ip)
    admin_stats.record_presence("browse", ip)
    cfg = rec.llm_config()
    return {
        "roles": ROLES,
        "all_roles": ALL_ROLES,
        "editions": EDITIONS,
        "edition_order": EDITION_ORDER,
        "teams": BY_TEAM,
        "composition": COMPOSITION,
        "first_night": FIRST_NIGHT,
        "other_nights": OTHER_NIGHTS,
        "model_label": cfg["label"],
        "thinking": cfg["thinking"],
    }


# ---------------- 无状态规则引擎接口 ----------------
@app.post("/api/state")
async def api_state(request: Request):
    b = await body(request)
    events = b.get("events")
    if events is None:
        events = []
    st = replay(events)
    return state_payload(st, events)


@app.post("/api/apply")
async def api_apply(request: Request):
    b = await body(request)
    events = b.get("events")
    ev = b.get("event")
    if not isinstance(events, list) or not isinstance(ev, dict):
        raise HTTPException(400, "需要 events 列表和 event 对象")
    st = replay(events)
    if ev.get("t") == "step" and st.phase == "night":
        p = st.pending()
        ev = {**ev, "role": p.get("role"), "seat": p.get("seat")}
    before_ghost = set(getattr(st, "ghost", ()))
    st.apply(ev)
    if ev.get("t") == "vote":
        ghost_voters = sorted(v for v in ev["voters"] if v in before_ghost)
        ev = {**ev, "ghost_voters": ghost_voters}
    ip = _client_ip(request)
    if ev.get("t") == "setup":
        admin_stats.record_metric("setups", ip, force_flush=True)
    else:
        admin_stats.record_metric("applies", ip)
    new_events = [*events, ev]
    raw_gid = str(b.get("game_id") or "")
    raw_cid = str(b.get("client_id") or "")
    raw_rid = str(b.get("room_id") or "")
    gid = raw_gid if _HEX_ID_RE.match(raw_gid) else ""
    cid = raw_cid if _HEX_ID_RE.match(raw_cid) else ""
    rid = raw_rid if _ROOM_ID_RE.match(raw_rid) else ""
    if st.phase != "setup":
        admin_stats.record_presence(
            "play",
            ip,
            client_id=cid,
            game_id=gid,
            edition=st.ed,
            phase=st.phase,
            day=st.day,
            n=st.n,
            events_count=len(new_events),
            room_id=rid,
        )
        admin_stats.record_game_session(
            st,
            _anonymize_events(new_events, st.n),
            game_id=gid,
            client_id=cid,
            room_id=rid,
            ip=ip,
            reason="over" if st.phase == "over" else "",
        )
    return state_payload(st, new_events)


# ---------------- 信息推荐（DeepSeek-V3 单方案） ----------------
def _validate_intent(intent, n):
    if not isinstance(intent, dict):
        raise HTTPException(400, "意图格式不对")
    kind = intent.get("kind", "balance")
    if kind not in rec.INTENT_TEXT:
        raise HTTPException(400, f"不支持的意图类型：{kind}")
    seat = intent.get("seat")
    if kind == "frame":
        if not (is_int(seat) and 1 <= seat <= n):
            raise HTTPException(400, "诬陷目标座位不合法")
    else:
        seat = None
    text = str(intent.get("text") or "").strip()[:500]
    return {"kind": kind, **({"seat": seat} if seat else {}), **({"text": text} if text else {})}


def _validate_exclude(raw, st):
    """严格校验并净化 exclude 字段，防止超长文本放大 Token 成本或 Prompt 注入。"""
    if raw is None:
        return None
    if not isinstance(raw, dict) or len(raw) > st.n:
        raise HTTPException(400, "排除方案格式不对")
    clean = {}
    for k, v in raw.items():
        if isinstance(k, bool):
            raise HTTPException(400, "排除方案座位不合法")
        try:
            seat = int(k)
        except (TypeError, ValueError):
            raise HTTPException(400, "排除方案座位不合法")
        if not (1 <= seat <= st.n):
            raise HTTPException(400, "排除方案座位不合法")
        role = st.acting(seat)
        if not ALL_ROLES[role]["info"]:
            raise HTTPException(400, "排除方案包含非信息位")
        try:
            clean[str(seat)] = sanitize_info(role, seat, v, st.n, ed_id=st.ed)
        except RuleError as e:
            raise HTTPException(400, f"排除方案信息不合法：{e}")
    return clean or None


@app.post("/api/recommend")
async def api_recommend(request: Request):
    ip = _client_ip(request)
    if not _check_ip_rate("rec", ip, REC_RATE_PER_IP):
        raise HTTPException(429, "推荐请求太频繁，请稍后再试")
    b = await body(request)
    events = b.get("events")
    if not isinstance(events, list) or not events:
        raise HTTPException(400, "请先开局")
    st = replay(events)
    if st.phase != "night":
        raise HTTPException(400, "只有夜晚才能推荐信息")
    intent = _validate_intent(b.get("intent") or {"kind": "balance"}, st.n)
    exclude = _validate_exclude(b.get("exclude"), st)
    client_id = str(b.get("client_id") or "")
    game_id = str(b.get("game_id") or "")

    allow_llm = _consume_daily_llm()
    admin_stats.record_metric("recs", ip, force_flush=True)
    admin_stats.record_presence(
        "play",
        ip,
        client_id=client_id if _HEX_ID_RE.match(client_id) else "",
        game_id=game_id if _HEX_ID_RE.match(game_id) else "",
        edition=st.ed,
        phase=st.phase,
        day=st.day,
        n=st.n,
        events_count=len(events),
    )
    out = await rec.recommend(st, intent, exclude=exclude, allow_llm=allow_llm)
    raw = out.pop("_raw", "")

    # 异步/轻量追加数据湖（玩家姓名已脱敏，附带剧本 ID，用于未来模型训练）
    lake.append("rec", {
        "edition": st.ed,
        "rec_id": out.get("rec_id"),
        "day": st.day,
        "n": st.n,
        "event_index": len(events),
        "events": _anonymize_events(events, st.n),
        "intent": intent,
        "exclude": exclude,
        "model": out.get("model"),
        "thinking": out.get("thinking"),
        "latency": out.get("latency"),
        "raw": raw,
        "candidate": out.get("candidate"),
        "error": out.get("error"),
    }, client_id=client_id, game_id=game_id)
    return out


@app.post("/api/savant_recommend")
async def api_savant_recommend(request: Request):
    """《梦殒春宵》博学者专属 AI 双声明生成（共用单 IP 限流与每日熔断）。"""
    ip = _client_ip(request)
    if not _check_ip_rate("rec", ip, REC_RATE_PER_IP):
        raise HTTPException(429, "推荐请求太频繁，请稍后再试")
    b = await body(request)
    events = b.get("events")
    if not isinstance(events, list) or not events:
        raise HTTPException(400, "请先开局")
    st = replay(events)
    if st.phase != "day" or st.ed != "snv":
        raise HTTPException(400, "仅《梦殒春宵》白天可生成博学者声明")
    seat = b.get("seat")
    if not (is_int(seat) and 1 <= seat <= st.n):
        raise HTTPException(400, "博学者座位不合法")
    intent = _validate_intent(b.get("intent") or {"kind": "balance"}, st.n)
    raw_excl = b.get("exclude")
    exclude = [str(x)[:120] for x in raw_excl[:10]] if isinstance(raw_excl, list) else None
    allow_llm = _consume_daily_llm()
    admin_stats.record_metric("recs", ip, force_flush=True)
    cid_s = str(b.get("client_id") or "")
    gid_s = str(b.get("game_id") or "")
    admin_stats.record_presence(
        "play",
        ip,
        client_id=cid_s if _HEX_ID_RE.match(cid_s) else "",
        game_id=gid_s if _HEX_ID_RE.match(gid_s) else "",
        edition=st.ed,
        phase=st.phase,
        day=st.day,
        n=st.n,
        events_count=len(events),
    )
    out = await rec.recommend_savant(st, seat, intent, exclude=exclude, allow_llm=allow_llm)
    raw = out.pop("_raw", "")
    lake.append("rec", {
        "edition": st.ed,
        "rec_id": out.get("rec_id"),
        "kind": "savant",
        "day": st.day,
        "n": st.n,
        "seat": seat,
        "intent": intent,
        "model": out.get("model"),
        "latency": out.get("latency"),
        "raw": raw,
        "candidate": {"infos": {str(seat): {"text": out.get("display_text")}}, "reason": out.get("reason"), "source": out.get("source")},
        "error": out.get("error"),
    }, client_id=str(b.get("client_id") or ""), game_id=str(b.get("game_id") or ""))
    return out


# ---------------- 数据湖异步遥测接口 ----------------
def _sanitize_outcome_info(raw, role, seat, ed_id="tb"):
    if raw is None:
        return None
    if not isinstance(raw, dict):
        return None
    if role and seat and ALL_ROLES.get(role, {}).get("info"):
        try:
            return sanitize_info(role, seat, raw, 15, ed_id=ed_id)
        except RuleError:
            pass
    allowed = {k: raw[k] for k in ("players", "player", "role", "roles", "number", "yes", "none", "text") if k in raw}
    if not allowed or len(json.dumps(allowed, ensure_ascii=False)) > 512:
        return None
    return allowed


@app.post("/api/telemetry/outcome")
async def api_telemetry_outcome(request: Request):
    """记录说书人最终对推荐方案的采纳/修改结果（构建偏好样本）。"""
    if not _check_ip_rate("tel", _client_ip(request), TELEMETRY_RATE_PER_IP):
        return {"ok": False}
    b = await body(request)
    rec_id = str(b.get("rec_id") or "")
    if rec_id and not _HEX_ID_RE.match(rec_id):
        return {"ok": False}
    seat = b.get("seat")
    if seat is not None and not (is_int(seat) and 1 <= seat <= 15):
        return {"ok": False}
    role = b.get("role")
    if role is not None and (not isinstance(role, str) or role not in ALL_ROLES):
        return {"ok": False}
    ed_id = b.get("edition") if b.get("edition") in EDITIONS else (ALL_ROLES[role]["edition"] if role else "tb")
    day = b.get("day")
    if day is not None and not (is_int(day) and 0 <= day <= 50):
        return {"ok": False}
    final_info = _sanitize_outcome_info(b.get("final_info"), role, seat, ed_id=ed_id)
    if b.get("final_info") is not None and final_info is None:
        return {"ok": False}
    lake.append("rec_outcome", {
        "edition": ed_id,
        "rec_id": rec_id,
        "seat": seat,
        "role": role,
        "adopted": bool(b.get("adopted")),
        "edited": bool(b.get("edited")),
        "final_info": final_info,
        "day": day,
    }, client_id=str(b.get("client_id") or ""), game_id=str(b.get("game_id") or ""))
    return {"ok": True}


@app.post("/api/telemetry/game")
async def api_telemetry_game(request: Request):
    """对局结束或重开前异步归档整局事件序列到数据湖。"""
    if not _check_ip_rate("tel", _client_ip(request), TELEMETRY_RATE_PER_IP):
        return {"ok": False}
    b = await body(request)
    events = b.get("events")
    if not isinstance(events, list) or not events:
        raise HTTPException(400, "缺少对局事件")
    st = replay(events)
    raw_meta = b.get("meta") if isinstance(b.get("meta"), dict) else {}
    meta = {}
    if raw_meta.get("reason") in ("over", "reset"):
        meta["reason"] = raw_meta["reason"]
    if isinstance(raw_meta.get("room_id"), str) and _ROOM_ID_RE.match(raw_meta["room_id"]):
        meta["room_id"] = raw_meta["room_id"]
    anon = _anonymize_events(events, st.n)
    cid_g = str(b.get("client_id") or "")
    gid_g = str(b.get("game_id") or "")
    lake.append("game", {
        "edition": st.ed,
        "n": st.n,
        "phase": st.phase,
        "day": st.day,
        "winner": st.winner,
        "win_reason": st.win_reason,
        "events": anon,
        "meta": meta,
    }, client_id=cid_g, game_id=gid_g)
    admin_stats.record_game_session(
        st,
        anon,
        game_id=gid_g if _HEX_ID_RE.match(gid_g) else "",
        client_id=cid_g if _HEX_ID_RE.match(cid_g) else "",
        room_id=meta.get("room_id", ""),
        ip=_client_ip(request),
        reason=meta.get("reason", ""),
    )
    return {"ok": True}


# ---------------- 用户意见反馈（直落 JSONL 数据湖 feedback 分区） ----------------
@app.post("/api/feedback")
async def api_feedback(request: Request):
    """接收用户 Bug 反馈与功能建议，支持附带脱敏对局快照，限流防刷。"""
    if not _check_ip_rate("fb", _client_ip(request), FEEDBACK_RATE_PER_IP):
        raise HTTPException(429, "提交太频繁，请稍后再试")
    b = await body(request)
    # 隐形蜜罐：低级机器人自动填充隐藏字段时静默丢弃
    if str(b.get("website") or "").strip():
        return {"ok": True}

    category = str(b.get("category") or "suggestion").strip()
    if category not in _FEEDBACK_CATEGORIES:
        raise HTTPException(400, "不支持的反馈类型")

    content = _CTRL_RE.sub("", str(b.get("content") or "")).strip()
    if not (5 <= len(content) <= 800):
        raise HTTPException(400, "反馈内容请填写 5–800 个字")

    contact = _CTRL_RE.sub("", str(b.get("contact") or "")).strip()[:64]
    page = b.get("page") if b.get("page") in ("home", "room") else "home"
    room_id = b.get("room_id") if isinstance(b.get("room_id"), str) and _ROOM_ID_RE.match(b["room_id"]) else ""

    game_snapshot = None
    raw_events = b.get("events")
    if isinstance(raw_events, list) and raw_events:
        st = replay(raw_events)
        game_snapshot = {
            "n": st.n,
            "phase": st.phase,
            "day": st.day,
            "events": _anonymize_events(raw_events, st.n),
        }

    ok = lake.append("feedback", {
        "category": category,
        "content": content,
        "contact": contact,
        "page": page,
        "room_id": room_id,
        "ua": _CTRL_RE.sub("", request.headers.get("user-agent", ""))[:160],
        **({"game": game_snapshot} if game_snapshot else {}),
    }, client_id=str(b.get("client_id") or ""), game_id=str(b.get("game_id") or ""))
    if not ok:
        raise HTTPException(503, "反馈服务暂时繁忙，请稍后再试")
    admin_stats.record_metric("feedbacks", _client_ip(request), force_flush=True)
    return {"ok": True}


# ---------------- 隐蔽管理员统计接口（需 Bearer ADMIN_TOKEN，防爆破限流） ----------------
def _check_admin_token(request: Request) -> None:
    expected = (os.getenv("ADMIN_TOKEN") or "").strip()
    if not expected:
        # 未配置 ADMIN_TOKEN 时彻底隐藏接口
        raise HTTPException(404, "Not Found")
    ip = _client_ip(request)
    now = time.time()
    recent_fails = [t for t in _ip_buckets["admin_fail"].get(ip, []) if now - t < 3600]
    if len(recent_fails) >= ADMIN_FAIL_LIMIT:
        raise HTTPException(429, "密码错误次数过多，请 1 小时后再试")

    auth = request.headers.get("authorization") or ""
    provided = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    if not provided or not hmac.compare_digest(provided, expected):
        _check_ip_rate("admin_fail", ip, ADMIN_FAIL_LIMIT + 1)
        raise HTTPException(401, "管理员密钥不正确")


@app.get("/api/admin/overview")
def api_admin_overview(request: Request):
    _check_admin_token(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    used = _daily["count"] if _daily["day"] == today else 0
    return admin_stats.build_overview(used, DAILY_LLM_LIMIT, rec.llm_config())


@app.get("/api/admin/lake/export")
def api_admin_lake_export(request: Request):
    """安全打包导出 JSONL 数据湖为 .tar.gz（仅限管理员 Bearer Token）。"""
    _check_admin_token(request)
    try:
        blob, filename = admin_stats.export_lake_tar_gz()
    except ValueError as e:
        raise HTTPException(413, str(e))
    return Response(
        content=blob,
        media_type="application/gzip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------- 前端静态托管 ----------------
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/")
    def index():
        return FileResponse(DIST / "index.html", headers={"Cache-Control": "no-cache"})
