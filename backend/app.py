"""说书人辅助系统后端：uvicorn app:app --host 0.0.0.0 --port 8000
- 房间：POST /api/rooms 创建，返回房间号和说书人令牌。每个房间一局，互不影响。
- 说书人接口 /api/r/{房间}/st/*：需要说书人令牌（请求头 x-token 或 ?k=）。
- 玩家：/api/r/{房间}/join 占座拿令牌；/api/r/{房间}/p/{座位} 只返回该玩家能看到的内容；/act 提交操作。
- 实时：/api/r/{房间}/ws?k=&seat= 推送各自的视图（内容没变不推）。
- 前端构建产物（frontend/dist）由本服务直接托管。
"""
import asyncio
import logging
import os
import re
import socket
import time
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from sqlalchemy.exc import SQLAlchemyError

import db
import recommend as rec
import rooms
from game import RuleError
from roles import BY_TEAM, COMPOSITION, FIRST_NIGHT, OTHER_NIGHTS, ROLES
from solver import public_view

DIST = Path(__file__).parent.parent / "frontend" / "dist"
ROOM_RATE = int(os.getenv("ROOM_RATE") or 20)  # 每个 IP 每小时最多建几个房间

MAX_BODY = 64 * 1024  # 请求体上限：最大的正常请求（15 人开局、批量信息板）也只有几 KB

app = FastAPI(title="血染钟楼说书人辅助系统", docs_url=None, redoc_url=None, openapi_url=None)


class _HideTokens(logging.Filter):
    """访问日志里的 ?k=令牌 打码：日志常被贴出来排查问题，不能带着能进房间的令牌。"""

    def filter(self, record):
        if isinstance(record.args, tuple):
            record.args = tuple(re.sub(r"([?&]k=)[^&\s\"]+", r"\1***", a) if isinstance(a, str) else a for a in record.args)
        return True


for _name in ("uvicorn.access", "uvicorn.error"):  # WebSocket 的连接日志走 uvicorn.error
    logging.getLogger(_name).addFilter(_HideTokens())


@app.middleware("http")
async def guard(request: Request, call_next):
    n = request.headers.get("content-length")
    if request.method == "POST" and not (n and n.isdigit() and int(n) <= MAX_BODY):  # 没有长度（分块上传）也拒绝
        return JSONResponse({"detail": "请求体过大或缺少长度"}, status_code=413)
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Content-Security-Policy"] = "frame-ancestors 'self'"  # 不让别的网站把魔典嵌进去骗点击
    if request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.exception_handler(SQLAlchemyError)
async def db_error(_, e):
    logging.getLogger("botc").error("数据库出错：%s", e)
    return JSONResponse({"detail": "数据库暂时不可用，这一步没有保存，请稍后重试"}, status_code=503)


def lan_ip():
    if os.getenv("HOST_IP"):  # Docker 里探测到的是容器 IP，需要用环境变量告诉它宿主机的局域网 IP
        return os.environ["HOST_IP"]
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def host():
    """二维码里用的地址：线上部署填 PUBLIC_URL，局域网自动用本机 IP。"""
    return (os.getenv("PUBLIC_URL") or f"http://{lan_ip()}:8000").rstrip("/")


@app.exception_handler(RuleError)
async def rule_error(_, e):
    return JSONResponse({"detail": str(e)}, status_code=400)


async def body(request: Request, kind=dict):
    """请求体：必须是合法 JSON 且类型对，否则 400。"""
    try:
        b = await request.json()
    except ValueError:  # 不是 JSON / 编码不对
        raise HTTPException(400, "请求格式不对（需要 UTF-8 JSON）")
    if not isinstance(b, kind):
        raise HTTPException(400, "请求格式不对")
    return b


def room_of(rid):
    r = rooms.get(rid)
    if not r:
        raise HTTPException(404, "房间不存在或已过期")
    return r


def st_room(rid, request: Request):
    r = room_of(rid)
    if not r.is_st(request.headers.get("x-token") or request.query_params.get("k")):
        raise HTTPException(403, "说书人令牌无效")
    return r


def seat_room(rid, seat, k):
    r = room_of(rid)
    if not r.is_seat(seat, k):
        raise HTTPException(403, "链接无效或已过期（可能被说书人移出了座位）")
    return r


def night_state(r):
    st = r.game.state
    if st.phase != "night":
        raise HTTPException(400, "只有夜晚才能推荐信息")
    return st


async def done(r):
    """状态变了：推送给所有连接，并把说书人视图返回给调用者。"""
    await r.broadcast(host())
    return {**r.st_payload(host()), "now": time.time()}


# ---------------- 公共 ----------------
@app.get("/api/health")
def health():
    """容器健康检查：连带检查数据库，数据库连不上返回 503。"""
    try:
        total = db.count_rooms()
    except Exception as e:  # noqa: BLE001
        return JSONResponse({"ok": False, "error": f"数据库不可用：{type(e).__name__}"}, status_code=503)
    return {"ok": True, "rooms": total, "rooms_loaded": len(rooms.ROOMS)}


