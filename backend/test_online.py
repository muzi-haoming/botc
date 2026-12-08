"""线上流程端到端测试（TestClient，不用启动服务）：python test_online.py
建房 → 玩家占座 → 开局 → 夜里玩家选目标 / 确认 → 说书人确认 → 白天申请提名 → 时钟投票 → 猎手 → 结束复盘。
同时检查信息隔离（好人玩家的视图里不出现别人的身份）和 WebSocket 推送。"""
import json
import os
import tempfile
import time

os.environ["ROOM_RATE"] = "1000"
# 默认用临时 SQLite，不碰真实数据；设置 DATABASE_URL 可以对 PostgreSQL 跑同一套测试
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")
from fastapi.testclient import TestClient  # noqa: E402

import db  # noqa: E402
import rooms  # noqa: E402
from app import app  # noqa: E402
import recommend  # noqa: E402
from concurrent.futures import ThreadPoolExecutor  # noqa: E402

_pool = ThreadPoolExecutor(2)
recommend.pool = lambda: _pool  # 测试脚本没有 __main__ 保护，Windows 上子进程会把整个脚本再跑一遍：求解改用线程
recommend.SOLVE_BUDGET = 0.01
rooms.log.disabled = True  # 乱发请求会触发“事件格式不对”的日志，测试里不看

created = []


def ok(r, code=200):
    assert r.status_code == code, (r.status_code, r.text)
    return r.json()


