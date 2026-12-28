"""多剧本对局引擎：支持《暗流涌动》(tb) / 《黯月初升》(bmr) / 《梦殒春宵》(snv) 纯内存无状态重放。

- 只存事件序列；当前状态由依次重放事件推导，撤销 = 删掉最后一个事件再重放。
- 100% 向后兼容旧版 TB 事件（setup 中缺少 edition 时默认为 "tb"）。
- 确定性规则自动结算，复杂/疯狂/开放裁决点通过 choose 步骤、白天技能事件或 st_adjust 快捷处理，绝不卡局。
"""
import copy
import math
from itertools import product

from roles import (
    ALL_ROLES,
    BY_TEAM,
    CN,
    COMPOSITION,
    EDITIONS,
    ROLES,
    TEAMS,
    allowed_compositions,
    evil_opts,
    get_edition,
    is_demon,
    is_evil,
    regs,
    team,
)


class RuleError(ValueError):
    pass


def need(cond, msg):
    if not cond:
        raise RuleError(msg)


def is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


class State:
    def __init__(self):
        self.ed = "tb"
        self.phase, self.day = "setup", 0
        self.queue = []
        self.winner = self.win_reason = None

    # ---------------- 剧本与基础查询 ----------------
    @property
    def ed_data(self):
        return get_edition(self.ed)

    @property
    def ed_roles(self):
        return self.ed_data["roles"]

    @property
    def ed_teams(self):
        return self.ed_data["teams"]

    @property
    def seats(self):
        return range(1, self.n + 1)

    def seat_is_evil(self, s):
        return self.alignments.get(s, "evil" if is_evil(self.roles[s]) else "good") == "evil"

    def acting(self, s):
        """该座位按哪个角色唤醒（酒鬼按假镇民、哲学家按夺取角色；疯子走专属 lunatic 步骤）。"""
        r = self.roles[s]
        if r == "drunk" and self.drunk_as:
            return self.drunk_as
        if r == "philosopher" and self.philosopher_as:
            return self.philosopher_as
        return r

    def demon_seats(self, alive_only=True):
        """返回场上恶魔座位（含僵怖半死状态）。"""
        out = []
        for s in self.seats:
            if is_demon(self.roles[s]):
                if not alive_only or s in self.alive or (self.roles[s] == "zombuul" and self.zombuul_half_dead):
                    out.append(s)
        return out

    def _no_dashii_targets(self):
        """诺-达鲺左右最近的两名镇民（跳过非镇民）永久中毒。"""
        out = set()
        for d in self.seats:
            if self.roles[d] == "no_dashii" and d in self.alive and not self._base_drunk_or_poison(d):
                for step in (1, -1):
                    x = d
                    while (x := (x - 1 + step) % self.n + 1) != d:
                        if team(self.roles[x]) == "townsfolk":
                            out.add(x)
                            break
        return out

    def _base_drunk_or_poison(self, s):
        """基础醉毒（不含诺-达鲺递归）。"""
        if self.roles[s] in ("drunk", "lunatic"):
            return True
        if s == self.poison and any(self.roles[p] == "poisoner" and p in self.alive for p in self.seats):
            return True
        if s == self.pukka_poison and any(self.roles[p] == "pukka" and p in self.alive for p in self.seats):
            return True
        if s in self.manual_poison or s in self.manual_drunk:
            return True
        if s in self.night_drunk or s in self.perm_drunk or s in self.perm_poison:
            return True
        if self.courtier_target == s and self.day <= self.courtier_until_day:
            return True
        if self.minstrel_drunk_day == self.day and self.roles[s] != "minstrel":
            return True
        return False

    def poisoned(self, s):
        if s == self.poison and any(self.roles[p] == "poisoner" and p in self.alive for p in self.seats):
            return True
        if s == self.pukka_poison and any(self.roles[p] == "pukka" and p in self.alive for p in self.seats):
            return True
        if s in self.perm_poison or s in self.manual_poison:
            return True
        if s in self._no_dashii_targets():
            return True
        return False

    def drunk(self, s):
        if self.roles[s] in ("drunk", "lunatic"):
            return True
        if s in self.night_drunk or s in self.perm_drunk or s in self.manual_drunk:
            return True
        if self.courtier_target == s and self.day <= self.courtier_until_day:
            return True
        if self.minstrel_drunk_day == self.day and self.roles[s] != "minstrel":
            return True
        return False

    def works(self, s):
        """清醒且健康：技能真正生效。"""
        return not self.drunk(s) and not self.poisoned(s)

    def vortox_active(self):
        """涡流存活且健康时，所有镇民产生的信息必须为假。"""
        return any(self.roles[s] == "vortox" and s in self.alive and self.works(s) for s in self.seats)

    def living_neighbors(self, s):
        return living_neighbors(s, self.alive, self.n)

    def seat_distance(self, a, b):
        d = abs(a - b)
        return min(d, self.n - d)

    def pending(self):
        if self.phase == "night":
            p = dict(self.queue[0])
            if p.get("kind") == "choose" and p.get("role") in ("pit_hag_deaths", "gossip", "klutz_pick", "moonchild_pick"):
                p["options"] = [0, *sorted(self.alive)]
            return p
        if self.phase == "day":
            return {"kind": "day", "open_vote": self.current, "closed": self.day_closed}
        return {"kind": self.phase, "winner": self.winner, "reason": self.win_reason}

    def pending_detail(self):
        p = self.pending()
        if p["kind"] == "target":
            d = ALL_ROLES.get(p["role"], {})
            p["not_self"] = bool(d.get("not_self"))
            p["alive_only"] = bool(d.get("alive_only"))
            p["dead_only"] = bool(d.get("dead_only"))
            p["optional"] = bool(p.get("optional") or d.get("optional"))
            p["pick_role"] = p.get("pick_role") or d.get("pick_role")
            if p["pick_role"] == "good":
                p["role_choices"] = [*self.ed_teams["townsfolk"], *self.ed_teams["outsider"]]
            elif p["pick_role"] == "all":
                p["role_choices"] = list(self.ed_roles.keys())
        if p["kind"] == "info":
            p["sober"] = self.works(p["seat"])
            p["vortox"] = self.vortox_active() and team(self.roles[p["seat"]]) == "townsfolk"
            p["info_kind"] = p.get("info_kind") or ALL_ROLES[p["role"]]["info"]
            p["picks"] = self.picks.get((p["seat"], self.day))
            if ALL_ROLES[p["role"]].get("category"):
                p["category"] = self.ed_teams[ALL_ROLES[p["role"]]["category"]]
            opts = self.info_options(p["role"], p["seat"], info_kind=p["info_kind"])
            p["options_count"] = len(opts)
            if len(opts) <= 60:
                p["options"] = opts
        return p

    # ---------------- 事件分发 ----------------
    def apply(self, ev):
        need(isinstance(ev, dict), "事件必须是对象")
        t = ev.get("t")
        allowed = (
            "setup", "step", "nominate", "vote", "slayer", "end_day",
            "gossip", "moonchild", "juggler", "klutz", "savant", "artist", "st_adjust",
        )
        need(t in allowed, f"未知事件 {t}")
        if t == "st_adjust":
            need(self.phase != "setup", "请先开局")
            return self._st_adjust(ev)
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
        ed = ev.get("edition") or "tb"
        need(ed in EDITIONS, f"未知剧本：{ed}")
        self.ed = ed
        ed_roles = self.ed_roles
        ed_teams = self.ed_teams

        roles = ev.get("roles") or []
        need(isinstance(roles, list) and len(roles) in COMPOSITION, "人数需在 5–15 之间")
        n = len(roles)
        need(all(isinstance(r, str) and r in ed_roles for r in roles), "有未知角色或不属于该剧本")
        need(len(set(roles)) == n, "角色不能重复")

        got = tuple(sum(team(r) == t for r in roles) for t in TEAMS)
        valid_comps = allowed_compositions(n, roles, ed)
        if got not in valid_comps:
            desc = " 或 ".join(f"镇民{c[0]}/外来者{c[1]}/爪牙{c[2]}/恶魔{c[3]}" for c in valid_comps)
            raise RuleError(f"{n} 人局应为 {desc}，现在是 {list(got)}")

        self.n = n
        self.roles = dict(enumerate(roles, 1))
        self.init_roles = dict(self.roles)
        self.alignments = {s: ("evil" if is_evil(r) else "good") for s, r in self.roles.items()}
        self.names = ev.get("names") or [f"{i}号" for i in self.seats]
        need(isinstance(self.names, list) and len(self.names) == n, "名字数量与人数不符")
        need(all(isinstance(x, str) and 0 < len(x.strip()) <= 16 for x in self.names), "名字需为 1–16 个字")
        self.names = [x.strip() for x in self.names]

        # TB 专属开局字段
        self.drunk_as = ev.get("drunk_as")
        if "drunk" in roles:
            need(isinstance(self.drunk_as, str) and self.drunk_as in ed_teams["townsfolk"] and self.drunk_as not in roles,
                 "酒鬼要以为自己是一个不在场的镇民")
        else:
            need(self.drunk_as is None, "场上没有酒鬼")

        self.red_herring = ev.get("red_herring")
        if ed == "tb" and any(self.acting(s) == "fortune_teller" for s in self.seats):
            need(is_int(self.red_herring) and self.red_herring in self.seats and not is_evil(self.roles[self.red_herring]),
                 "占卜师在场时要指定一名好人作为干扰项（红鲱鱼）")
        else:
            need(self.red_herring is None, "没有占卜师，不需要干扰项")

        # BMR 疯子假恶魔（可选，不填默认取本场真恶魔）
        self.lunatic_as = ev.get("lunatic_as")
        if "lunatic" in roles:
            if not self.lunatic_as:
                self.lunatic_as = next((r for r in roles if is_demon(r)), ed_teams["demon"][0])
            need(isinstance(self.lunatic_as, str) and self.lunatic_as in ed_teams["demon"], "疯子须以为自己是本剧本的一名恶魔")
        else:
            self.lunatic_as = None

        # S&V 镜像双子的善良双子座位（不填则自动选第一个好人，填了则严格校验）
        self.evil_twin_good = ev.get("evil_twin_good")
        if "evil_twin" in roles:
            if self.evil_twin_good is None:
                self.evil_twin_good = next((s for s in self.seats if not is_evil(self.roles[s])), None)
            need(is_int(self.evil_twin_good) and self.evil_twin_good in self.seats and not is_evil(self.roles[self.evil_twin_good]),
                 "镜像双子在场时需指定一名善良玩家作为善良双子")
        else:
            self.evil_twin_good = None

        self.bluffs = ev.get("bluffs") or []
        need(isinstance(self.bluffs, list) and len(self.bluffs) <= 3 and len(set(map(str, self.bluffs))) == len(self.bluffs)
             and all(isinstance(b, str) and b in ed_roles and not is_evil(b) and b not in roles for b in self.bluffs),
             "恶魔伪装须是至多 3 个不在场的好人角色")

        # 通用运行时状态
        self.alive, self.ghost = set(self.seats), set()
        self.deaths = []
        self.infos = []
        self.picks = {}
        self.master = {}
        self.poison = self.became_demon = self.executed = self.executed_role = None
        self.slayer_used = self.virgin_used = False

        # BMR / S&V 扩展状态
        self.night_drunk = set()
        self.perm_drunk = set()
        self.perm_poison = set()
        self.manual_drunk = set()
        self.manual_poison = set()
        self.protected_set = set()
        self.madness = {}
        self.grandchild = None
        self.pukka_poison = None
        self.zombuul_half_dead = False
        self.po_charged = False
        self.fool_used = False
        self.courtier_used = False
        self.courtier_target = None
        self.courtier_until_day = 0
        self.professor_used = False
        self.assassin_used = False
        self.seamstress_used = False
        self.philosopher_used = False
        self.philosopher_as = None
        self.artist_used = False
        self.fang_gu_jumped = False
        self.dead_minions_active = set()
        self.exorcist_last = None
        self.da_last = None
        self.da_protected = None
        self.exorcised_demon = None
        self.minstrel_drunk_day = 0
        self.mastermind_target_day = None
        self.mastermind_used = False
        self.goon_triggered_tonight = False
        self.lunatic_picks = []
        self.shab_killed_last_night = []
        self.shab_killed_tonight = []
        self.day_deaths_count = 0
        self.day_outsider_died = False
        self.gossip_true_today = False
        self.gossip_statements = []
        self.moonchild_target = None
        self.moonchild_pending = None
        self.moonchild_used = False
        self.klutz_pending = None
        self.klutz_used = False
        self.witch_cursed = None
        self.juggler_guesses = []
        self.savant_done_today = False
        self.barber_died_flag = False
        self.sweetheart_died_flag = False
        self.demon_voted_today = False
        self.minion_nominated_today = False
        self.woke_tonight = set()
        self.malfunctioned_today = set()
        self.extra_notes = []

        # 博学者 10 大类断言引擎轻量历史追踪字段
        self.first_executed_seat = None
        self.first_executed_init_role = None
        self.had_alignment_change = False
        self.had_nonfatal_execution = False
        self.pit_hag_changed_tonight = False
        self.pit_hag_changed_last_night = False
        self.night_demon_targets = []
        self.last_night_demon_targets = []
        self.night_target_counts = {}
        self.last_night_target_counts = {}
        self.night_first_woken = None
        self.last_night_first_woken = None
        self.night_self_targeted_good = False
        self.last_night_self_targeted_good = False
        self.last_night_poisoned_tf = False
        self.day_first_nominator = None
        self.day_last_yes_voter = None
        self.prev_day_first_nominator = None
        self.prev_day_last_yes_voter = None
        self.clockmaker_first_night_true = None

        self._start_night()

    # ---------------- 夜晚 ----------------
    def _insert_ordered_step(self, order_key, step):
        """按当晚官方夜表顺序动态插入步骤（用于哲学家夺能、心上人/理发师夜死、麻脸巫婆熬新恶魔等）。"""
        order = self.ed_data["first_night"] if self.day == 1 else self.ed_data["other_nights"]
        if order_key not in order:
            self.queue.append(step)
            return
        idx = order.index(order_key)
        # 将队列中各步骤的 role 映射到其在夜表中的基准位置
        alias = {
            "barber": "barber_swap",
            "sweetheart": "sweetheart_drunk",
            "gossip": "gossip_kill",
            "moonchild_pick": "moonchild_kill",
            "godfather": "godfather_info" if self.day == 1 else "godfather",
            "pit_hag_deaths": "barber_swap",
        }
        pos = len(self.queue)
        for i, q in enumerate(self.queue):
            qr = alias.get(q.get("role"), q.get("role"))
            if qr in order and order.index(qr) > idx:
                pos = i
                break
        self.queue.insert(pos, step)

    def _start_night(self):
        self.phase, self.day = "night", self.day + 1
        self.poison = self.protected = None
        self.protected_set = set()
        self.night_drunk = set()
        self.killed = set()
        self.exorcised_demon = None
        self.goon_triggered_tonight = False
        self.lunatic_picks = []
        self.shab_killed_last_night = list(self.shab_killed_tonight)
        self.shab_killed_tonight = []
        self.woke_tonight = set()
        self.witch_cursed = None
        self.madness = {}
        self.pit_hag_changed_tonight = False
        self.night_demon_targets = []
        self.night_target_counts = {}
        self.night_first_woken = None
        self.night_self_targeted_good = False
        self.queue = []

        # P0 修复：白天刚死于处决（或白天遗漏）的呆瓜，入夜前必须先结算选人
        if self.klutz_pending is not None and not self.klutz_used and self.alive:
            ks = self.klutz_pending
            self.queue.append({
                "kind": "choose",
                "role": "klutz_pick",
                "seat": ks,
                "options": [0, *sorted(self.alive)],
                "note": f"呆瓜（{ks}号）已死亡：请选择他公开指定的存活玩家（选到邪恶立即邪恶胜；选 0 = 跳过）",
            })

        order = self.ed_data["first_night"] if self.day == 1 else self.ed_data["other_nights"]
        for key in order:
            self._enqueue_night_key(key)
        self._advance()

    def _enqueue_night_key(self, key):
        if key in ("minion_info", "demon_info"):
            if self.n >= 7:
                self.queue.append({"kind": "ack", "role": key, "seat": None})
            return
        if key == "lunatic_info":
            for s in self.seats:
                if self.roles[s] == "lunatic":
                    self.queue.append({"kind": "ack", "role": "lunatic_info", "seat": s,
                                       "note": f"告知疯子伪装信息（他以为自己是{CN[self.lunatic_as]}）"})
            return
        if key == "evil_twin_info":
            for s in self.seats:
                if self.roles[s] == "evil_twin":
                    self.queue.append({"kind": "ack", "role": "evil_twin_info", "seat": s,
                                       "note": f"镜像双子与 {self.evil_twin_good}号（善良双子）互相确认身份"})
            return
        if key == "godfather_info":
            for s in self.seats:
                if self.acting(s) == "godfather":
                    self.queue.append({"kind": "info", "role": "godfather", "seat": s, "count": 0, "info_kind": "roles_list"})
            return
        if key == "gossip_kill":
            if self.gossip_true_today and any(self.roles[s] == "gossip" and s in self.alive and self.works(s) for s in self.seats):
                opts = [0, *sorted(self.alive)]
                self.queue.append({"kind": "choose", "role": "gossip", "seat": None, "options": opts,
                                   "note": "造谣者今天声明为真：选择今晚死亡的玩家（选 0 = 无人死亡）"})
            return
        if key == "moonchild_kill":
            if self.moonchild_target is not None:
                t = self.moonchild_target
                self.moonchild_target = None
                self.moonchild_pending = None
                self.moonchild_used = True
                self.queue.append({"kind": "ack", "role": "moonchild_kill", "seat": t,
                                   "note": f"月之子结算：{t}号（{'善良，将死亡' if not self.seat_is_evil(t) else '邪恶，无事发生'}）"})
            elif self.moonchild_pending is not None and not self.moonchild_used and self.alive:
                ms = self.moonchild_pending
                self.queue.append({
                    "kind": "choose",
                    "role": "moonchild_pick",
                    "seat": ms,
                    "options": [0, *sorted(self.alive)],
                    "note": f"月之子（{ms}号）已死亡：选择他公开指定的存活玩家（若为善良今晚死亡；选 0 = 跳过）",
                })
            return
        if key == "barber_swap":
            if self.barber_died_flag and self.demon_seats(alive_only=True):
                self.barber_died_flag = False
                d = self.demon_seats(alive_only=True)[0]
                self.queue.append({"kind": "target", "role": "barber", "seat": d, "count": 2, "optional": True,
                                   "note": "理发师已死：恶魔可选择两名非恶魔玩家交换角色（也可跳过）"})
            return
        if key == "sweetheart_drunk":
            if self.sweetheart_died_flag:
                self.sweetheart_died_flag = False
                self.queue.append({"kind": "choose", "role": "sweetheart", "seat": None, "options": list(self.seats),
                                   "note": "心上人已死：选择一名玩家从此永久醉酒"})
            return

        if key not in ALL_ROLES:
            return
        d = ALL_ROLES[key]
        if d["when"] == "became_demon":
            if self.became_demon:
                self.queue.append({"kind": "ack", "role": key, "seat": self.became_demon})
                self.became_demon = None
            return

        for s in self.seats:
            if key == "lunatic":
                if self.roles[s] != "lunatic":
                    continue
                if self.day == 1 and self.lunatic_as != "pukka":
                    continue
                cnt = 2 if self.lunatic_as == "shabaloth" else 1
                self.queue.append({"kind": "target", "role": "lunatic", "seat": s, "count": cnt,
                                   "optional": self.lunatic_as == "po",
                                   "note": f"疯子（以为自己是{CN[self.lunatic_as]}）选目标，稍后展示给真恶魔"})
                continue
            if self.acting(s) != key:
                continue
            # 一次性技能用完跳过
            if key == "courtier" and self.courtier_used:
                continue
            if key == "professor" and self.professor_used:
                continue
            if key == "assassin" and self.assassin_used:
                continue
            if key == "seamstress" and self.seamstress_used:
                continue
            if key == "philosopher" and self.philosopher_used:
                continue
            if key == "juggler" and (self.day != 2 or not self.juggler_guesses):
                continue
            if key == "godfather" and self.day > 1 and not self.day_outsider_died:
                continue
            if key == "zombuul" and self.day_deaths_count > 0:
                continue
            if key == "po":
                cnt = 3 if self.po_charged else 1
                self.queue.append({"kind": "target", "role": "po", "seat": s, "count": cnt,
                                   "optional": not self.po_charged,
                                   "note": "珀已蓄力：今晚选择 3 名玩家死亡" if self.po_charged else "珀：选 1 人死亡，或直接跳过蓄力（明晚杀 3 人）"})
                continue
            if key == "shabaloth" and self.shab_killed_last_night:
                dead_last = [x for x in self.shab_killed_last_night if x not in self.alive]
                if dead_last:
                    self.queue.append({"kind": "choose", "role": "shabaloth_revive", "seat": s,
                                       "options": [0, *dead_last],
                                       "note": "沙巴洛斯：是否吐出复活昨晚杀死的一名玩家？（0 = 不复活）"})

            if d.get("pick_role") and d["act"] == 0:
                self.queue.append({"kind": "target", "role": key, "seat": s, "count": 0,
                                   "optional": d["optional"], "pick_role": d["pick_role"]})
            else:
                kind = "target" if d["act"] else "info" if d["info"] else "ack"
                self.queue.append({"kind": kind, "role": key, "seat": s, "count": d["act"],
                                   "optional": d["optional"], "pick_role": d.get("pick_role")})

    def _active(self, st):
        s, role = st["seat"], st["role"]
        when = ALL_ROLES.get(role, {}).get("when")
        if s is None or st["kind"] == "choose" or role in ("lunatic_info", "evil_twin_info", "moonchild_kill", "exorcist_hit", "snake_swap"):
            return True
        if role == "barber" and st["kind"] == "target":
            return True
        if role == "lunatic":
            return self.roles[s] == "lunatic" and s in self.alive
        if role in ALL_ROLES and st["kind"] in ("target", "info") and self.acting(s) != role:
            # 座位在夜里中途被麻脸巫婆变身或舞蛇人交换，不再以旧角色唤醒
            return False
        if when == "killed":
            return s in self.killed
        if when == "executed" and self.executed is None:
            return False
        if role == "zombuul" and self.zombuul_half_dead:
            return self.exorcised_demon != s
        if is_demon(role) and self.exorcised_demon == s:
            return False
        if s in self.dead_minions_active:
            return True
        return s in self.alive

    def _advance(self):
        while self.queue and not self._active(self.queue[0]):
            self.queue.pop(0)
        if self.phase == "night" and not self.queue:
            self._start_day()

    def _note_malfunction(self, s):
        if s is not None:
            self.malfunctioned_today.add(s)

    def _step(self, ev):
        st = self.queue.pop(0)
        kind, role, s = st["kind"], st["role"], st["seat"]
        if s is not None and role not in ("lunatic_info", "evil_twin_info", "moonchild_kill", "moonchild_pick", "klutz_pick", "barber", "exorcist_hit", "snake_swap"):
            self.woke_tonight.add(s)
            if self.night_first_woken is None:
                self.night_first_woken = s

        if kind == "ack":
            if role == "moonchild_kill" and s is not None:
                if not self.seat_is_evil(s):
                    self._try_kill(s, "moonchild")
        elif kind == "target":
            tg = ev.get("targets")
            if tg is None:
                tg = []
            need(isinstance(tg, list), "目标必须是列表")
            role_pick = ev.get("role_pick")
            skip = bool(ev.get("skip")) or (st.get("optional") and len(tg) == 0 and not role_pick)
            if skip:
                need(st.get("optional"), "该步骤不能跳过")
                if role == "po":
                    self.po_charged = True
                elif role == "lunatic" and self.lunatic_as == "po":
                    self.lunatic_picks = []
            else:
                need(len(tg) == st["count"], f"需要选 {st['count']} 名不同的玩家")
                for x in tg:
                    self.seat(x, "目标")
                need(len(set(tg)) == len(tg), f"需要选 {st['count']} 名不同的玩家")
                d = ALL_ROLES.get(role, {})
                need(not (d.get("not_self") and s in tg), "不能选自己")
                if d.get("alive_only"):
                    need(all(x in self.alive for x in tg), "只能选择存活玩家")
                if d.get("dead_only"):
                    need(all(x not in self.alive for x in tg), "只能选择已死亡玩家")
                if role == "exorcist" and self.exorcist_last in tg:
                    raise RuleError(f"驱魔人不能连续两晚选择同一名玩家（{self.exorcist_last}号）")
                if role == "devils_advocate" and self.da_last in tg:
                    raise RuleError(f"魔鬼代言人不能连续两晚选择同一名玩家（{self.da_last}号）")
                if st.get("pick_role"):
                    valid_r = [*self.ed_teams["townsfolk"], *self.ed_teams["outsider"]] if st["pick_role"] == "good" else list(self.ed_roles.keys())
                    need(isinstance(role_pick, str) and role_pick in valid_r, "请选择一个合法的角色")
                self._target(role, s, tg, role_pick)
                if role in ("fortune_teller", "ravenkeeper", "chambermaid", "dreamer", "seamstress"):
                    self.queue.insert(0, {"kind": "info", "role": role, "seat": s, "count": 0})
        elif kind == "info":
            v = ev.get("info")
            need(isinstance(v, dict), "信息必须是对象")
            info_kind = st.get("info_kind") or ALL_ROLES[role]["info"]
            if role == "fortune_teller":
                v = {**v, "players": self.picks[(s, self.day)]}
            elif role in ("ravenkeeper", "dreamer"):
                v = {**v, "player": self.picks[(s, self.day)]}
            elif role == "seamstress":
                v = {**v, "players": self.picks[(s, self.day)]}
            self.check_info(role, s, v, info_kind=info_kind)
            if role == "clockmaker" and self.day == 1:
                self.clockmaker_first_night_true = self._eval_info_true(role, s, v, info_kind=info_kind)
            if role == "grandmother" and "player" in v and self.works(s):
                self.grandchild = v["player"]
            self.infos.append({"seat": s, "night": self.day, "role": role, "info": v})
        elif kind == "choose":
            c = ev.get("choice")
            opts = [0, *sorted(self.alive)] if role in ("pit_hag_deaths", "gossip", "klutz_pick", "moonchild_pick") else st["options"]
            need(c in opts, f"只能从 {opts} 中选")
            self._choose(role, s, c)
        if self.phase == "night":
            self._advance()

    def _choose(self, role, s, c):
        if role == "mayor":
            self._die(c, "demon")
        elif role == "imp":
            self.roles[c] = "imp"
            self.queue.insert(0, {"kind": "ack", "role": "imp", "seat": c, "note": "你成为了小恶魔"})
            self._check_win()
        elif role in ("sailor_drunk", "innkeeper_drunk"):
            self.night_drunk.add(c)
            self._note_malfunction(c)
        elif role == "shabaloth_revive":
            if c != 0:
                self._revive(c)
        elif role == "gossip":
            if c != 0:
                self._try_kill(c, "gossip")
        elif role == "sweetheart":
            self.perm_drunk.add(c)
            self._note_malfunction(c)
        elif role == "vigor_poison":
            if c != 0:
                self.perm_poison.add(c)
                self._note_malfunction(c)
        elif role == "pit_hag_deaths":
            if c != 0:
                self._die(c, "pit_hag")
            self._check_win()
        elif role == "klutz_pick":
            self.klutz_pending = None
            self.klutz_used = True
            if c != 0 and s is not None and self.works(s) and self.seat_is_evil(c):
                self._win("evil", "呆瓜选中了邪恶玩家")
        elif role == "moonchild_pick":
            self.moonchild_pending = None
            self.moonchild_used = True
            if c != 0 and s is not None and self.works(s) and not self.seat_is_evil(c):
                self._try_kill(c, "moonchild")

    def _check_goon(self, actor, targets):
        """BMR 莽夫：每晚第一个用能力选择莽夫的清醒健康玩家立即醉酒，莽夫转变为其阵营。"""
        if self.ed != "bmr" or self.goon_triggered_tonight or actor is None:
            return False
        if not self.works(actor):
            return False
        for t in targets:
            if self.roles[t] == "goon" and t in self.alive and self.works(t):
                self.goon_triggered_tonight = True
                self.night_drunk.add(actor)
                self._note_malfunction(actor)
                self.alignments[t] = "evil" if self.seat_is_evil(actor) else "good"
                self.had_alignment_change = True
                return True
        return False

    def _target(self, role, s, tg, role_pick=None):
        # 博学者夜间行动统计（所有目标选择）
        if tg:
            for x in tg:
                self.night_target_counts[x] = self.night_target_counts.get(x, 0) + 1
            if is_demon(role):
                self.night_demon_targets.extend(tg)
            if s is not None and s in tg and not self.seat_is_evil(s):
                self.night_self_targeted_good = True

        # 莽夫优先拦截
        if role not in ("lunatic", "barber") and self._check_goon(s, tg):
            if role in ("chambermaid", "dreamer", "seamstress"):
                self.picks[(s, self.day)] = tg if len(tg) > 1 else tg[0]
            return

        works = self.works(s)
        if not works and role not in ("lunatic", "barber"):
            self._note_malfunction(s)

        # ---- TB ----
        if role == "poisoner":
            self.poison = tg[0]
            self._note_malfunction(tg[0])
        elif role == "monk" and works:
            self.protected = tg[0]
            self.protected_set.add(tg[0])
        elif role == "butler":
            self.master[s] = tg[0]
        elif role in ("fortune_teller", "ravenkeeper", "chambermaid", "dreamer", "seamstress"):
            if role == "seamstress":
                self.seamstress_used = True
            self.picks[(s, self.day)] = tg if len(tg) > 1 else tg[0]
        elif role == "imp" and works:
            self._demon_kill(s, tg[0])

        # ---- BMR ----
        elif role == "lunatic":
            self.lunatic_picks = list(tg)
        elif role == "sailor" and works:
            t = tg[0]
            if t == s:
                self.night_drunk.add(s)
                self._note_malfunction(s)
            else:
                self.queue.insert(0, {"kind": "choose", "role": "sailor_drunk", "seat": s, "options": [s, t],
                                      "note": f"水手选择了 {t}号：决定水手({s}号)还是 {t}号 今晚醉酒"})
        elif role == "innkeeper" and works:
            for t in tg:
                self.protected_set.add(t)
            self.queue.insert(0, {"kind": "choose", "role": "innkeeper_drunk", "seat": s, "options": list(tg),
                                  "note": f"旅店老板保护了 {tg[0]}号与 {tg[1]}号：选择其中一人醉酒"})
        elif role == "courtier":
            self.courtier_used = True
            if works and role_pick:
                for x in self.seats:
                    if self.roles[x] == role_pick:
                        self.courtier_target = x
                        self.courtier_until_day = self.day + 3
                        self._note_malfunction(x)
        elif role == "gambler" and works:
            if self.roles[tg[0]] != role_pick:
                self._try_kill(s, "gambler")
        elif role == "devils_advocate":
            self.da_last = tg[0]
            if works:
                self.da_protected = tg[0]
        elif role == "exorcist":
            self.exorcist_last = tg[0]
            if works and is_demon(self.roles[tg[0]]):
                self.exorcised_demon = tg[0]
                self.queue.insert(0, {"kind": "ack", "role": "exorcist_hit", "seat": tg[0],
                                      "note": f"告知恶魔：{s}号是驱魔人，今晚恶魔不会醒来"})
        elif role == "assassin":
            self.assassin_used = True
            if works:
                self._die(tg[0], "assassin")  # 刺客无视保护与免死
        elif role == "godfather" and works:
            self._try_kill(tg[0], "godfather")
        elif role == "professor":
            self.professor_used = True
            if works and team(self.roles[tg[0]]) == "townsfolk":
                self._revive(tg[0])
        elif role == "zombuul" and works:
            self._try_kill(tg[0], "demon")
        elif role == "pukka" and works:
            old_p = self.pukka_poison
            self.pukka_poison = tg[0]
            self._note_malfunction(tg[0])
            if old_p is not None and old_p in self.alive:
                self._try_kill(old_p, "demon")
        elif role == "shabaloth" and works:
            for t in tg:
                before = t in self.alive
                self._try_kill(t, "demon")
                if before and t not in self.alive:
                    self.shab_killed_tonight.append(t)
        elif role == "po" and works:
            self.po_charged = False
            for t in tg:
                self._try_kill(t, "demon")

        # ---- S&V ----
        elif role == "philosopher":
            self.philosopher_used = True
            if works and role_pick:
                self.philosopher_as = role_pick
                for x in self.seats:
                    if x != s and self.roles[x] == role_pick:
                        self.perm_drunk.add(x)
                        self._note_malfunction(x)
                # 若夺取的角色在当晚顺序表中，立即为其补排当晚行动步骤
                order = self.ed_data["first_night"] if self.day == 1 else self.ed_data["other_nights"]
                if role_pick in order and role_pick != "philosopher":
                    rd = ALL_ROLES[role_pick]
                    if not (role_pick == "juggler" and (self.day != 2 or not self.juggler_guesses)):
                        if rd.get("pick_role") and rd["act"] == 0:
                            step = {"kind": "target", "role": role_pick, "seat": s, "count": 0,
                                    "optional": rd["optional"], "pick_role": rd["pick_role"]}
                        else:
                            k = "target" if rd["act"] else "info" if rd["info"] else "ack"
                            step = {"kind": k, "role": role_pick, "seat": s, "count": rd["act"],
                                    "optional": rd["optional"], "pick_role": rd.get("pick_role")}
                        idx = order.index(role_pick)
                        pos = len(self.queue)
                        for i, q in enumerate(self.queue):
                            qr = q.get("role")
                            if qr in order and order.index(qr) > idx:
                                pos = i
                                break
                        self.queue.insert(pos, step)
        elif role == "snake_charmer" and works:
            t = tg[0]
            if is_demon(self.roles[t]):
                d_role = self.roles[t]
                self.roles[s], self.roles[t] = d_role, "snake_charmer"
                self.alignments[s], self.alignments[t] = "evil", "good"
                self.had_alignment_change = True
                self.perm_poison.add(t)
                self._note_malfunction(t)
                # 舞蛇人若在他夜变成恶魔，当晚新恶魔应正常开刀
                if self.day > 1 and not any(q.get("role") == d_role and q.get("seat") == s for q in self.queue):
                    self._insert_ordered_step(d_role, {"kind": "target", "role": d_role, "seat": s, "count": 1, "optional": False})
                self.queue.insert(0, {"kind": "ack", "role": "snake_swap", "seat": s,
                                      "note": f"舞蛇人成功：{s}号成为邪恶{CN[d_role]}，原恶魔 {t}号变为善良且中毒的舞蛇人"})
        elif role == "witch" and works:
            self.witch_cursed = tg[0]
        elif role == "cerenovus" and works:
            self.madness[tg[0]] = role_pick
        elif role == "pit_hag" and works:
            t = tg[0]
            if role_pick and role_pick not in self.roles.values():
                self.roles[t] = role_pick
                self.pit_hag_changed_tonight = True
                if is_demon(role_pick):
                    # P0 修复：先按官方顺序让新熬出的恶魔今晚开刀（新方古刀外来者可正常跳车传刀），
                    # 再在恶魔步骤之后弹出说书人「生死无常」裁决！
                    if not any(q.get("role") == role_pick and q.get("seat") == t for q in self.queue):
                        self._insert_ordered_step(role_pick, {
                            "kind": "target",
                            "role": role_pick,
                            "seat": t,
                            "count": 1,
                            "optional": False,
                            "note": f"麻脸巫婆新制造的恶魔 {CN[role_pick]}：先按常规开刀（新方古刀外来者可跳车传刀）",
                        })
                    if not any(q.get("role") == "pit_hag_deaths" for q in self.queue):
                        self._insert_ordered_step("barber_swap", {
                            "kind": "choose",
                            "role": "pit_hag_deaths",
                            "seat": None,
                            "options": [0, *sorted(self.alive)],
                            "note": f"生死无常（麻脸巫婆造出 {CN[role_pick]}）：恶魔已开刀，是否额外致死一名玩家？（0 = 不额外致死；如需取消刚发生的刀可点座位复活）",
                        })
                else:
                    self._check_win()
        elif role == "barber":
            a, b = tg
            need(not is_demon(self.roles[a]) and not is_demon(self.roles[b]), "理发师不能交换恶魔的角色")
            self.roles[a], self.roles[b] = self.roles[b], self.roles[a]
        elif role == "fang_gu" and works:
            t = tg[0]
            if team(self.roles[t]) == "outsider" and not self.fang_gu_jumped and not self._safe_from_kill(t, "demon"):
                self.fang_gu_jumped = True
                self.roles[t] = "fang_gu"
                self.alignments[t] = "evil"
                self.had_alignment_change = True
                self._die(s, "fang_gu_jump")
                self.queue.insert(0, {"kind": "ack", "role": "fang_gu", "seat": t, "note": "你成为了新的邪恶方古"})
            else:
                self._try_kill(t, "demon")
        elif role == "vigormortis" and works:
            t = tg[0]
            is_min = team(self.roles[t]) == "minion"
            before = t in self.alive
            self._try_kill(t, "demon")
            if is_min and before and t not in self.alive:
                self.dead_minions_active.add(t)
                neigh = [x for x in self.living_neighbors(t) if team(self.roles[x]) == "townsfolk"]
                if neigh:
                    self.queue.insert(0, {"kind": "choose", "role": "vigor_poison", "seat": None,
                                          "options": [0, *neigh],
                                          "note": f"亡骨魔杀死了爪牙 {t}号（保留能力）：选择一名相邻镇民永久中毒"})
        elif role in ("no_dashii", "vortox") and works:
            self._try_kill(tg[0], "demon")

    # ---------------- 保护、死亡、复活与胜负 ----------------
    def _tea_lady_protects(self, t):
        for x in self.seats:
            if self.roles[x] == "tea_lady" and x in self.alive and self.works(x):
                nb = self.living_neighbors(x)
                if len(nb) == 2 and all(not self.seat_is_evil(p) for p in nb) and t in nb:
                    return True
        return False

    def _safe_from_demon(self, t):
        r = self.roles[t]
        return t == self.protected or t in self.protected_set or (r == "soldier" and self.works(t))

    def _safe_from_kill(self, t, cause):
        if cause == "assassin":
            return False
        if t in self.protected_set or (cause == "demon" and self._safe_from_demon(t)):
            return True
        if self.roles[t] == "sailor" and self.works(t):
            return True
        if self._tea_lady_protects(t):
            return True
        if self.roles[t] == "fool" and self.works(t) and not self.fool_used:
            self.fool_used = True
            return True
        return False

    def _try_kill(self, t, cause):
        if t not in self.alive:
            return
        if self._safe_from_kill(t, cause):
            return
        self._die(t, cause)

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

    def _revive(self, s):
        if s in self.alive:
            return
        self.alive.add(s)
        self.ghost.discard(s)
        if self.roles[s] == "zombuul":
            self.zombuul_half_dead = False

    def _die(self, s, cause):
        # 僵怖第一次死亡进入半死状态（看似已死但不结束游戏）
        if self.roles[s] == "zombuul" and not self.zombuul_half_dead and s in self.alive and cause != "assassin":
            self.zombuul_half_dead = True
            self.alive.discard(s)
            self.ghost.add(s)
            self.deaths.append((s, self.phase, self.day, cause))
            if self.phase == "day":
                self.day_deaths_count += 1
            self._check_win()
            return

        # 鞭尸半死僵怖：彻底死亡
        if self.roles[s] == "zombuul" and self.zombuul_half_dead and s not in self.alive:
            self.zombuul_half_dead = False
            self.deaths.append((s, self.phase, self.day, cause))
            self._demon_died(cause)
            self._check_win()
            return

        if s not in self.alive:
            return
        self.alive.discard(s)
        self.ghost.add(s)
        self.deaths.append((s, self.phase, self.day, cause))

        if self.phase == "day":
            self.day_deaths_count += 1
            if team(self.roles[s]) == "outsider":
                self.day_outsider_died = True
        if self.phase == "night" and cause == "demon":
            self.killed.add(s)

        # 祖母连坐：恶魔杀死孙子，祖母随死
        if cause == "demon" and s == self.grandchild:
            for g in list(self.alive):
                if self.roles[g] == "grandmother" and self.works(g):
                    self._try_kill(g, "grandmother")

        # 吟游诗人：爪牙死于处决，全场次日醉酒
        if cause == "execution" and team(self.roles[s]) == "minion":
            if any(self.roles[m] == "minstrel" and m in self.alive and self.works(m) for m in self.seats):
                self.minstrel_drunk_day = self.day + 1

        # P0 修复：理发师 / 心上人死亡触发（若死于夜晚则当晚立即动态入队，绝不漏弹！）
        if self.roles[s] == "barber" and self.works(s):
            if self.phase == "night" and self.demon_seats(alive_only=True) and not any(q.get("role") == "barber" for q in self.queue):
                d = self.demon_seats(alive_only=True)[0]
                self._insert_ordered_step("barber_swap", {
                    "kind": "target",
                    "role": "barber",
                    "seat": d,
                    "count": 2,
                    "optional": True,
                    "note": "理发师今晚死亡：恶魔可选择两名非恶魔玩家交换角色（也可跳过）",
                })
            else:
                self.barber_died_flag = True
        if self.roles[s] == "sweetheart" and self.works(s):
            if self.phase == "night" and not any(q.get("role") == "sweetheart" for q in self.queue):
                self._insert_ordered_step("sweetheart_drunk", {
                    "kind": "choose",
                    "role": "sweetheart",
                    "seat": None,
                    "options": list(self.seats),
                    "note": "心上人今晚死亡：选择一名玩家从此永久醉酒",
                })
            else:
                self.sweetheart_died_flag = True

        # P0 修复：呆瓜 / 月之子死亡记录待触发标记
        if self.roles[s] == "klutz" and not self.klutz_used:
            self.klutz_pending = s
        if self.roles[s] == "moonchild" and not self.moonchild_used:
            self.moonchild_pending = s

        if is_demon(self.roles[s]) and cause != "fang_gu_jump":
            self._demon_died(cause)
        self._check_win()

    def _evil_twin_blocks_good_win(self):
        return (
            self.evil_twin_good is not None
            and self.evil_twin_good in self.alive
            and any(self.roles[s] == "evil_twin" and s in self.alive and self.works(s) for s in self.seats)
        )

    def _demon_died(self, cause):
        # 场上还有其他存活恶魔（如麻脸巫婆/方古）则不结束
        if self.demon_seats(alive_only=True):
            return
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
        # BMR 主谋：恶魔死于处决，多进行一天（加时日为明天 day + 1）
        if cause == "execution" and not self.mastermind_used and any(
                self.roles[m] == "mastermind" and m in self.alive and self.works(m) for m in self.seats):
            self.mastermind_target_day = self.day + 1
            self.mastermind_used = True
            return
        if self._evil_twin_blocks_good_win():
            return
        self._win("good", "恶魔死亡")

    def _mastermind_pending(self):
        return self.mastermind_target_day is not None and self.day <= self.mastermind_target_day

    def _check_win(self):
        if self.phase == "over":
            return
        demons = self.demon_seats(alive_only=True)
        if not demons and not self._mastermind_pending() and not self._evil_twin_blocks_good_win():
            # 确认队列里没有传位选择
            if not any(q.get("kind") == "choose" and q.get("role") == "imp" for q in self.queue):
                self._win("good", "恶魔死亡")
                return
        effective_alive = len(self.alive) + (1 if self.zombuul_half_dead else 0)
        if effective_alive <= 2 and demons:
            self._win("evil", "只剩两名存活玩家")

    def _win(self, side, reason):
        self.phase, self.winner, self.win_reason, self.queue = "over", side, reason, []

    # ---------------- 白天 ----------------
    def _start_day(self):
        self.phase = "day"
        # 归档昨晚行动快照供白天博学者引擎精准求值
        self.pit_hag_changed_last_night = self.pit_hag_changed_tonight
        self.last_night_demon_targets = list(self.night_demon_targets)
        self.last_night_target_counts = dict(self.night_target_counts)
        self.last_night_first_woken = self.night_first_woken
        self.last_night_self_targeted_good = self.night_self_targeted_good
        self.last_night_poisoned_tf = any(team(self.roles[x]) == "townsfolk" and self.poisoned(x) for x in self.seats)
        self.prev_day_first_nominator = self.day_first_nominator
        self.prev_day_last_yes_voter = self.day_last_yes_voter
        self.day_first_nominator = None
        self.day_last_yes_voter = None

        self.nominators, self.nominees, self.votes = set(), set(), {}
        self.current, self.day_closed = None, False
        self.executed = self.executed_role = None
        self.day_deaths_count = 0
        self.day_outsider_died = False
        self.gossip_true_today = False
        self.savant_done_today = False
        self.demon_voted_today = False
        self.minion_nominated_today = False
        self.malfunctioned_today = set()

    def _nominate(self, ev):
        by, tg = self.seat(ev.get("by"), "提名者"), self.seat(ev.get("target"), "被提名者")
        need(not self.day_closed, "今天已经有人被处决，提名结束")
        need(self.current is None, f"{self.current} 号的提名还没投票")
        need(by in self.alive, "死亡玩家不能提名")
        need(by not in self.nominators, "每人每天只能提名一次")
        need(tg not in self.nominees, "每人每天只能被提名一次")
        self.nominators.add(by)
        self.nominees.add(tg)
        if self.day_first_nominator is None:
            self.day_first_nominator = by

        if team(self.roles[by]) == "minion":
            self.minion_nominated_today = True

        # S&V 女巫诅咒：存活 > 3 时被诅咒者发起提名立即死亡
        if self.witch_cursed == by and len(self.alive) > 3:
            self._try_kill(by, "witch")
            return

        self.current = tg
        if tg in self.alive and self.roles[tg] == "virgin" and not self.virgin_used:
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
            if b in self.alive and self.roles[b] == "butler" and self.works(b):
                need(self.master.get(b) in voters, f"管家 {b} 号的主人没投票，管家不能投")
        if any(is_demon(self.roles[v]) for v in voters):
            self.demon_voted_today = True
        if voters:
            self.day_last_yes_voter = voters[-1]
        self.ghost -= set(voters)
        self.votes[self.current] = len(voters)
        self.current = None

    def _slayer(self, ev):
        by, tg = self.seat(ev.get("by"), "开枪者"), self.seat(ev.get("target"), "目标")
        need(by in self.alive, "死亡玩家不能开枪")
        died = False
        if self.roles[by] == "slayer" and not self.slayer_used:
            self.slayer_used = True
            demon = is_demon(self.roles[tg])
            if self.roles[tg] == "recluse":
                demon = ev.get("recluse_as_demon")
                need(isinstance(demon, bool), "需要说书人决定：陌客此时是否登记为恶魔")
            died = self.works(by) and demon and tg in self.alive
        if died:
            self._die(tg, "slayer")

    # ---- BMR / S&V 白天专属技能事件 ----
    def _gossip(self, ev):
        by = self.seat(ev.get("by"), "造谣者")
        need(by in self.alive, "死亡玩家不能公开造谣")
        stmt = str(ev.get("statement") or "").strip()[:120]
        need(len(stmt) >= 1, "请填写公开声明内容")
        is_true = bool(ev.get("is_true"))
        self.gossip_statements.append({"day": self.day, "by": by, "statement": stmt, "is_true": is_true})
        if self.roles[by] == "gossip" and self.works(by) and is_true:
            self.gossip_true_today = True

    def _moonchild(self, ev):
        by, tg = self.seat(ev.get("by"), "月之子"), self.seat(ev.get("target"), "目标")
        need(by not in self.alive, "月之子死亡后才能触发")
        need(tg in self.alive, "只能选择存活玩家")
        if self.roles[by] == "moonchild":
            self.moonchild_pending = None
            self.moonchild_used = True
            if self.works(by):
                self.moonchild_target = tg

    def _juggler(self, ev):
        need(self.day == 1, "杂耍艺人只能在第一天公开猜测")
        by = self.seat(ev.get("by"), "杂耍艺人")
        need(by in self.alive, "死亡玩家不能杂耍")
        guesses = ev.get("guesses") or []
        need(isinstance(guesses, list) and 1 <= len(guesses) <= 5, "杂耍艺人需猜测 1–5 名玩家")
        clean = []
        for g in guesses:
            need(isinstance(g, dict), "猜测项格式不对")
            s = self.seat(g.get("seat"), "猜测座位")
            r = g.get("role")
            need(isinstance(r, str) and r in self.ed_roles, "猜测角色不合法")
            clean.append({"seat": s, "role": r})
        if self.roles[by] == "juggler":
            self.juggler_guesses = clean

    def _klutz(self, ev):
        by, tg = self.seat(ev.get("by"), "呆瓜"), self.seat(ev.get("target"), "目标")
        need(by not in self.alive, "呆瓜死亡后才能触发")
        need(tg in self.alive, "只能选择存活玩家")
        if self.roles[by] == "klutz":
            self.klutz_pending = None
            self.klutz_used = True
            if self.works(by) and self.seat_is_evil(tg):
                self._win("evil", "呆瓜选中了邪恶玩家")

    def _savant(self, ev):
        by = self.seat(ev.get("by"), "博学者")
        need(by in self.alive, "死亡玩家不能拜访说书人")
        text = str(ev.get("text") or "").strip()[:300]
        need(len(text) >= 2, "请填写两条信息内容")
        self.savant_done_today = True
        self.infos.append({"seat": by, "night": self.day, "role": "savant", "info": {"text": text}})

    def _artist(self, ev):
        by = self.seat(ev.get("by"), "艺术家")
        need(by in self.alive and not self.artist_used, "艺术家已用过能力或已死亡")
        q = str(ev.get("question") or "").strip()[:160]
        ans = str(ev.get("answer") or "").strip()[:16]
        need(len(q) >= 1 and ans in ("是", "否", "未知"), "请填写问题并选择回答（是/否/未知）")
        self.artist_used = True
        self.infos.append({"seat": by, "night": self.day, "role": "artist", "info": {"text": f"问：{q} → 答：{ans}"}})

    # ---- 说书人万能临场裁决（可撤销，绝不卡局） ----
    def _st_adjust(self, ev):
        s = self.seat(ev.get("seat"), "座位")
        action = ev.get("action")
        val = ev.get("value")
        need(action in ("kill", "execute", "revive", "role", "align", "drunk", "poison", "mad"), f"不支持的裁决操作：{action}")
        if action == "kill":
            self._die(s, "st_kill")
        elif action == "execute":
            self._execute(s)
        elif action == "revive":
            self._revive(s)
        elif action == "role":
            need(isinstance(val, str) and val in self.ed_roles, "目标角色不属于本剧本")
            self.roles[s] = val
        elif action == "align":
            need(val in ("good", "evil"), "阵营只能是 good 或 evil")
            if self.alignments.get(s) != val:
                self.had_alignment_change = True
            self.alignments[s] = val
        elif action == "drunk":
            if s in self.manual_drunk:
                self.manual_drunk.discard(s)
            else:
                self.manual_drunk.add(s)
        elif action == "poison":
            if s in self.manual_poison:
                self.manual_poison.discard(s)
            else:
                self.manual_poison.add(s)
        elif action == "mad":
            if val:
                self.madness[s] = str(val)[:24]
            else:
                self.madness.pop(s, None)

    def _end_day(self, ev):
        pacifist_save = bool(ev.get("pacifist_save"))
        if not self.day_closed and self.votes:
            top = max(self.votes.values())
            leaders = [t for t, v in self.votes.items() if v == top]
            if len(leaders) == 1 and top >= math.ceil(len(self.alive) / 2):
                self._execute(leaders[0], pacifist_save=pacifist_save)
        if self.phase == "over":
            return

        # 主谋加时日结算（仅在加时日当天黄昏结算）
        if self.mastermind_target_day is not None and self.day >= self.mastermind_target_day:
            self.mastermind_target_day = None
            if self.executed is not None:
                loser_evil = self.seat_is_evil(self.executed)
                return self._win("good" if loser_evil else "evil", "主谋加时日处决结算")
            return self._win("good", "主谋加时日无人被处决")

        # 涡流：白天无人处决则邪恶直接获胜
        if self.executed is None and self.vortox_active():
            return self._win("evil", "涡流：今天无人被处决")

        # 镇长三人存活无人处决胜利
        if self.executed is None and len(self.alive) == 3 and any(
                self.roles[x] == "mayor" and self.works(x) for x in self.alive):
            return self._win("good", "镇长：三人存活且无人处决")

        self.da_protected = None
        self._start_night()

    def _execute(self, s, pacifist_save=False):
        was_alive = s in self.alive
        self.executed, self.executed_role, self.day_closed = s, self.roles[s], True
        if self.first_executed_seat is None:
            self.first_executed_seat = s
            self.first_executed_init_role = self.init_roles.get(s, self.roles[s])

        # 魔鬼代言人免处决
        if s == self.da_protected:
            self.had_nonfatal_execution = True
            return
        # 和平主义者保善良不死（说书人勾选）
        if pacifist_save and not self.seat_is_evil(s) and any(
                self.roles[p] == "pacifist" and p in self.alive and self.works(p) for p in self.seats):
            self.had_nonfatal_execution = True
            return
        # 水手 / 茶艺师 / 弄臣 处决免死
        if self._safe_from_kill(s, "execution"):
            self.had_nonfatal_execution = True
            return

        # 善良双子被处决 → 邪恶直接胜
        if s == self.evil_twin_good and any(self.roles[x] == "evil_twin" and x in self.alive and self.works(x) for x in self.seats):
            self._die(s, "execution")
            if self.phase != "over":
                self._win("evil", "善良双子被处决")
            return

        saint = was_alive and self.roles[s] == "saint" and self.works(s)
        self._die(s, "execution")
        if saint and self.phase != "over":
            self._win("evil", "圣徒被处决")

    # ---------------- 信息选项与真值检验 ----------------
    def info_options(self, role, s, info_kind=None):
        picks = self.picks.get((s, self.day))
        out = []
        for v in info_values(role, s, self.n, picks, ed_id=self.ed, info_kind=info_kind, st=self):
            try:
                self.check_info(role, s, v, info_kind=info_kind)
                out.append(v)
            except RuleError:
                pass
        return out

    def check_info(self, role, s, v, info_kind=None):
        info_format(role, s, v, self.n, ed_id=self.ed, info_kind=info_kind)
        if self.works(s):
            is_true = self._eval_info_true(role, s, v, info_kind=info_kind)
            if self.vortox_active() and team(self.roles[s]) == "townsfolk":
                need(not is_true, "涡流在场：该镇民清醒，信息必须为假，但这条信息是真的")
            else:
                need(is_true, "该玩家清醒，信息必须为真，但这条信息是假的")

    def _eval_info_true(self, role, s, v, info_kind=None):
        kind = info_kind or ALL_ROLES[role]["info"]
        # 保留 TB 原函数调用路径
        if self.ed == "tb":
            return info_true(role, s, v, self.roles, self.alive, self.n, self.red_herring, self.executed_role)

        if kind == "granny":
            p = v["player"]
            return p != s and not self.seat_is_evil(p) and self.roles[p] == v["role"]
        if kind == "roles_list":
            actual = sorted(self.roles[x] for x in self.seats if team(self.roles[x]) == "outsider")
            return sorted(v["roles"]) == actual
        if kind == "dream":
            return self.roles[v["player"]] in v["roles"]
        if kind == "pair_demon":
            return any(is_demon(self.roles[p]) for p in v["players"])
        if kind == "yesno":
            if role == "flowergirl":
                return v["yes"] == self.demon_voted_today
            if role == "town_crier":
                return v["yes"] == self.minion_nominated_today
            if role == "seamstress":
                a, b = v["players"]
                return v["yes"] == (self.seat_is_evil(a) == self.seat_is_evil(b))
        if kind == "number":
            if role == "chambermaid":
                p = self.picks.get((s, self.day)) or []
                return v["number"] == sum(1 for x in p if x in self.woke_tonight)
            if role == "clockmaker":
                demons = self.demon_seats(alive_only=False)
                minions = [x for x in self.seats if team(self.roles[x]) == "minion"]
                if not demons or not minions:
                    return v["number"] == 0
                dist = min(self.seat_distance(d, m) for d in demons for m in minions)
                return v["number"] == dist
            if role == "oracle":
                dead_evil = sum(1 for x in self.seats if x not in self.alive and self.seat_is_evil(x))
                return v["number"] == dead_evil
            if role == "juggler":
                hits = sum(1 for g in self.juggler_guesses if self.roles[g["seat"]] == g["role"])
                return v["number"] == hits
            if role == "mathematician":
                return v["number"] == len(self.malfunctioned_today)
        if kind == "text":
            return True
        return False


