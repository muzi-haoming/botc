"""房间：每个房间一局对局，有自己的密钥、玩家座位、实时连接和线上交互状态。

数据库（db.py）：房间密钥与 meta、座位、对局事件（按局号 gid 分开，新开一局 gid+1，旧局保留）、推荐记录。
内存（重启即丢，不影响对局本身）：玩家夜晚提交、白天申请、时钟投票、WebSocket 连接。
"""
import asyncio
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import threading
import time

from sqlalchemy.exc import SQLAlchemyError

import db
import recommend as rec
from game import Game, RuleError
from roles import BY_TEAM, ROLES, is_evil, team

log = logging.getLogger("botc")
ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # 去掉容易看错的 I O 0 1
ID_RE = re.compile(f"^[{ID_CHARS}]{{6}}$")
MAX_SEATS = 15
ROOM_TTL_DAYS = float(os.getenv("ROOM_TTL_DAYS") or 14)  # 这么久没动的房间在创建新房间时清掉
MAX_ROOMS = int(os.getenv("MAX_ROOMS") or 500)
REC_LIMIT = int(os.getenv("REC_LIMIT") or 120)  # 每局最多调用模型推荐的次数（防止密钥被刷）


def _sign(key, msg, n):
    return hmac.new(key.encode(), msg.encode(), hashlib.sha256).hexdigest()[:n]


DEFAULT_META = {"intent": {"kind": "balance"}}