@app.get("/api/meta")
def api_meta():
    return {"roles": ROLES, "teams": BY_TEAM, "composition": COMPOSITION, "first_night": FIRST_NIGHT,
            "other_nights": OTHER_NIGHTS, "models": {k: v["label"] for k, v in rec.MODELS.items()}}


_created = {}  # IP -> 最近一小时的建房时间


@app.post("/api/rooms")
def create_room(request: Request):
    ip, now = request.client.host if request.client else "?", time.time()
    for k in [k for k, ts in _created.items() if now - ts[-1] >= 3600]:  # 过期的 IP 记录清掉，免得越积越多
        del _created[k]
    recent = [t for t in _created.get(ip, []) if now - t < 3600]
    if len(recent) >= ROOM_RATE:
        raise HTTPException(429, "创建房间太频繁，请稍后再试")
    _created[ip] = recent + [now]
    r = rooms.create()
    return {"room": r.id, "st_token": r.st_token()}


@app.get("/api/r/{rid}/lobby")
def lobby(rid: str):
    """进房页用：谁坐在哪（不需要令牌，只有昵称和座位）。"""
    r = room_of(rid)
    st = r.game.state
    return {"room": r.id, "phase": st.phase, "n": getattr(st, "n", None), "max": r.seat_limit(),
            "seats": {s: x["name"] for s, x in r.lobby.items()}}


@app.post("/api/r/{rid}/join")
async def join(rid: str, request: Request):
    r = room_of(rid)
    b = await body(request)
    tok = r.join(b.get("seat"), b.get("name"))
    await r.broadcast(host())
    return {"seat": b["seat"], "token": tok}


# ---------------- 说书人 ----------------
@app.get("/api/r/{rid}/st/state")
def api_state(rid: str, request: Request):
    return {**st_room(rid, request).st_payload(host()), "now": time.time()}


@app.post("/api/r/{rid}/st/event")
async def api_event(rid: str, request: Request):
    r = st_room(rid, request)
    ev = await body(request)
    st = r.game.state
    if ev.get("t") == "setup" and r.game.events:
        raise HTTPException(400, "已经开局；要重开请先“新开一局”")
    if ev.get("t") == "step" and st.phase == "night":  # 记录是谁的步骤，只给记录看，重放时忽略
        p = st.pending()
        ev = {**ev, "role": p.get("role"), "seat": p.get("seat")}
    r.apply(ev)  # 手动计票成功后 current 清空，changed() 会顺带取消正在走的时钟
    if ev.get("t") in ("nominate", "slayer"):  # 说书人确认了玩家的申请
        r.requests = [x for x in r.requests if not (x["type"] == ev["t"] and x["seat"] == ev.get("by"))]
    return await done(r)


@app.post("/api/r/{rid}/st/events")
async def api_events(rid: str, request: Request):
    """批量信息板事件（预填）：作为一个 batch 事件整体应用，撤销一次全部撤回。"""
    r = st_room(rid, request)
    r.apply({"t": "batch", "events": await body(request, list)})
    return await done(r)


@app.post("/api/r/{rid}/st/undo")
async def api_undo(rid: str, request: Request):
    r = st_room(rid, request)
    if len(r.game.events) <= 1:
        raise HTTPException(400, "已经撤销到开局；要重开请“新开一局”")
    r.undo()
    return await done(r)


@app.post("/api/r/{rid}/st/new")
async def api_new(rid: str, request: Request):
    r = st_room(rid, request)
    r.new_game()  # 玩家座位保留，换一局
    return await done(r)


@app.post("/api/r/{rid}/st/wake")
async def api_wake(rid: str, request: Request):
    """说书人确认上一位已闭眼：唤醒当前这一步的玩家（手机才显示操作界面）。"""
    r = st_room(rid, request)
    r.wake_now()
    return await done(r)


@app.post("/api/r/{rid}/st/kick")
async def api_kick(rid: str, request: Request):
    r = st_room(rid, request)
    seat = (await body(request)).get("seat")
    if not isinstance(seat, int):
        raise HTTPException(400, "座位号不合法")
    r.kick(seat)
    for ws, slot in list(r.sockets.items()):  # 被移出的人立刻断开
        if slot[0] == seat:
            r.sockets.pop(ws, None)
            await ws.close(code=4403)
    return await done(r)


@app.post("/api/r/{rid}/st/reject")
async def api_reject(rid: str, request: Request):
    r = st_room(rid, request)
    rid_ = (await body(request)).get("id")
    r.requests = [x for x in r.requests if x["id"] != rid_]
    return await done(r)


@app.post("/api/r/{rid}/st/vote/start")
async def api_vote_start(rid: str, request: Request):
    r = st_room(rid, request)
    v = r.start_vote((await body(request)).get("interval"))
    asyncio.create_task(rooms.vote_timer(r, v, host()))
    return await done(r)


@app.post("/api/r/{rid}/st/vote/cancel")
async def api_vote_cancel(rid: str, request: Request):
    """取消时钟（重来）：保留提名，举手清空。"""
    r = st_room(rid, request)
    if r.vote:
        r.vote = None
        r.changed()
    return await done(r)