with TestClient(app) as c:
    room = ok(c.post("/api/rooms"))
    rid, st_tok = room["room"], room["st_token"]
    created.append(rid)
    H = {"x-token": st_tok}
    ST = f"/api/r/{rid}/st"

    # ---- 占座 ----
    assert ok(c.get(f"/api/r/{rid}/lobby"))["seats"] == {}
    tok = {}
    for s, name in enumerate(["甲", "乙", "丙", "丁", "戊", "己", "庚"], 1):
        tok[s] = ok(c.post(f"/api/r/{rid}/join", json={"seat": s, "name": name}))["token"]
    assert "已经有人" in ok(c.post(f"/api/r/{rid}/join", json={"seat": 3, "name": "抢座"}), 400)["detail"]
    ok(c.post(f"/api/r/{rid}/join", content="名字".encode("gbk"), headers={"content-type": "application/json"}), 400)
    ok(c.post(f"/api/r/{rid}/join", json=[1, 2]), 400)  # 请求体不是对象
    ok(c.post(f"/api/r/{rid}/join", json={"seat": 8, "name": "  "}), 400)
    ok(c.post(f"/api/r/{rid}/join", json={"seat": 9, "name": "多余"}))
    ok(c.post(f"{ST}/kick", headers=H, json={"seat": 9}))
    assert 9 not in {int(k) for k in ok(c.get(f"/api/r/{rid}/lobby"))["seats"]}
    # 说书人定了人数：进房页只显示这么多座位，坐不到后面
    assert ok(c.get(f"/api/r/{rid}/lobby"))["max"] == 15
    for bad in ({"seats": 4}, {"seats": 16}, {"seats": "8"}, {"seats": True}, {}, {"x": 1}):
        ok(c.post(f"{ST}/meta", headers=H, json=bad), 400)
    ok(c.post(f"{ST}/meta", headers=H, json={"seats": 8}))
    assert ok(c.get(f"/api/r/{rid}/lobby"))["max"] == 8
    assert "8 个座位" in ok(c.post(f"/api/r/{rid}/join", json={"seat": 9, "name": "多余"}), 400)["detail"]
    assert ok(c.get(f"{ST}/state", headers=H))["meta"]["seats"] == 8
    old7 = tok[7]
    ok(c.post(f"{ST}/kick", headers=H, json={"seat": 7}))
    ok(c.get(f"/api/r/{rid}/p/7?k={old7}"), 403)  # 被移出：旧链接失效
    tok[7] = ok(c.post(f"/api/r/{rid}/join", json={"seat": 7, "name": "庚"}))["token"]
    ok(c.get(f"{ST}/state"), 403)
    assert ok(c.get(f"{ST}/state", headers=H))["lobby"]["1"] == "甲"

    P = lambda s: f"/api/r/{rid}/p/{s}?k={tok[s]}"  # noqa: E731
    A = lambda s: f"/api/r/{rid}/p/{s}/act?k={tok[s]}"  # noqa: E731
    view = lambda s: ok(c.get(P(s)))  # noqa: E731
    W = lambda: ok(c.post(f"{ST}/wake", headers=H))  # noqa: E731  说书人：上一位已闭眼，唤醒这一步的人

    # ---- 开局：1 小恶魔 2 投毒者 3 占卜师 4 共情者 5 僧侣 6 猎手 7 贞洁者 ----
    roles = ["imp", "poisoner", "fortune_teller", "empath", "monk", "slayer", "virgin"]
    names = [ok(c.get(f"{ST}/state", headers=H))["lobby"][str(s)] for s in range(1, 8)]
    ok(c.post(f"{ST}/event", headers=H, json={"t": "setup", "roles": roles, "names": names, "red_herring": 7,
                                                "bluffs": ["chef", "mayor", "saint"]}))
    assert view(3)["role"] == "fortune_teller" and view(3)["wake"] is None

    with c.websocket_connect(f"/api/r/{rid}/ws?seat=2&k={tok[2]}") as ws:
        first = json.loads(ws.receive_text())
        assert first["view"]["seat"] == 2 and first["view"]["wake"] is None  # 说书人还没唤醒：手机不亮
        ok(c.post(A(2), json={"type": "ack"}), 400)
        pd = ok(c.get(f"{ST}/state", headers=H))["pending"]
        assert pd["wakes"] == [2] and pd["woken"] is False
        assert W()["pending"]["woken"] is True
        assert json.loads(ws.receive_text())["view"]["wake"]["role"] == "minion_info"

        # 首夜：爪牙互认（2 号醒）→ 恶魔互认（1 号醒）
        assert view(1)["wake"] is None
        ok(c.post(A(2), json={"type": "ack"}))
        assert json.loads(ws.receive_text())["view"]["wake"]["done"] is True
        assert ok(c.get(f"{ST}/state", headers=H))["proposals"] == {"2": {"ack": True}}
        ok(c.post(f"{ST}/event", headers=H, json={"t": "step"}))
        assert json.loads(ws.receive_text())["view"]["wake"] is None  # 2 号闭眼
        assert view(1)["wake"] is None  # 1 号要等说书人确认 2 号闭眼后唤醒
        W()
        assert view(1)["wake"]["role"] == "demon_info" and view(1)["bluffs"] == ["chef", "mayor", "saint"]
        ok(c.post(f"{ST}/event", headers=H, json={"t": "step"}))

        # 投毒者：2 号在手机上选 4 号，说书人确认
        W()
        assert json.loads(ws.receive_text())["view"]["wake"]["kind"] == "target"
    w = view(2)["wake"]
    assert w == {"kind": "target", "role": "poisoner", "count": 1, "not_self": False, "picked": None}, w
    ok(c.post(A(3), json={"type": "target", "targets": [4]}), 400)  # 不是 3 号的回合
    ok(c.post(A(2), json={"type": "target", "targets": [4, 5]}), 400)
    ok(c.post(A(2), json={"type": "target", "targets": [4]}))
    s = ok(c.get(f"{ST}/state", headers=H))
    assert s["proposals"] == {"2": {"targets": [4]}}
    ok(c.post(f"{ST}/event", headers=H, json={"t": "step", "targets": s["proposals"]["2"]["targets"]}))

    # 共情者（中毒）：等待说书人给信息
    assert view(4)["wake"] is None
    W()
    assert view(4)["wake"] == {"kind": "wait", "role": "empath"}
    ok(c.post(f"{ST}/event", headers=H, json={"t": "step", "info": {"number": 2}}))
    # 占卜师：选两人 → 说书人确认 → 给真信息（选完人还醒着，收信息不用再唤醒）
    W()
    assert view(3)["wake"]["count"] == 2
    ok(c.post(A(3), json={"type": "target", "targets": [1, 5]}))
    ok(c.post(f"{ST}/event", headers=H, json={"t": "step", "targets": [1, 5]}))
    assert view(3)["wake"] == {"kind": "wait", "role": "fortune_teller"}
    ok(c.post(f"{ST}/event", headers=H, json={"t": "step", "info": {"yes": True}}))
    v3 = view(3)
    assert v3["phase"] == "day" and v3["infos"] == [{"night": 1, "role": "fortune_teller", "info": {"players": [1, 5], "yes": True}}]
    assert '"imp"' not in json.dumps(v3) and "poisoner" not in json.dumps(v3)  # 好人看不到别人的身份

    # ---- 白天：6 号申请提名 1 号 → 说书人确认 → 时钟投票 ----
    ok(c.post(A(6), json={"type": "nominate", "target": 1}))
    ok(c.post(A(6), json={"type": "nominate", "target": 2}), 400)  # 已经申请过
    s = ok(c.get(f"{ST}/state", headers=H))
    req = s["requests"][0]
    assert (req["seat"], req["type"], req["target"]) == (6, "nominate", 1)
    s = ok(c.post(f"{ST}/event", headers=H, json={"t": "nominate", "by": 6, "target": 1}))
    assert s["requests"] == [] and s["vote"]["target"] == 1 and s["vote"]["order"][0] == 2 and s["vote"]["order"][-1] == 1
    for x in (2, 3, 4, 5, 6):
        ok(c.post(A(x), json={"type": "hand", "up": True}))
    ok(c.post(A(2), json={"type": "hand", "up": False}))
    assert view(5)["vote"]["hands"] == [3, 4, 5, 6]  # 举手是公开的
    ok(c.post(f"{ST}/vote/start", headers=H, json={"interval": 0.05}))
    ok(c.post(f"{ST}/vote/start", headers=H, json={"interval": 0.05}), 400)
    time.sleep(0.12)
    assert "走过你" in ok(c.post(A(2), json={"type": "hand", "up": True}), 400)["detail"]  # 2 号第一个被数，已锁定
    time.sleep(0.7)
    s = ok(c.get(f"{ST}/state", headers=H))
    assert s["votes"] == {"1": 4} and s["vote"] is None and s["vote_log"] == [[1, 1, [3, 4, 5, 6]]], (s["votes"], s["vote_log"])
    assert s["events"][-1] == {"t": "vote", "target": 1, "voters": [3, 4, 5, 6], "clock": True}
    ok(c.post(A(3), json={"type": "hand", "up": True}), 400)  # 投票结束

    # 猎手：6 号申请向 1 号开枪 → 说书人确认 → 恶魔死，好人胜
    ok(c.post(A(6), json={"type": "slayer", "target": 1}))
    s = ok(c.post(f"{ST}/event", headers=H, json={"t": "slayer", "by": 6, "target": 1}))
    assert s["phase"] == "over" and s["winner"] == "good" and "recs" in s
    v3 = view(3)
    assert v3["reveal"]["1"] == "imp" and v3["history"][0]["t"] == "setup"

    # 新开一局：座位保留，链接仍然有效
    ok(c.post(f"{ST}/new", headers=H))
    assert view(3)["phase"] == "setup" and view(3)["name"] == "丙"
    ok(c.post(A(3), json={"type": "hand", "up": True}), 400)

    # 不存在的房间 / 非法房间号
    ok(c.get("/api/r/AAAAAA/lobby"), 404)
    ok(c.get("/api/r/..%2F/lobby"), 404)