# ---------------- 信息：格式 + 净化 + 枚举 + TB 真值 ----------------
def info_format(role, s, v, n, ed_id="tb", info_kind=None):
    need(isinstance(v, dict), "信息必须是对象")
    ed = get_edition(ed_id)
    ed_roles = ed["roles"]
    ed_teams = ed["teams"]
    kind = info_kind or ALL_ROLES[role]["info"]
    seats = range(1, n + 1)

    if kind == "pair":
        if not (role == "librarian" and v.get("none") is True):
            p, r = v.get("players"), v.get("role")
            need(isinstance(p, list) and len(p) == 2 and all(is_int(x) and x in seats and x != s for x in p)
                 and p[0] != p[1], "需要两名不同的其他玩家")
            need(r in ed_teams[ALL_ROLES[role]["category"]], f"角色 {r} 不属于该类别")
    elif kind == "number":
        if role in ("empath", "chambermaid"):
            hi = 2
        elif role in ("chef", "clockmaker"):
            hi = n // 2
        elif role == "juggler":
            hi = 5
        else:
            hi = n
        need(is_int(v.get("number")) and 0 <= v["number"] <= hi, f"数字必须在 0–{hi}")
    elif kind == "ft":
        p = v.get("players")
        need(isinstance(p, list) and len(p) == 2 and all(is_int(x) and x in seats for x in p) and p[0] != p[1],
             "占卜师要选两名不同的玩家")
        need(isinstance(v.get("yes"), bool), "占卜师信息是 是/否")
    elif kind == "role":
        need(v.get("role") in ed_roles, "不是合法角色")
        need(role != "ravenkeeper" or (is_int(v.get("player")) and v["player"] in seats), "守鸦人要选一名玩家")
    elif kind == "granny":
        need(is_int(v.get("player")) and v["player"] in seats and v["player"] != s, "祖母要选一名其他玩家")
        need(v.get("role") in (*ed_teams["townsfolk"], *ed_teams["outsider"]), "祖母只能得知善良角色")
    elif kind == "roles_list":
        rs = v.get("roles")
        need(isinstance(rs, list) and len(rs) <= 4 and all(isinstance(r, str) and r in ed_teams["outsider"] for r in rs),
             "教父信息须为本剧本外来者列表")
    elif kind == "dream":
        need(is_int(v.get("player")) and v["player"] in seats and v["player"] != s, "筑梦师要选一名其他玩家")
        rs = v.get("roles")
        good_r = set(ed_teams["townsfolk"]) | set(ed_teams["outsider"])
        evil_r = set(ed_teams["minion"]) | set(ed_teams["demon"])
        need(isinstance(rs, list) and len(rs) == 2 and rs[0] in good_r and rs[1] in evil_r,
             "筑梦师信息须为 [善良角色, 邪恶角色]")
    elif kind == "yesno":
        need(isinstance(v.get("yes"), bool), "信息必须是 是/否")
        if role == "seamstress":
            p = v.get("players")
            need(isinstance(p, list) and len(p) == 2 and all(is_int(x) and x in seats and x != s for x in p) and p[0] != p[1],
                 "女裁缝需要两名不同的其他玩家")
    elif kind == "pair_demon":
        p = v.get("players")
        need(isinstance(p, list) and len(p) == 2 and all(is_int(x) and x in seats and x != s for x in p) and p[0] != p[1],
             "贤者需要两名不同的其他玩家")
    elif kind == "text":
        need(isinstance(v.get("text"), str) and 1 <= len(v["text"].strip()) <= 300, "文本信息需 1–300 字")
    else:
        raise RuleError(f"{role} 没有夜间信息")