@app.post("/api/r/{rid}/st/meta")
async def api_meta_set(rid: str, request: Request):
    r = st_room(rid, request)
    b = await body(request)
    # meta 只存推荐意图 intent 和开局人数 seats（进房页只显示这么多座位）
    if not b or set(b) - {"intent", "seats"} or len(str(b)) > 2000 \
            or ("intent" in b and not isinstance(b["intent"], dict)) \
            or ("seats" in b and not (type(b["seats"]) is int and 5 <= b["seats"] <= rooms.MAX_SEATS)):
        raise HTTPException(400, "只能保存 intent 或 5–15 的人数")
    m = {**r.meta(), **b}
    r.save_meta(m)
    return m


@app.get("/api/r/{rid}/st/solve")
async def api_solve(rid: str, request: Request):
    r = st_room(rid, request)
    if r.game.state.phase == "setup":
        raise HTTPException(400, "还没开局")
    return (await rec.solve_many([public_view(r.game.state)]))[0]


@app.post("/api/r/{rid}/st/recommend")
async def api_recommend(rid: str, request: Request):
    r = st_room(rid, request)
    b = await body(request)
    intent = b.get("intent") or r.meta().get("intent") or {"kind": "balance"}
    model = b.get("model") or "dllm"
    if not isinstance(model, str) or model not in rec.MODELS:
        raise HTTPException(400, "未知模型")
    if not isinstance(intent, dict) or len(str(intent)) > 2000:
        raise HTTPException(400, "意图格式不对")
    night_state(r)
    if r.rec_count >= rooms.REC_LIMIT:  # 额度用完：不调模型，只用搜索
        model = "none"
    r.rec_count += 1
    m = r.meta()
    m["intent"] = intent  # 意图跨夜沿用
    r.save_meta(m)
    out = await rec.recommend(r.game.state, intent, model)
    r.log_rec({"event_index": len(r.game.events), "intent": intent, "model": model,
               "candidates": [c["infos"] for c in out["candidates"]]})
    return out


@app.post("/api/r/{rid}/st/evaluate")
async def api_evaluate(rid: str, request: Request):
    """说书人手动改过的候选：重新算概率。body: {infos: {座位: 信息}}"""
    r = st_room(rid, request)
    b = await body(request)
    st = night_state(r)
    raw = b.get("infos") or {}
    if not (isinstance(raw, dict) and all(str(k).isdigit() for k in raw)):
        raise HTTPException(400, "infos 需要是 {座位: 信息}")
    infos = {int(k): v for k, v in raw.items()}
    slots = {sl["seat"]: sl for sl in rec.tonight_slots(st)}
    errors = {}
    for s, v in infos.items():
        if s not in slots:
            errors[s] = "不是今晚的信息位"
            continue
        try:
            st.check_info(slots[s]["role"], s, v)
        except RuleError as e:
            errors[s] = str(e)
    before, after = await rec.evaluate(st, [{s: v for s, v in infos.items() if s not in errors}])
    return {"before": before, "after": after[0], "errors": errors, "demon": rec.demon_seat(st)}


@app.post("/api/r/{rid}/st/chosen")
async def api_chosen(rid: str, request: Request):
    r = st_room(rid, request)
    b = await body(request)
    if len(str(b)) > 4000:
        raise HTTPException(400, "内容过长")
    r.log_rec({"event_index": len(r.game.events), "chosen": b})
    return {"ok": True}


# ---------------- 玩家 ----------------
@app.get("/api/r/{rid}/p/{seat}")
def api_player(rid: str, seat: int, k: str = ""):
    return {**seat_room(rid, seat, k).player_view(seat), "now": time.time()}


@app.post("/api/r/{rid}/p/{seat}/act")
async def api_act(rid: str, seat: int, request: Request, k: str = ""):
    r = seat_room(rid, seat, k)
    r.act(seat, await body(request))
    await r.broadcast(host())
    return {**r.player_view(seat), "now": time.time()}


@app.post("/api/r/{rid}/p/{seat}/leave")
async def api_leave(rid: str, seat: int, k: str = ""):
    r = seat_room(rid, seat, k)
    r.leave(seat)
    await r.broadcast(host())
    return {"ok": True}


# ---------------- 实时推送 ----------------
@app.websocket("/api/r/{rid}/ws")
async def ws(websocket: WebSocket, rid: str, k: str = "", seat: int = 0):
    r = rooms.get(rid)
    who = "st" if r and r.is_st(k) else seat if r and r.is_seat(seat, k) else None
    if who is None:
        await websocket.close(code=4403)
        return
    await websocket.accept()
    r.sockets[websocket] = [who, None]
    try:
        await r.broadcast(host())  # 新连接拿到当前视图；说书人看到谁在线
        while True:
            await websocket.receive_text()  # 客户端心跳，内容忽略
    except WebSocketDisconnect:
        pass
    finally:
        r.sockets.pop(websocket, None)
        await r.broadcast(host())


print(f"\n  打开 http://127.0.0.1:8000/ 或 {host()}/ 创建房间\n", flush=True)


# ---------------- 前端 ----------------
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/")
    def index():
        return FileResponse(DIST / "index.html")