# ---- 唤醒内容（不走 HTTP）：红唇女郎白天接任 → 第二夜醒来被告知成为小恶魔；间谍看到魔典 ----
r = rooms.create()
created.append(r.id)
r.apply({"t": "setup", "roles": ["imp", "scarlet_woman", "chef", "empath", "monk"]})
r.apply({"t": "step", "info": {"number": 1}})  # 厨师
r.apply({"t": "step", "info": {"number": 0}})  # 共情者（邻座厨师、僧侣）
r.apply({"t": "nominate", "by": 3, "target": 1})
r.apply({"t": "vote", "target": 1, "voters": [2, 3, 4]})
r.apply({"t": "end_day"})
assert r.wake(5, gate=False)["kind"] == "target"  # 第二夜先是僧侣
r.apply({"t": "step", "targets": [3]})
assert r.game.state.roles[2] == "imp" and r.wake(2) is None
r.wake_now()
assert r.wake(2) == {"kind": "ack", "role": "scarlet_woman", "note": "你成为了小恶魔", "done": False}, r.wake(2)
assert r.wake(3) is None and r.player_view(2)["role"] == "imp"

r = rooms.create()
created.append(r.id)
r.apply({"t": "setup", "roles": ["imp", "spy", "chef", "empath", "monk", "soldier", "mayor"], "bluffs": ["saint"]})
while r.game.state.pending()["role"] != "spy":
    p = r.game.state.pending()
    r.apply({"t": "step", **({"info": r.game.state.info_options(p["role"], p["seat"])[0]} if p["kind"] == "info" else {})})
