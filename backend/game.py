"""对局引擎：事件日志 → 状态（纯内存无状态重放）。

- 只存事件序列；当前状态由依次重放事件推导，撤销 = 删掉最后一个事件再重放。
- 每个事件先做规则校验，非法则抛 RuleError，状态不变。
- 夜晚是一个步骤队列，State.pending() 告诉界面下一步要说书人做什么；白天事件自由发生。
- 规则写明“由说书人决定”的地方（镇长替死、传位、隐士/间谍登记）由事件字段或 choose 步骤给出。

事件格式（t = 类型）：
  setup    {roles:[...], names?, drunk_as?, red_herring?, bluffs?}
  step     夜晚当前步骤：ack {} / target {targets:[...]} / info {info:{...}} / choose {choice:seat}
  nominate {by, target, spy_as_townsfolk?}     提名（贞洁者自动结算）
  vote     {target, voters:[...]}              对当前提名投票
  slayer   {by, target, recluse_as_demon?}     白天公开开枪
  end_day  {}                                  结算处决，进入下一夜
"""
import copy
import math
from itertools import product

from roles import BY_TEAM, COMPOSITION, FIRST_NIGHT, OTHER_NIGHTS, ROLES, TEAMS, evil_opts, is_evil, regs, team


class RuleError(ValueError):
    pass


def need(cond, msg):
    if not cond:
        raise RuleError(msg)


def is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)  # Python 里 True 也是 int