def sanitize_info(role, s, v, n, ed_id="tb", info_kind=None):
    info_format(role, s, v, n, ed_id=ed_id, info_kind=info_kind)
    kind = info_kind or ALL_ROLES[role]["info"]
    if kind == "pair":
        if role == "librarian" and v.get("none") is True:
            return {"none": True}
        return {"players": [v["players"][0], v["players"][1]], "role": v["role"]}
    if kind == "number":
        return {"number": v["number"]}
    if kind == "ft":
        return {"players": [v["players"][0], v["players"][1]], "yes": v["yes"]}
    if kind == "role":
        return {"role": v["role"], **({"player": v["player"]} if role == "ravenkeeper" else {})}
    if kind == "granny":
        return {"player": v["player"], "role": v["role"]}
    if kind == "roles_list":
        return {"roles": sorted(set(v["roles"]))}
    if kind == "dream":
        return {"player": v["player"], "roles": [v["roles"][0], v["roles"][1]]}
    if kind == "yesno":
        return {"yes": v["yes"], **({"players": [v["players"][0], v["players"][1]]} if role == "seamstress" else {})}
    if kind == "pair_demon":
        return {"players": [v["players"][0], v["players"][1]]}
    return {"text": v["text"].strip()}


def info_values(role, s, n, picks=None, ed_id="tb", info_kind=None, st=None):
    ed = get_edition(ed_id)
    ed_roles = ed["roles"]
    ed_teams = ed["teams"]
    kind = info_kind or ALL_ROLES[role]["info"]
    others = [x for x in range(1, n + 1) if x != s]

    if kind == "pair":
        vs = [{"players": [a, b], "role": r} for i, a in enumerate(others) for b in others[i + 1:]
              for r in ed_teams[ALL_ROLES[role]["category"]]]
        return vs + ([{"none": True}] if role == "librarian" else [])
    if kind == "number":
        if role in ("empath", "chambermaid"):
            hi = 2
        elif role in ("chef", "clockmaker"):
            hi = n // 2
        elif role == "juggler":
            hi = 5
        else:
            hi = n
        return [{"number": x} for x in range(hi + 1)]
    if kind == "ft":
        return [{"players": list(picks), "yes": y} for y in (True, False)]
    if kind == "role":
        return [{"role": r, **({"player": picks} if role == "ravenkeeper" else {})} for r in ed_roles]
    if kind == "granny":
        good_rs = [*ed_teams["townsfolk"], *ed_teams["outsider"]]
        return [{"player": p, "role": r} for p in others for r in good_rs]
    if kind == "roles_list":
        if st is not None:
            actual = sorted(st.roles[x] for x in st.seats if team(st.roles[x]) == "outsider")
            if st.works(s):
                return [{"roles": actual}]
        outs = ed_teams["outsider"]
        res = [{"roles": []}]
        for r in outs:
            res.append({"roles": [r]})
        for i, a in enumerate(outs):
            for b in outs[i + 1:]:
                res.append({"roles": [a, b]})
        return res
    if kind == "dream":
        good_rs = [*ed_teams["townsfolk"], *ed_teams["outsider"]]
        evil_rs = [*ed_teams["minion"], *ed_teams["demon"]]
        if picks is None:
            return []
        return [{"player": picks, "roles": [g, e]} for g in good_rs for e in evil_rs]
    if kind == "yesno":
        return [{"yes": y, **({"players": list(picks)} if role == "seamstress" and picks else {})} for y in (True, False)]
    if kind == "pair_demon":
        return [{"players": [a, b]} for i, a in enumerate(others) for b in others[i + 1:]]
    return []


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
    inv = sorted(set(seats) | {x for p in (pairs or []) for x in p})
    res = set()
    for combo in product(*(evil_opts(roles[x]) for x in inv)):
        ev = dict(zip(inv, combo))
        res.add(sum(ev[a] and ev[b] for a, b in pairs) if pairs else sum(ev[x] for x in seats))
    return res