r.wake_now()
g = r.wake(2)["grimoire"]
assert g["roles"][1] == "imp" and g["bluffs"] == ["saint"] and r.wake(3) is None

# ---- 持久化：重启后从库里重放、撤销写库、新开一局、meta / 推荐记录、过期清理 ----
n0, pend = len(r.game.events), r.game.state.pending()
r.undo()
rooms.ROOMS.pop(r.id)  # 模拟服务重启
r2 = rooms.get(r.id)
assert len(r2.game.events) == n0 - 1 and r2.game.state.pending() == r.game.state.pending() != pend
assert r2.lobby == r.lobby and r2.st_token() == r.st_token()
r2.save_meta({"intent": {"kind": "frame", "seat": 3}, "seats": 8})
r2.log_rec({"candidates": [{1: {"number": 2}}]})
rooms.ROOMS.pop(r.id)
r3 = rooms.get(r.id)
assert r3.meta()["intent"]["seat"] == 3 and r3.recs() == [{"candidates": [{"1": {"number": 2}}]}]
r3.new_game()
rooms.ROOMS.pop(r.id)
r4 = rooms.get(r.id)
assert r4.gid() == 2 and r4.game.events == [] and r4.recs() == [] and r4.meta() == {**rooms.DEFAULT_META, "seats": 8}  # 意图重置，人数沿用
assert len(db.get_events(r.id, 1)) == n0 - 1  # 旧局还在库里

from sqlalchemy import update  # noqa: E402
with db.engine.begin() as conn:  # 把这个房间的更新时间改到 30 天前
    conn.execute(update(db.rooms).where(db.rooms.c.id == r.id).values(updated_at=db.datetime(2000, 1, 1, tzinfo=db.timezone.utc)))
created.append(rooms.create().id)  # 建新房间时顺带清理
assert db.get_room(r.id) is None and rooms.get(r.id) is None and db.get_events(r.id, 1) == []

# ---- 乱七八糟的请求：任何阶段、任何请求体都不能让服务 500，也不能改坏对局 ----
JUNK = [None, True, -1, 99, 1.5, "x", [], [1, 1], {"a": 1}, [None], "9" * 400]
FIELDS = ["t", "seat", "by", "target", "targets", "voters", "info", "choice", "role", "night", "roles", "names", "bluffs",
          "events", "type", "up", "id", "interval", "infos", "intent", "model", "name", "drunk_as", "red_herring"]


def fuzz(c, rid, H, seat_tok, tag):
    r = rooms.get(rid)
    before = json.dumps(r.game.events, ensure_ascii=False)
    bodies = [j for j in JUNK] + [{f: j} for f in FIELDS for j in JUNK]
    bodies += [{"t": t, f: j} for t in ("setup", "step", "nominate", "vote", "slayer", "end_day", "claim", "report", "batch", "zzz")
               for f in FIELDS[1:15] for j in JUNK[::4]]
    bodies += [{"type": t, f: j} for t in ("target", "ack", "nominate", "slayer", "cancel", "hand") for f in ("target", "targets", "up") for j in JUNK]
    st = f"/api/r/{rid}/st"
    for b in bodies:
        for path in ("event", "events", "kick", "reject", "vote/start", "evaluate", "chosen", "meta"):
            if path == "kick" and isinstance(b, dict) and b.get("seat") in (1, 2):  # 不把测试用的座位踢掉
                continue
            if path in ("meta", "chosen", "evaluate") and not (isinstance(b, dict) and set(b) & {"intent", "infos"}):
                continue  # 这几个接口只看 intent / infos，别的请求体都一样
            x = c.post(f"{st}/{path}", json=b, headers=H)
            assert x.status_code < 500, (tag, path, b, x.status_code, x.text[:200])
        x = c.post(f"/api/r/{rid}/st/recommend", json={**b, "model": "zzz"} if isinstance(b, dict) else b, headers=H)
        assert x.status_code == 400, (tag, "recommend", b, x.status_code)
        for path in (f"p/1/act?k={seat_tok}", "join"):
            x = c.post(f"/api/r/{rid}/{path}", json=b)
            assert x.status_code < 500, (tag, path, b, x.status_code, x.text[:200])
    for path in ("state", "solve"):
        assert c.get(f"{st}/{path}", headers=H).status_code < 500, (tag, path)
    for u in (f"/api/r/{rid}/p/1?k={seat_tok}", f"/api/r/{rid}/p/0?k=", f"/api/r/{rid}/p/99?k=x", f"/api/r/{rid}/p/abc", f"/api/r/{rid}/lobby",
              "/api/r/zzzzzz/lobby", "/api/r/!!/lobby", f"/api/r/{rid}/st/state", "/api/health", "/api/meta"):
        assert c.get(u).status_code < 500, (tag, u)
    c.post(f"{st}/vote/cancel", json={}, headers=H)
    # 乱发的事件里碰巧合法的（比如空投票、声称）会被接受；撤销回去后对局必须和之前一模一样
    while len(r.game.events) > before.count('"t"') and len(r.game.events) > 1:
        r.undo()
    return r