class State:
    def __init__(self):
        self.phase, self.day = "setup", 0  # phase: setup / night / day / over；day = 第几夜（及其后的白天）
        self.queue = []
        self.winner = self.win_reason = None

    # ---------------- 查询 ----------------
    @property
    def seats(self):
        return range(1, self.n + 1)

    def acting(self, s):
        """这个座位按哪个角色被唤醒（酒鬼按他以为的镇民）。"""
        return self.drunk_as if self.roles[s] == "drunk" else self.roles[s]

    def poisoned(self, s):
        return s == self.poison and any(self.roles[p] == "poisoner" for p in self.alive)

    def works(self, s):
        """清醒且健康：技能真正生效。"""
        return self.roles[s] != "drunk" and not self.poisoned(s)

    def living_neighbors(self, s):
        return living_neighbors(s, self.alive, self.n)

    def pending(self):
        """界面下一步该做什么。"""
        if self.phase == "night":
            return dict(self.queue[0])
        if self.phase == "day":
            return {"kind": "day", "open_vote": self.current, "closed": self.day_closed}
        return {"kind": self.phase, "winner": self.winner, "reason": self.win_reason}

    def pending_detail(self):
        """附带前端渲染所需的合法选项与上下文。"""
        p = self.pending()
        if p["kind"] == "target":
            p["not_self"] = bool(ROLES[p["role"]].get("not_self"))
        if p["kind"] == "info":
            p["sober"] = self.works(p["seat"])
            p["info_kind"] = ROLES[p["role"]]["info"]
            p["picks"] = self.picks.get((p["seat"], self.day))
            if ROLES[p["role"]].get("category"):
                p["category"] = BY_TEAM[ROLES[p["role"]]["category"]]
            opts = self.info_options(p["role"], p["seat"])
            p["options_count"] = len(opts)
            if len(opts) <= 60:
                p["options"] = opts
        return p

    # ---------------- 事件分发 ----------------
    def apply(self, ev):
        need(isinstance(ev, dict), "事件必须是对象")
        t = ev.get("t")
        need(t in ("setup", "step", "nominate", "vote", "slayer", "end_day"), f"未知事件 {t}")
        need(self.phase != "over", "游戏已结束")
        need((t == "setup") == (self.phase == "setup"), "先完成开局设置" if self.phase == "setup" else "已经开局")
        need(t != "step" or self.phase == "night", "现在不是夜晚")
        need(t in ("setup", "step") or self.phase == "day", "现在不是白天")
        getattr(self, "_" + t)(ev)

    def seat(self, x, what="座位"):
        need(is_int(x) and 1 <= x <= self.n, f"{what}号不合法：{x}")
        return x

    # ---------------- 开局 ----------------
    def _setup(self, ev):
        roles = ev.get("roles") or []
        need(isinstance(roles, list) and len(roles) in COMPOSITION, "人数需在 5–15 之间")
        n = len(roles)
        need(all(isinstance(r, str) and r in ROLES for r in roles), "有未知角色")
        need(len(set(roles)) == n, "角色不能重复")
        T, O, M, D = COMPOSITION[n]
        if "baron" in roles:
            T, O = T - 2, O + 2
        got = [sum(team(r) == t for r in roles) for t in TEAMS]
        need(got == [T, O, M, D], f"{n} 人局应为 镇民{T}/外来者{O}/爪牙{M}/恶魔{D}，现在是 {got}")
        self.n = n
        self.roles = dict(enumerate(roles, 1))
        self.names = ev.get("names") or [f"{i}号" for i in self.seats]
        need(isinstance(self.names, list) and len(self.names) == n, "名字数量与人数不符")
        need(all(isinstance(x, str) and 0 < len(x.strip()) <= 16 for x in self.names), "名字需为 1–16 个字")
        self.names = [x.strip() for x in self.names]

        self.drunk_as = ev.get("drunk_as")
        if "drunk" in roles:
            need(isinstance(self.drunk_as, str) and self.drunk_as in BY_TEAM["townsfolk"] and self.drunk_as not in roles,
                 "酒鬼要以为自己是一个不在场的镇民")
        else:
            need(self.drunk_as is None, "场上没有酒鬼")
        self.red_herring = ev.get("red_herring")
        if any(self.acting(s) == "fortune_teller" for s in self.seats):
            need(is_int(self.red_herring) and self.red_herring in self.seats and not is_evil(self.roles[self.red_herring]),
                 "占卜师在场时要指定一名好人作为红鲱鱼")
        else:
            need(self.red_herring is None, "没有占卜师，不需要红鲱鱼")
        self.bluffs = ev.get("bluffs") or []
        need(isinstance(self.bluffs, list) and len(self.bluffs) <= 3 and len(set(map(str, self.bluffs))) == len(self.bluffs)
             and all(isinstance(b, str) and b in ROLES and not is_evil(b) and b not in roles for b in self.bluffs),
             "恶魔伪装须是至多 3 个不在场的好人角色")

        self.alive, self.ghost = set(self.seats), set()  # ghost = 还没用掉死者票的死者
        self.deaths = []  # (座位, 阶段, 第几天, 原因)
        self.infos = []  # 发出的夜间信息
        self.picks = {}  # (座位, 夜) -> 占卜师/守鸦人选的人
        self.master = {}  # 管家 -> 主人
        self.poison = self.became_demon = self.executed = self.executed_role = None
        self.slayer_used = self.virgin_used = False
        self._start_night()

    # ---------------- 夜晚 ----------------
    def _start_night(self):
        self.phase, self.day = "night", self.day + 1
        self.poison = self.protected = None
        self.killed = set()
        self.queue = []
        for key in FIRST_NIGHT if self.day == 1 else OTHER_NIGHTS:
            if key not in ROLES:  # 爪牙 / 恶魔互认
                if self.n >= 7:
                    self.queue.append({"kind": "ack", "role": key, "seat": None})
            elif ROLES[key]["when"] == "became_demon":
                if self.became_demon:
                    self.queue.append({"kind": "ack", "role": key, "seat": self.became_demon})
                    self.became_demon = None
            else:
                for s in self.seats:
                    if self.acting(s) == key:
                        d = ROLES[key]
                        kind = "target" if d["act"] else "info" if d["info"] else "ack"
                        self.queue.append({"kind": kind, "role": key, "seat": s, "count": d["act"]})
        self._advance()

    def _active(self, st):
        s, when = st["seat"], ROLES.get(st["role"], {}).get("when")
        if s is None or st["kind"] == "choose":
            return True
        if when == "killed":
            return s in self.killed
        if when == "executed" and self.executed is None:
            return False
        return s in self.alive

    def _advance(self):
        while self.queue and not self._active(self.queue[0]):
            self.queue.pop(0)
        if self.phase == "night" and not self.queue:
            self._start_day()

    def _step(self, ev):
        st = self.queue.pop(0)
        kind, role, s = st["kind"], st["role"], st["seat"]
        if kind == "target":
            tg = ev.get("targets")
            need(isinstance(tg, list) and len(tg) == st["count"], f"需要选 {st['count']} 名不同的玩家")
            for x in tg:
                self.seat(x, "目标")
            need(len(set(tg)) == len(tg), f"需要选 {st['count']} 名不同的玩家")
            need(not (ROLES[role].get("not_self") and s in tg), "不能选自己")
            self._target(role, s, tg)
            if ROLES[role]["info"]:  # 占卜师 / 守鸦人：选完人再给信息
                self.queue.insert(0, {"kind": "info", "role": role, "seat": s, "count": 0})
        elif kind == "info":
            v = ev.get("info")
            need(isinstance(v, dict), "信息必须是对象")
            if role == "fortune_teller":
                v = {**v, "players": self.picks[(s, self.day)]}
            elif role == "ravenkeeper":
                v = {**v, "player": self.picks[(s, self.day)]}
            self.check_info(role, s, v)
            self.infos.append({"seat": s, "night": self.day, "role": role, "info": v})
        elif kind == "choose":
            c = ev.get("choice")
            need(c in st["options"], f"只能从 {st['options']} 中选")
            if role == "mayor":
                self._die(c, "demon")
            else:  # 自刀传位
                self.roles[c] = "imp"
                self.queue.insert(0, {"kind": "ack", "role": "imp", "seat": c, "note": "你成为了小恶魔"})
                self._check_win()
        if self.phase == "night":
            self._advance()

    def _target(self, role, s, tg):
        works = self.works(s)
        if role == "poisoner":
            self.poison = tg[0]
        elif role == "monk" and works:
            self.protected = tg[0]
        elif role == "butler":
            self.master[s] = tg[0]
        elif role in ("fortune_teller", "ravenkeeper"):
            self.picks[(s, self.day)] = tg if role == "fortune_teller" else tg[0]
        elif role == "imp" and works:
            self._demon_kill(s, tg[0])

    def _safe_from_demon(self, t):
        r = self.roles[t]
        return t == self.protected or (r == "soldier" and self.works(t))

    def _demon_kill(self, imp, t):
        if t == imp:
            self._die(t, "starpass")
        elif t in self.alive and not self._safe_from_demon(t):
            if self.roles[t] == "mayor" and self.works(t):
                opts = sorted(x for x in self.alive if x == t or not self._safe_from_demon(x))
                self.queue.insert(0, {"kind": "choose", "role": "mayor", "seat": t, "options": opts,
                                      "note": "镇长被刀：选择实际死亡的玩家（选镇长本人 = 不替死）"})
            else:
                self._die(t, "demon")

    # ---------------- 死亡与胜负 ----------------
    def _die(self, s, cause):
        if s not in self.alive:
            return
        self.alive.discard(s)
        self.ghost.add(s)
        self.deaths.append((s, self.phase, self.day, cause))
        if self.phase == "night" and cause == "demon":
            self.killed.add(s)
        if self.roles[s] == "imp":
            self._demon_died(cause)
        self._check_win()

    def _demon_died(self, cause):
        sw = [x for x in self.alive if self.roles[x] == "scarlet_woman" and self.works(x)]
        if sw and len(self.alive) + 1 >= 5:
            self.roles[sw[0]] = "imp"
            if self.phase == "night":
                self.queue.insert(0, {"kind": "ack", "role": "scarlet_woman", "seat": sw[0], "note": "你成为了小恶魔"})
            else:
                self.became_demon = sw[0]
            return
        minions = sorted(x for x in self.alive if team(self.roles[x]) == "minion")
        if cause == "starpass" and minions:
            self.queue.insert(0, {"kind": "choose", "role": "imp", "seat": None, "options": minions,
                                  "note": "小恶魔自刀：选择一名存活爪牙成为新的小恶魔"})
            return
        self._win("good", "恶魔死亡")

    def _check_win(self):
        if self.phase != "over" and len(self.alive) <= 2 and any(self.roles[x] == "imp" for x in self.alive):
            self._win("evil", "只剩两名存活玩家")

    def _win(self, side, reason):
        self.phase, self.winner, self.win_reason, self.queue = "over", side, reason, []

    # ---------------- 白天 ----------------
    def _start_day(self):
        self.phase = "day"
        self.nominators, self.nominees, self.votes = set(), set(), {}
        self.current, self.day_closed = None, False
        self.executed = self.executed_role = None

    def _nominate(self, ev):
        by, tg = self.seat(ev.get("by"), "提名者"), self.seat(ev.get("target"), "被提名者")
        need(not self.day_closed, "今天已经有人被处决，提名结束")
        need(self.current is None, f"{self.current} 号的提名还没投票")
        need(by in self.alive, "死亡玩家不能提名")
        need(by not in self.nominators, "每人每天只能提名一次")
        need(tg not in self.nominees, "每人每天只能被提名一次")
        self.nominators.add(by)
        self.nominees.add(tg)
        self.current = tg
        if tg in self.alive and self.roles[tg] == "virgin" and not self.virgin_used:  # 死亡玩家失去能力
            self.virgin_used = True
            townsfolk = team(self.roles[by]) == "townsfolk"
            if self.roles[by] == "spy":
                townsfolk = ev.get("spy_as_townsfolk")
                need(isinstance(townsfolk, bool), "需要说书人决定：间谍此时是否登记为镇民")
            if self.works(tg) and townsfolk:
                self.current = None
                return self._execute(by)

    def _vote(self, ev):
        need(ev.get("target") == self.current and self.current is not None, "没有对应的待投票提名")
        voters = ev.get("voters")
        need(isinstance(voters, list), "投票者列表不合法")
        for v in voters:
            self.seat(v, "投票者")
            need(v in self.alive or v in self.ghost, f"{v} 号已经用掉了死者票")
        need(len(set(voters)) == len(voters), "投票者列表不合法")
        for b in voters:
            if b in self.alive and self.roles[b] == "butler" and self.works(b):  # 死管家失去能力，投死者票不受主人限制
                need(self.master.get(b) in voters, f"管家 {b} 号的主人没投票，管家不能投")
        self.ghost -= set(voters)
        self.votes[self.current] = len(voters)
        self.current = None

    def _slayer(self, ev):
        by, tg = self.seat(ev.get("by"), "开枪者"), self.seat(ev.get("target"), "目标")
        need(by in self.alive, "死亡玩家不能开枪")
        died = False
        if self.roles[by] == "slayer" and not self.slayer_used:  # 谁都可以公开“开枪”，不是真猎手就什么也不发生
            self.slayer_used = True
            demon = self.roles[tg] == "imp"
            if self.roles[tg] == "recluse":
                demon = ev.get("recluse_as_demon")
                need(isinstance(demon, bool), "需要说书人决定：隐士此时是否登记为恶魔")
            died = self.works(by) and demon and tg in self.alive
        if died:
            self._die(tg, "slayer")

    def _end_day(self, ev):
        if not self.day_closed and self.votes:
            top = max(self.votes.values())
            leaders = [t for t, v in self.votes.items() if v == top]
            if len(leaders) == 1 and top >= math.ceil(len(self.alive) / 2):
                self._execute(leaders[0])
        if self.phase == "over":
            return
        if self.executed is None and len(self.alive) == 3 and any(
                self.roles[x] == "mayor" and self.works(x) for x in self.alive):
            return self._win("good", "镇长：三人存活且无人处决")
        self._start_night()

    def _execute(self, s):
        was_alive = s in self.alive
        self.executed, self.executed_role, self.day_closed = s, self.roles[s], True
        saint = was_alive and self.roles[s] == "saint" and self.works(s)  # 鞭尸死圣徒不触发能力
        self._die(s, "execution")
        if saint and self.phase != "over":
            self._win("evil", "圣徒被处决")

    def info_options(self, role, s):
        """当前这一步该座位所有合法信息（清醒者只剩真信息）。"""
        picks = self.picks.get((s, self.day))
        out = []
        for v in info_values(role, s, self.n, picks):
            try:
                self.check_info(role, s, v)
                out.append(v)
            except RuleError:
                pass
        return out

    def check_info(self, role, s, v):
        info_format(role, s, v, self.n)
        if self.works(s):
            need(info_true(role, s, v, self.roles, self.alive, self.n, self.red_herring, self.executed_role),
                 "该玩家清醒，信息必须为真，但这条信息是假的")