class Room:
    def __init__(self, row):
        self.id, self._gid, self._meta = row["id"], row["gid"], row["meta"]
        self.secrets = {"st": row["st_secret"], "game": row["game_secret"]}
        self.game = Game(db.get_events(self.id, self._gid), db.EventStore(self.id, self._gid))
        self.lobby = db.get_seats(self.id)
        self.sockets = {}  # websocket -> [身份 "st" 或座位号, 上次发送的内容]
        self.proposals = {}  # 夜晚当前步骤玩家的提交：座位 -> {targets} / {ack}
        self.requests = []  # 白天玩家申请：{id, seat, type: nominate/slayer, target}
        self.vote = None  # 时钟投票 {target, order, interval, started_at|None, hands:set}
        self.rec_count = 0
        self.woken = None  # 说书人唤醒过的夜晚步骤（step_key）；重启后丢失 = 当前这位要重新唤醒，安全的一侧
        self.woken_seats = []  # 那一步睁眼的座位
        self.changed()  # 重启后载入时正好停在投票中：重新开一轮举手

    # ---------------- 令牌 ----------------
    def st_token(self):
        return _sign(self.secrets["st"], "storyteller", 24)

    def seat_token(self, seat):
        nonce = self.lobby.get(seat, {}).get("nonce", "")
        return _sign(self.secrets["game"], f"seat{seat}:{nonce}", 16)

    def is_st(self, tok):
        return hmac.compare_digest(tok or "", self.st_token())

    def is_seat(self, seat, tok):
        return 1 <= seat <= MAX_SEATS and hmac.compare_digest(tok or "", self.seat_token(seat))

    # ---------------- 持久化 ----------------
    def meta(self):
        return json.loads(json.dumps(self._meta))  # 副本：调用方改了不影响缓存

    def save_meta(self, m):
        db.set_meta(self.id, m)
        self._meta = m

    def log_rec(self, obj):
        db.add_rec(self.id, self._gid, obj)

    def recs(self):
        return db.get_recs(self.id, self._gid)

    # ---------------- 对局变更 ----------------
    def changed(self):
        """事件序列变了（新事件 / 撤销 / 新开一局）：清掉依附于旧状态的线上交互。"""
        st = self.game.state
        self.proposals = {}
        k = self.step_key()  # 同一夜里下一步还是刚才醒着的那几个人（占卜师选人 → 收信息）：不用再唤醒一次
        if self.woken and k and self.woken[:2] == k[:2] and self.woken_seats == self.wake_seats():
            self.woken = k
        if self.vote and (st.phase != "day" or st.current != self.vote["target"]):
            self.vote = None
        if st.phase == "day" and st.current is not None and self.vote is None:  # 有了新提名：开一轮投票，玩家可以先举手
            self.vote = {"target": st.current, "order": [(st.current + i - 1) % st.n + 1 for i in range(1, st.n + 1)],
                         "interval": 1.0, "started_at": None, "hands": set()}
        if st.phase != "day":
            self.requests = []
        else:
            self.requests = [r for r in self.requests if self._request_ok(st, r)]

    def apply(self, ev):
        try:
            self.game.apply(ev)  # 在状态副本上执行，失败不会留下半截状态
        except (RuleError, SQLAlchemyError):  # 数据库写不进去：原样抛出（503），内存状态没动
            raise
        except Exception:  # noqa: BLE001 —— 字段缺失 / 类型不对的事件：按请求错误处理，但把堆栈留在日志里
            log.exception("事件执行出错 room=%s ev=%r", self.id, ev)
            raise RuleError("事件格式不对") from None
        self.changed()

    def undo(self):
        self.game.undo()
        self.changed()

    def seat_limit(self):
        """说书人在开局设置里选的人数；没选过就是上限 15。"""
        return self._meta.get("seats") or MAX_SEATS

    def new_game(self):
        self._gid = db.next_game(self.id)  # 旧局事件留在库里
        self.save_meta({**DEFAULT_META, **({"seats": self._meta["seats"]} if self._meta.get("seats") else {})})  # 人数沿用
        self.game = Game([], db.EventStore(self.id, self._gid))
        self.requests, self.rec_count = [], 0
        self.changed()

    # ---------------- 座位（玩家自己占座） ----------------
    def join(self, seat, name):
        if self.game.state.phase != "setup":  # 开局后空座位也有身份：自己占座 = 能偷看别人的身份
            raise RuleError("游戏已经开始：请向说书人要你座位的链接")
        if not (isinstance(seat, int) and not isinstance(seat, bool) and 1 <= seat <= MAX_SEATS):
            raise RuleError(f"座位号需在 1–{MAX_SEATS}")
        if seat > self.seat_limit():
            raise RuleError(f"这一局只有 {self.seat_limit()} 个座位")
        if not isinstance(name, str):
            raise RuleError("请填写昵称")
        name = (name or "").strip()[:16]
        if not name:
            raise RuleError("请填写昵称")
        nonce = secrets.token_hex(4)
        if seat in self.lobby or not db.add_seat(self.id, seat, name, nonce):  # 主键冲突 = 被别人抢先
            raise RuleError("这个座位已经有人了")
        self.lobby[seat] = {"name": name, "nonce": nonce}
        return self.seat_token(seat)

    def leave(self, seat):
        if self.game.state.phase != "setup":
            raise RuleError("游戏已经开始，不能换座；请联系说书人")
        self.kick(seat)

    def kick(self, seat):
        db.remove_seat(self.id, seat)
        self.lobby.pop(seat, None)

    # ---------------- 玩家操作 ----------------
    def step_key(self):
        """夜里当前这一步的标识：步骤推进或撤销都会变。"""
        st = self.game.state
        return (self._gid, st.day, len(st.queue)) if st.phase == "night" and st.queue else None

    def wake_now(self):
        """说书人确认上一位已闭眼，唤醒当前这一步的人。"""
        if not self.step_key():
            raise RuleError("现在没有要唤醒的人")
        self.woken, self.woken_seats = self.step_key(), self.wake_seats()

    def wake_seats(self):
        """当前这一步要睁眼的座位（不看说书人有没有唤醒）。"""
        st = self.game.state
        return [s for s in st.seats if self.wake(s, gate=False)] if st.phase == "night" else []

    def wake(self, seat, gate=True):
        """这个座位此刻在夜里要做什么（None = 闭眼）。只描述他自己的步骤，不泄露别人的。
        gate：说书人确认上一位已闭眼、点了“唤醒”之后（woken == 当前步骤）才睁眼，免得上一位还没闭眼下一位手机就亮了。"""
        st = self.game.state
        if st.phase != "night" or seat not in st.roles:
            return None
        if gate and self.woken != self.step_key():
            return None
        p = st.queue[0]
        mine = self.proposals.get(seat)
        if p["seat"] is None and p["kind"] == "ack":  # 爪牙 / 恶魔互认：相关的人一起醒
            want = "minion" if p["role"] == "minion_info" else "demon"
            return {"kind": "ack", "role": p["role"], "done": bool(mine)} if team(st.roles[seat]) == want else None
        if p["seat"] != seat:
            return None
        if p["kind"] == "target":
            return {"kind": "target", "role": p["role"], "count": p["count"],
                    "not_self": bool(ROLES[p["role"]].get("not_self")), "picked": (mine or {}).get("targets")}
        if p["kind"] == "info":
            return {"kind": "wait", "role": p["role"]}
        if p["kind"] == "ack":
            note = p.get("note") or ("你成为了小恶魔" if p["role"] == "scarlet_woman" else None)  # 白天接任的红唇女郎
            out = {"kind": "ack", "role": p["role"], "note": note, "done": bool(mine)}
            if p["role"] == "spy":  # 间谍看魔典：线上直接把魔典给他看
                out["grimoire"] = {"roles": st.roles, "drunk_as": st.drunk_as, "red_herring": st.red_herring,
                                   "poisoned": next((s for s in st.seats if st.poisoned(s)), None), "bluffs": st.bluffs}
            return out
        return None

    def _request_ok(self, st, r):
        if st.phase != "day" or r["seat"] not in st.alive:
            return False
        if r["type"] == "nominate":
            return not st.day_closed and r["seat"] not in st.nominators and r["target"] not in st.nominees
        return True

    def act(self, seat, body):
        st = self.game.state
        kind = body.get("type")
        if kind in ("target", "ack"):
            w = self.wake(seat)
            if not w or (kind == "target") != (w["kind"] == "target") or w["kind"] == "wait":
                raise RuleError("现在不是你的回合")
            if kind == "ack":
                self.proposals[seat] = {"ack": True}
                return
            tg = body.get("targets")
            if not (isinstance(tg, list) and len(tg) == w["count"] and len(set(tg)) == len(tg)
                    and all(isinstance(x, int) and 1 <= x <= st.n for x in tg)):
                raise RuleError(f"需要选 {w['count']} 名不同的玩家")
            if w["not_self"] and seat in tg:
                raise RuleError("不能选自己")
            self.proposals[seat] = {"targets": tg}
            return
        if kind in ("nominate", "slayer"):
            tg = body.get("target")
            if st.phase != "day":
                raise RuleError("现在不是白天")
            if not (isinstance(tg, int) and 1 <= tg <= st.n):
                raise RuleError("目标座位不合法")
            if seat not in st.alive:
                raise RuleError("死亡玩家不能" + ("提名" if kind == "nominate" else "开枪"))
            if any(r["seat"] == seat and r["type"] == kind for r in self.requests):
                raise RuleError("你已经提交过申请，等说书人处理")
            r = {"id": secrets.token_hex(4), "seat": seat, "type": kind, "target": tg}
            if kind == "nominate":
                if st.day_closed:
                    raise RuleError("今天已经处决过人，提名结束")
                if seat in st.nominators:
                    raise RuleError("你今天已经提名过")
                if tg in st.nominees:
                    raise RuleError("这名玩家今天已经被提名过")
            self.requests.append(r)
            return
        if kind == "cancel":
            self.requests = [r for r in self.requests if r["seat"] != seat]
            return
        if kind == "hand":
            v = self.vote
            if not v:
                raise RuleError("现在没有在投票")
            if seat not in st.alive and seat not in st.ghost:
                raise RuleError("你的死者票已经用掉了" if seat in st.roles else "你不在这一局里")
            if self.locked(seat):
                raise RuleError("时钟已经走过你，不能再改")
            (v["hands"].add if body.get("up") else v["hands"].discard)(seat)
            return
        raise RuleError("未知操作")

    # ---------------- 时钟投票 ----------------
    def locked(self, seat):
        v = self.vote
        if not v or v["started_at"] is None:
            return False
        return time.time() >= v["started_at"] + (v["order"].index(seat) + 1) * v["interval"]

    def start_vote(self, interval):
        st = self.game.state
        if not self.vote or st.current is None:
            raise RuleError("没有待投票的提名")
        if self.vote["started_at"] is not None:
            raise RuleError("投票已经开始")
        self.vote["interval"] = min(5.0, max(0.05, float(interval or 1.0)))
        self.vote["started_at"] = time.time()
        return self.vote

    def finish_vote(self, v):
        """时钟走完：按举手结果写入投票事件。返回是否写入（投票被取消 / 撤销则不写）。"""
        st = self.game.state
        if self.vote is not v or st.current != v["target"]:
            return False
        voters = [s for s in v["order"] if s in v["hands"] and (s in st.alive or s in st.ghost)]
        for b in list(voters):  # 管家：主人没举手，他的手不算
            if st.roles[b] == "butler" and st.works(b) and st.master.get(b) not in voters:
                voters.remove(b)
        self.apply({"t": "vote", "target": v["target"], "voters": voters, "clock": True})
        return True

    def vote_public(self):
        v = self.vote
        if not v:
            return None
        return {"target": v["target"], "order": v["order"], "interval": v["interval"], "started_at": v["started_at"],
                "hands": sorted(v["hands"])}

    # ---------------- 视图 ----------------
    def st_payload(self, host):
        st = self.game.state
        base = {"room": self.id, "gid": self.gid(), "phase": st.phase, "events": self.game.events, "meta": self.meta(), "host": host,
                "st_token": self.st_token(), "lobby": {s: x["name"] for s, x in self.lobby.items()},
                "join": f"/#/r/{self.id}"}
        if st.phase == "setup":
            return base
        poisoned = next((s for s in st.seats if st.poisoned(s)), None)
        return {**base, "day": st.day, "n": st.n, "names": st.names, "roles": st.roles, "drunk_as": st.drunk_as,
                "red_herring": st.red_herring, "bluffs": st.bluffs, "alive": sorted(st.alive), "ghost": sorted(st.ghost),
                "deaths": st.deaths, "poisoned": poisoned, "protected": getattr(st, "protected", None),
                "master": st.master, "infos": st.infos, "claims": st.claims,
                "reports": [{"seat": s, "night": k, "role": r, "info": v} for (s, k), (r, v) in st.reports.items()],
                "pending": self.pending_detail(), "winner": st.winner, "win_reason": st.win_reason,
                "nominators": sorted(getattr(st, "nominators", [])), "nominees": sorted(getattr(st, "nominees", [])),
                "votes": getattr(st, "votes", {}), "current": getattr(st, "current", None),
                "day_closed": getattr(st, "day_closed", False), "executed": st.executed,
                "slayer_used": st.slayer_used, "virgin_used": st.virgin_used, "demon": rec.demon_seat(st),
                "links": {s: f"/#/r/{self.id}/p/{s}?k={self.seat_token(s)}" for s in st.seats}, "public": st.public,
                "proposals": self.proposals, "requests": self.requests, "vote": self.vote_public(),
                "vote_log": st.vote_log, "online": sorted(self.online_seats()), "rec_left": max(0, REC_LIMIT - self.rec_count),
                **({"recs": self.recs()} if st.phase == "over" else {})}

    def pending_detail(self):
        st = self.game.state
        p = st.pending()
        if p["kind"] == "target":
            p["not_self"] = bool(ROLES[p["role"]].get("not_self"))
        if p["kind"] == "info":
            p["sober"] = st.works(p["seat"])
            p["info_kind"] = ROLES[p["role"]]["info"]
            p["picks"] = st.picks.get((p["seat"], st.day))
            if ROLES[p["role"]].get("category"):
                p["category"] = BY_TEAM[ROLES[p["role"]]["category"]]
            opts = st.info_options(p["role"], p["seat"])
            p["options_count"] = len(opts)
            if len(opts) <= 60:
                p["options"] = opts
        p["wakes"] = self.wake_seats()
        p["woken"] = bool(p["wakes"]) and self.woken == self.step_key()
        return p

    def player_view(self, seat):
        st = self.game.state
        me = self.lobby.get(seat, {}).get("name")
        if st.phase == "setup":
            return {"room": self.id, "seat": seat, "name": me, "phase": "setup",
                    "lobby": {s: x["name"] for s, x in self.lobby.items()}}
        if seat > st.n:
            return {"room": self.id, "seat": seat, "name": me, "phase": "bench", "n": st.n}
        role = st.acting(seat)  # 酒鬼看到的是他以为的镇民
        out = {"room": self.id, "gid": self.gid(), "seat": seat, "name": st.names[seat - 1], "n": st.n, "phase": st.phase, "day": st.day,
               "role": role, "team": team(role), "evil": is_evil(st.roles[seat]),
               "seats": [{"seat": s, "name": st.names[s - 1], "alive": s in st.alive, "ghost_vote": s in st.ghost}
                         for s in st.seats],
               "infos": [{"night": i["night"], "role": i["role"], "info": i["info"]} for i in st.infos if i["seat"] == seat],
               "winner": st.winner, "win_reason": st.win_reason, "wake": self.wake(seat),
               "public": st.public, "vote_log": st.vote_log}
        if st.phase == "day":
            out.update(nominators=sorted(st.nominators), nominees=sorted(st.nominees), current=st.current,
                       votes=st.votes, day_closed=st.day_closed, vote=self.vote_public(),
                       my_requests=[r for r in self.requests if r["seat"] == seat],
                       locked=self.locked(seat) if self.vote else False)
        if is_evil(st.roles[seat]) and st.n >= 7:  # 首夜邪恶互认（7 人及以上）
            out["demon"] = [s for s in st.seats if st.roles[s] == "imp"]
            out["minions"] = [s for s in st.seats if team(st.roles[s]) == "minion"]
            if st.roles[seat] == "imp":
                out["bluffs"] = st.bluffs
        if st.phase == "over":  # 游戏结束才公开魔典和全部记录
            out["reveal"] = {s: st.roles[s] for s in st.seats}
            out["drunk_as"] = st.drunk_as
            out["history"] = self.game.events
        return out

    def gid(self):
        """第几局：前端用来判断是不是新发的身份。"""
        return self._gid

    def online_seats(self):
        return {who for who, _ in self.sockets.values() if who != "st"}

    # ---------------- 推送 ----------------
    async def broadcast(self, host):
        """把每个连接各自能看到的视图推过去；内容没变就不发（避免玩家从推送次数推断夜里进行到哪一步）。"""
        for ws, slot in list(self.sockets.items()):
            who = slot[0]
            view = self.st_payload(host) if who == "st" else self.player_view(who)
            body = json.dumps(view, ensure_ascii=False, default=list)
            if body == slot[1]:
                continue
            slot[1] = body
            try:
                await ws.send_text(f'{{"now":{time.time()},"view":{body}}}')
            except Exception:  # noqa: BLE001 —— 断开的连接直接丢掉
                self.sockets.pop(ws, None)