with TestClient(app) as c:
    room = ok(c.post("/api/rooms"))
    rid, H = room["room"], {"x-token": room["st_token"]}
    created.append(rid)
    tk = ok(c.post(f"/api/r/{rid}/join", json={"seat": 1, "name": "甲"}))["token"]
    fuzz(c, rid, H, tk, "setup")
    r = rooms.get(rid)
    if r.game.events:  # 乱发里碰巧凑出了合法开局：换一局
        r.new_game()
    ok(c.post(f"/api/r/{rid}/st/event", headers=H, json={"t": "setup", "roles": ["imp", "poisoner", "chef", "empath", "slayer"], "bluffs": []}))
    assert "游戏已经开始" in ok(c.post(f"/api/r/{rid}/join", json={"seat": 2, "name": "乙"}), 400)["detail"]  # 开局后不能自己占座
    fuzz(c, rid, H, tk, "night")
    while r.game.state.phase == "night":
        p = r.game.state.pending()
        r.apply({"t": "step", **({"info": r.game.state.info_options(p["role"], p["seat"])[0]} if p["kind"] == "info" else {}),
                 **({"targets": [3]} if p["kind"] == "target" else {})})
    fuzz(c, rid, H, tk, "day")
    ok(c.post(f"/api/r/{rid}/st/event", headers=H, json={"t": "nominate", "by": 1, "target": 2}))
    fuzz(c, rid, H, tk, "vote")
    # 数据库写失败：503，内存里的对局不能前进（否则和库里对不上）
    from sqlalchemy.exc import OperationalError

    def boom(*a):
        raise OperationalError("insert", {}, Exception("down"))
    n0, real = len(r.game.events), r.game.store.append
    r.game.store.append = boom
    ok(c.post(f"/api/r/{rid}/st/event", headers=H, json={"t": "vote", "target": 2, "voters": []}), 503)
    r.game.store.append = real
    assert len(r.game.events) == n0 and r.game.state.current == 2
    # 请求体上限、安全响应头、接口不缓存
    ok(c.post(f"/api/r/{rid}/join", content=b"x" * 70000, headers={"content-type": "application/json"}), 413)
    x = c.get(f"/api/r/{rid}/lobby")
    assert x.headers["cache-control"] == "no-store" and x.headers["x-content-type-options"] == "nosniff"
    import logging
    from app import _HideTokens
    rec_ = logging.LogRecord("uvicorn.access", 20, "", 0, "%s", ("GET /api/r/X/p/3?k=secret&a=1",), None)
    _HideTokens().filter(rec_)
    assert "secret" not in rec_.getMessage() and "k=***&a=1" in rec_.getMessage()  # 访问日志里的令牌打码
    # 重启时正好在投票中：载入后重新开一轮举手
    rooms.ROOMS.pop(rid)
    r = rooms.get(rid)
    assert r.game.state.current == 2 and r.vote and r.vote["started_at"] is None
    r.apply({"t": "vote", "target": 2, "voters": []})
    r.apply({"t": "slayer", "by": 5, "target": 1})
    assert r.game.state.phase == "over"
    fuzz(c, rid, H, tk, "over")

for rid in created:
    rooms.ROOMS.pop(rid, None)
    db.delete_room(rid)
print("线上流程测试通过")