# ---------------- 信息：格式 + 真值 ----------------
def info_format(role, s, v, n):
    """格式合法性；不合法抛 RuleError。占卜师 v 含 players，守鸦人 v 含 player。"""
    need(isinstance(v, dict), "信息必须是对象")
    kind, seats = ROLES[role]["info"], range(1, n + 1)
    if kind == "pair":
        if not (role == "librarian" and v.get("none") is True):
            p, r = v.get("players"), v.get("role")
            need(isinstance(p, list) and len(p) == 2 and all(is_int(x) and x in seats and x != s for x in p)
                 and p[0] != p[1], "需要两名不同的其他玩家")
            need(r in BY_TEAM[ROLES[role]["category"]], f"角色 {r} 不属于该类别")
    elif kind == "number":
        hi = 2 if role == "empath" else n // 2
        need(is_int(v.get("number")) and 0 <= v["number"] <= hi, f"数字必须在 0–{hi}")
    elif kind == "ft":
        p = v.get("players")
        need(isinstance(p, list) and len(p) == 2 and all(is_int(x) and x in seats for x in p) and p[0] != p[1],
             "占卜师要选两名不同的玩家")
        need(isinstance(v.get("yes"), bool), "占卜师信息是 是/否")
    elif kind == "role":
        need(v.get("role") in ROLES, "不是合法角色")
        need(role != "ravenkeeper" or (is_int(v.get("player")) and v["player"] in seats), "守鸦人要选一名玩家")
    else:
        raise RuleError(f"{role} 没有夜间信息")