def info_true(role, s, v, roles, alive, n, red_herring, executed_role):
    """TB 真值判断（保留签名以 100% 向后兼容）。"""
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
    if st.phase == "setup":
        return {"phase": "setup", "edition": st.ed, "events": events}
    poisoned_seats = [s for s in st.seats if st.poisoned(s)]
    drunk_seats = [s for s in st.seats if st.drunk(s)]
    demons = st.demon_seats(alive_only=True)
    return {
        "edition": st.ed,
        "phase": st.phase,
        "day": st.day,
        "n": st.n,
        "names": st.names,
        "roles": st.roles,
        "alignments": st.alignments,
        "drunk_as": st.drunk_as,
        "lunatic_as": st.lunatic_as,
        "evil_twin_good": st.evil_twin_good,
        "philosopher_as": st.philosopher_as,
        "red_herring": st.red_herring,
        "bluffs": st.bluffs,
        "alive": sorted(st.alive),
        "ghost": sorted(st.ghost),
        "deaths": st.deaths,
        "poisoned": poisoned_seats[0] if poisoned_seats else None,
        "poisoned_seats": poisoned_seats,
        "drunk_seats": drunk_seats,
        "protected": next(iter(st.protected_set), None),
        "protected_seats": sorted(st.protected_set),
        "da_protected": st.da_protected,
        "witch_cursed": st.witch_cursed,
        "madness": st.madness,
        "grandchild": st.grandchild,
        "zombuul_half_dead": st.zombuul_half_dead,
        "po_charged": st.po_charged,
        "mastermind_day": st.mastermind_target_day is not None and st.day == st.mastermind_target_day,
        "vortox_active": st.vortox_active(),
        "lunatic_picks": st.lunatic_picks,
        "gossip_statements": st.gossip_statements,
        "juggler_guesses": st.juggler_guesses,
        "savant_done_today": st.savant_done_today,
        "artist_used": st.artist_used,
        "klutz_pending": st.klutz_pending,
        "moonchild_pending": st.moonchild_pending,
        "dead_minions_active": sorted(st.dead_minions_active),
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
        "demon": demons[0] if demons else None,
        "demons": demons,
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