# ---------------- 房间表 ----------------
ROOMS = {}  # 已载入内存的房间（有人访问时从库里读出、重放）
_load_lock = threading.Lock()  # 同步接口跑在线程池里：防止两个请求同时载入同一个房间、各持一份


def get(rid):
    rid = (rid or "").upper()
    if not ID_RE.match(rid):
        return None
    if rid in ROOMS:
        return ROOMS[rid]
    with _load_lock:
        if rid not in ROOMS:
            row = db.get_room(rid)
            if not row:
                return None
            ROOMS[rid] = Room(row)
    return ROOMS[rid]


def _cleanup():
    """删掉很久没动静的房间（内存里还有连接的不删）。"""
    for rid in db.expired_rooms(ROOM_TTL_DAYS):
        r = ROOMS.get(rid)
        if r and r.sockets:
            continue
        ROOMS.pop(rid, None)
        db.delete_room(rid)


def create():
    _cleanup()
    if db.count_rooms() >= MAX_ROOMS:
        raise RuleError("房间数已达上限，请稍后再试")
    while True:
        rid = "".join(secrets.choice(ID_CHARS) for _ in range(6))
        if not db.get_room(rid):
            break
    db.create_room(rid, secrets.token_hex(16), secrets.token_hex(16), DEFAULT_META)
    return get(rid)


async def vote_timer(room, v, host):
    """时钟投票：走完一圈后结算。期间投票被取消或撤销则什么也不做。"""
    await asyncio.sleep(len(v["order"]) * v["interval"] + 0.3)
    try:
        if room.finish_vote(v):
            await room.broadcast(host)
    except Exception:  # noqa: BLE001 —— 结算失败（规则不允许 / 数据库写不进）：回到“还没开始计票”，说书人可以重来或手动计票
        log.exception("时钟投票结算失败 room=%s", room.id)
        if room.vote is v:
            room.vote = None
            room.changed()
        await room.broadcast(host)