def sanitize_info(role, s, v, n):
    """校验并仅保留该角色信息格式的白名单字段，剔除任意附加键。"""
    info_format(role, s, v, n)
    kind = ROLES[role]["info"]
    if kind == "pair":
        if role == "librarian" and v.get("none") is True:
            return {"none": True}
        return {"players": [v["players"][0], v["players"][1]], "role": v["role"]}
    if kind == "number":
        return {"number": v["number"]}
    if kind == "ft":
        return {"players": [v["players"][0], v["players"][1]], "yes": v["yes"]}
    return {"role": v["role"], **({"player": v["player"]} if role == "ravenkeeper" else {})}


def info_values(role, s, n, picks=None):
    """某信息位所有格式合法的信息（占卜师 / 守鸦人带上已选的人）。"""
    kind, others = ROLES[role]["info"], [x for x in range(1, n + 1) if x != s]
    if kind == "pair":
        vs = [{"players": [a, b], "role": r} for i, a in enumerate(others) for b in others[i + 1:]
              for r in BY_TEAM[ROLES[role]["category"]]]
        return vs + ([{"none": True}] if role == "librarian" else [])
    if kind == "number":
        return [{"number": x} for x in range((2 if role == "empath" else n // 2) + 1)]
    if kind == "ft":
        return [{"players": list(picks), "yes": y} for y in (True, False)]
    return [{"role": r, **({"player": picks} if role == "ravenkeeper" else {})} for r in ROLES]


def living_neighbors(s, alive, n):
    out = []
    for step in (1, -1):
        x = s
        while (x := (x - 1 + step) % n + 1) != s:
            if x in alive:
                out.append(x)
                break
    return out


def count_opts(roles, seats=(), pairs=None):
    """邪恶计数的所有可能值（隐士/间谍可两种登记）。"""
    inv = sorted(set(seats) | {x for p in (pairs or []) for x in p})
    res = set()
    for combo in product(*(evil_opts(roles[x]) for x in inv)):
        ev = dict(zip(inv, combo))
        res.add(sum(ev[a] and ev[b] for a, b in pairs) if pairs else sum(ev[x] for x in seats))
    return res


def info_true(role, s, v, roles, alive, n, red_herring, executed_role):
    """在给定世界下这条信息能否为真。"""
    kind = ROLES[role]["info"]
    if kind == "pair":
        if v.get("none") is True:
            return not any(team(r) == "outsider" for r in roles.values())
        return any(v["role"] in regs(roles[p]) for p in v["players"])
    if role == "chef":
        return v["number"] in count_opts(roles, pairs=[(i, i % n + 1) for i in range(1, n + 1)])
    if role == "empath":
        return v["number"] in count_opts(roles, living_neighbors(s, alive, n))
    if role == "fortune_teller":
        if v["yes"]:
            return any(p == red_herring or "imp" in regs(roles[p]) for p in v["players"])
        return all(p != red_herring and roles[p] != "imp" for p in v["players"])
    if role == "undertaker":
        return executed_role is not None and v["role"] in regs(executed_role)
    if role == "ravenkeeper":
        return v["role"] in regs(roles[v["player"]])
    return False


def replay(events):
    need(isinstance(events, list) and len(events) <= 500, "事件列表不合法")
    st = State()
    for e in events:
        st.apply(e)
    return st


def state_payload(st, events):
    """序列化给前端魔典的完整状态。"""
    if st.phase == "setup":
        return {"phase": "setup", "events": events}
    poisoned = next((s for s in st.seats if st.poisoned(s)), None)
    return {
        "phase": st.phase,
        "day": st.day,
        "n": st.n,
        "names": st.names,
        "roles": st.roles,
        "drunk_as": st.drunk_as,
        "red_herring": st.red_herring,
        "bluffs": st.bluffs,
        "alive": sorted(st.alive),
        "ghost": sorted(st.ghost),
        "deaths": st.deaths,
        "poisoned": poisoned,
        "protected": getattr(st, "protected", None),
        "master": st.master,
        "infos": st.infos,
        "pending": st.pending_detail(),
        "winner": st.winner,
        "win_reason": st.win_reason,
        "nominators": sorted(getattr(st, "nominators", [])),
        "nominees": sorted(getattr(st, "nominees", [])),
        "votes": getattr(st, "votes", {}),
        "current": getattr(st, "current", None),
        "day_closed": getattr(st, "day_closed", False),
        "executed": st.executed,
        "slayer_used": st.slayer_used,
        "virgin_used": st.virgin_used,
        "demon": next((s for s in st.alive if st.roles[s] == "imp"), None),
        "events": events,
    }


class Game:
    """内存事件日志（单测和工具脚本使用）。"""

    def __init__(self, events=None):
        self.events = list(events or [])
        self.state = replay(self.events)

    def apply(self, ev):
        st = copy.deepcopy(self.state)
        st.apply(ev)
        self.state = st
        self.events.append(ev)

    def undo(self):
        need(self.events, "没有可撤销的操作")
        self.events.pop()
        self.state = replay(self.events)
