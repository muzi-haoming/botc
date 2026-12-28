"""《梦殒春宵》博学者（Savant）10 大类精准真假断言引擎（OOP 抽象基类 + 注册表架构）。

设计原则：
1. 零幻觉：每一条真话/假话都由当前 State 100% 精确计算真假值，绝不交给大模型瞎数。
2. 防“一眼假”：所有历史/夜间类命题自带前置门控（Precondition），第 1 天不会出不可能发生的假话。
3. 多维度平衡：覆盖阵营分布、座位关系、角色构成、人数统计、醉毒、夜间行动、死亡处决、能力交互、复合约束、历史公开事件 10 大类。
"""
from __future__ import annotations

from abc import ABC, abstractmethod
import random

from roles import CN, is_demon, team


def _orig_neighbors(s: int, n: int) -> tuple[int, int]:
    """按原始座位返回左右两邻座（不跳过死者，符合博学者官方约定）。"""
    left = (s - 2) % n + 1
    right = s % n + 1
    return left, right


def _item(cat: str, text: str, is_true: bool, strength: str = "mid") -> dict:
    return {"cat": cat, "text": text, "is_true": bool(is_true), "strength": strength}


class FactRule(ABC):
    """博学者断言规则抽象基类：每个子类负责一类维度的精准求值与候选生成。"""

    cat_id: int = 0
    cat_cn: str = ""

    def applies(self, st, seat: int) -> bool:
        return True

    @abstractmethod
    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        """返回若干条已精确判定真假的命题列表。"""


class AlignmentDistRule(FactRule):
    cat_id = 1
    cat_cn = "阵营分布"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        l, r = _orig_neighbors(seat, st.n)
        out.append(_item(self.cat_cn, "你的两名邻座阵营不同。", st.seat_is_evil(l) != st.seat_is_evil(r), "mid"))

        adj_evil = any(st.seat_is_evil(i) and st.seat_is_evil(i % st.n + 1) for i in st.seats)
        out.append(_item(self.cat_cn, "至少两名邪恶玩家相邻而坐。", adj_evil, "mid"))

        dead = [x for x in st.seats if x not in st.alive]
        if dead:
            all_good_dead = all(not st.seat_is_evil(x) for x in dead)
            out.append(_item(self.cat_cn, "当前已死亡的玩家全是善良阵营。", all_good_dead, "mid"))

        evil_tf = any(team(st.roles[x]) == "townsfolk" and st.seat_is_evil(x) for x in st.seats)
        if evil_tf or st.day >= 2:
            out.append(_item(self.cat_cn, "场上至少有一名镇民是邪恶阵营。", evil_tf, "high"))
        return out


class SeatRelationRule(FactRule):
    cat_id = 2
    cat_cn = "座位关系"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        demons = st.demon_seats(alive_only=True) or st.demon_seats(alive_only=False)
        if demons:
            d = demons[0]
            dl, dr = _orig_neighbors(d, st.n)
            between_tf = team(st.roles[dl]) == "townsfolk" and team(st.roles[dr]) == "townsfolk"
            out.append(_item(self.cat_cn, "恶魔正坐在两名镇民之间。", between_tf, "mid"))

            # 最短路径中间隔几人（相邻=0人，距离2=恰好隔1人）
            between_cnt = max(0, st.seat_distance(seat, d) - 1)
            if d != seat:
                true_txt = "你与恶魔正相邻而坐。" if between_cnt == 0 else f"按最短座位路径，你与恶魔之间恰好隔 {between_cnt} 人。"
                out.append(_item(self.cat_cn, true_txt, True, "high"))
                fake_cands = [k for k in range(0, max(1, st.n // 2)) if k != between_cnt]
                if fake_cands:
                    fk = rng.choice(fake_cands)
                    fake_txt = "你与恶魔正相邻而坐。" if fk == 0 else f"按最短座位路径，你与恶魔之间恰好隔 {fk} 人。"
                    out.append(_item(self.cat_cn, fake_txt, False, "high"))

            # 至少一名爪牙与恶魔拥有同一名邻座（最短距离 == 2）
            minions = [x for x in st.seats if team(st.roles[x]) == "minion"]
            d_nbs = set(_orig_neighbors(d, st.n))
            shared_nb = any(bool(d_nbs & set(_orig_neighbors(m, st.n))) for m in minions)
            out.append(_item(self.cat_cn, "至少有一名爪牙与恶魔拥有同一名邻座。", shared_nb, "mid"))

        # 挑一对相邻或间隔的座位判断阵营是否相同（生成 1 真 1 假）
        others = [x for x in st.seats if x != seat]
        if len(others) >= 2:
            pairs = [(a, b) for i, a in enumerate(others) for b in others[i + 1:]]
            rng.shuffle(pairs)
            same_p = next(((a, b) for a, b in pairs if st.seat_is_evil(a) == st.seat_is_evil(b)), None)
            diff_p = next(((a, b) for a, b in pairs if st.seat_is_evil(a) != st.seat_is_evil(b)), None)
            if same_p:
                out.append(_item(self.cat_cn, f"{same_p[0]}号和{same_p[1]}号玩家的阵营相同。", True, "mid"))
            if diff_p:
                out.append(_item(self.cat_cn, f"{diff_p[0]}号和{diff_p[1]}号玩家的阵营相同。", False, "mid"))
        return out


class RoleMakeupRule(FactRule):
    cat_id = 3
    cat_cn = "角色构成"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        in_play = set(st.roles.values())
        # 从本剧本非博学者的角色中抽 1 个在场、1 个不在场（优先镇民/爪牙/外来者）
        pool_in = [r for r in in_play if r != "savant" and not is_demon(r)]
        pool_out = [r for r in st.ed_roles if r not in in_play and not is_demon(r)]
        if pool_in:
            r_in = rng.choice(pool_in)
            out.append(_item(self.cat_cn, f"{CN[r_in]}在场。", True, "mid"))
        if pool_out:
            r_out = rng.choice(pool_out)
            out.append(_item(self.cat_cn, f"{CN[r_out]}在场。", False, "mid"))

        # X 号玩家是一名外来者（1 真 1 假）
        outs = [x for x in st.seats if team(st.roles[x]) == "outsider" and x != seat]
        non_outs = [x for x in st.seats if team(st.roles[x]) != "outsider" and x != seat]
        if outs:
            s_o = rng.choice(outs)
            out.append(_item(self.cat_cn, f"{s_o}号玩家是一名外来者。", True, "high"))
        if non_outs:
            s_no = rng.choice(non_outs)
            out.append(_item(self.cat_cn, f"{s_no}号玩家是一名外来者。", False, "high"))

        if st.bluffs:
            bluff_has_out = any(team(b) == "outsider" for b in st.bluffs)
            out.append(_item(self.cat_cn, "恶魔最初拿到的伪装中包含外来者。", bluff_has_out, "low"))
        return out


class CountStatRule(FactRule):
    cat_id = 4
    cat_cn = "人数统计"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        init_outs = sum(1 for r in getattr(st, "init_roles", st.roles).values() if team(r) == "outsider")
        out.append(_item(self.cat_cn, f"游戏开始时场上恰好有 {init_outs} 名外来者。", True, "mid"))
        alt_o = init_outs + 1 if init_outs == 0 else init_outs - 1
        out.append(_item(self.cat_cn, f"游戏开始时场上恰好有 {alt_o} 名外来者。", False, "mid"))

        alive_minions = sum(1 for x in st.alive if team(st.roles[x]) == "minion")
        out.append(_item(self.cat_cn, f"当前恰好有 {alive_minions} 名爪牙存活。", True, "mid"))
        alt_m = alive_minions + 1 if alive_minions == 0 else alive_minions - 1
        out.append(_item(self.cat_cn, f"当前恰好有 {alt_m} 名爪牙存活。", False, "mid"))

        alive_good = sum(1 for x in st.alive if not st.seat_is_evil(x))
        alive_evil = sum(1 for x in st.alive if st.seat_is_evil(x))
        out.append(_item(self.cat_cn, "当前存活善良人数至少是存活邪恶人数的两倍。", alive_good >= 2 * alive_evil, "low"))

        dead = [x for x in st.seats if x not in st.alive]
        if dead:
            dead_out = sum(1 for x in dead if team(st.roles[x]) == "outsider")
            dead_min = sum(1 for x in dead if team(st.roles[x]) == "minion")
            out.append(_item(self.cat_cn, "已死亡的外来者和爪牙人数相同。", dead_out == dead_min, "low"))
        return out


class DrunkPoisonRule(FactRule):
    cat_id = 5
    cat_cn = "醉酒与中毒"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        poisoned_tf = getattr(st, "last_night_poisoned_tf", False) or any(
            team(st.roles[x]) == "townsfolk" and st.poisoned(x) for x in st.seats
        )
        out.append(_item(self.cat_cn, "昨晚至少有一名镇民处于中毒状态。", poisoned_tf, "mid"))

        outs = [x for x in st.seats if team(st.roles[x]) == "outsider"]
        if outs:
            all_outs_healthy = all(st.works(x) for x in outs)
            out.append(_item(self.cat_cn, "当前所有外来者都清醒且健康。", all_outs_healthy, "low"))

        any_drunk = any(st.drunk(x) for x in st.seats)
        out.append(_item(self.cat_cn, "当前场上至少有一名玩家处于醉酒状态。", any_drunk, "mid"))
        return out


class NightActionRule(FactRule):
    cat_id = 6
    cat_cn = "夜间行动"

    def applies(self, st, seat: int) -> bool:
        return st.day >= 2

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        l, r = _orig_neighbors(seat, st.n)
        demon_tgs = getattr(st, "last_night_demon_targets", [])
        hit_nb = any(t in (l, r) for t in demon_tgs)
        out.append(_item(self.cat_cn, "昨晚恶魔选择了你的邻座之一。", hit_nb, "high"))

        t_counts = getattr(st, "last_night_target_counts", {})
        multi_hit = any(cnt >= 2 for cnt in t_counts.values())
        out.append(_item(self.cat_cn, "昨晚有玩家被两种或以上的角色能力选中。", multi_hit, "mid"))

        first_w = getattr(st, "last_night_first_woken", None)
        if first_w is not None:
            out.append(_item(self.cat_cn, "昨晚首位因自身能力被唤醒的玩家是善良的。", not st.seat_is_evil(first_w), "mid"))

        self_good = getattr(st, "last_night_self_targeted_good", False)
        out.append(_item(self.cat_cn, "昨晚有一名善良玩家用能力选择了自己。", self_good, "low"))
        return out


class DeathExecRule(FactRule):
    cat_id = 7
    cat_cn = "死亡与处决"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        first_role = getattr(st, "first_executed_init_role", None)
        if first_role is not None:
            out.append(_item(self.cat_cn, "本局首位被处决的玩家是外来者。", team(first_role) == "outsider", "mid"))

        if st.day >= 2:
            demon_tgs = set(getattr(st, "last_night_demon_targets", []))
            night_deaths = [s for s, ph, d, _ in st.deaths if ph == "night" and d == st.day]
            non_demon_kill = any(s not in demon_tgs for s in night_deaths)
            out.append(_item(self.cat_cn, "昨晚有人在未被恶魔选中的情况下死亡。", non_demon_kill, "mid"))
        return out


class AbilityInteractRule(FactRule):
    cat_id = 8
    cat_cn = "能力交互"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        cm_true = getattr(st, "clockmaker_first_night_true", None)
        if cm_true is not None:
            out.append(_item(self.cat_cn, "钟表匠首夜获得的信息是正确的。", cm_true, "high"))

        if st.day >= 2:
            ph_changed = getattr(st, "pit_hag_changed_last_night", False)
            out.append(_item(self.cat_cn, "昨晚有玩家因麻脸巫婆的能力改变了角色。", ph_changed, "high"))

        dead_active = bool(getattr(st, "dead_minions_active", set()))
        if dead_active or any(x not in st.alive for x in st.seats):
            out.append(_item(self.cat_cn, "某名死者的能力目前仍可影响存活玩家。", dead_active, "mid"))
        return out


class CompoundRule(FactRule):
    cat_id = 9
    cat_cn = "复合约束"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        others = [x for x in st.seats if x != seat]
        if len(others) >= 3:
            sample = sorted(rng.sample(others, 3))
            types = {team(st.roles[x]) for x in sample}
            out.append(_item(self.cat_cn, f"{sample[0]}号、{sample[1]}号、{sample[2]}号玩家中至少包含两种角色类型。", len(types) >= 2, "mid"))

        outs = [x for x in st.seats if team(st.roles[x]) == "outsider"]
        if outs:
            every_out_adj_evil = all(any(st.seat_is_evil(nb) for nb in _orig_neighbors(o, st.n)) for o in outs)
            out.append(_item(self.cat_cn, "场上每名外来者都与至少一名邪恶玩家相邻。", every_out_adj_evil, "mid"))

        dead = [x for x in st.seats if x not in st.alive]
        if dead:
            alive_minions = [x for x in st.alive if team(st.roles[x]) == "minion"]
            min_adj_dead = any(any(nb not in st.alive for nb in _orig_neighbors(m, st.n)) for m in alive_minions)
            out.append(_item(self.cat_cn, "至少有一名存活爪牙与死者相邻而坐。", min_adj_dead, "mid"))
        return out


class HistoryPublicRule(FactRule):
    cat_id = 10
    cat_cn = "历史与公开事件"

    def generate(self, st, seat: int, rng: random.Random) -> list[dict]:
        out = []
        changed = getattr(st, "had_alignment_change", False)
        if changed or st.day >= 2:
            out.append(_item(self.cat_cn, "本局游戏至今有人改变过阵营。", changed, "high"))

        first_nom = getattr(st, "prev_day_first_nominator", None)
        if first_nom is not None:
            out.append(_item(self.cat_cn, "昨天首位发起公开提名的玩家是善良的。", not st.seat_is_evil(first_nom), "mid"))

        last_voter = getattr(st, "prev_day_last_yes_voter", None)
        if last_voter is not None:
            out.append(_item(self.cat_cn, "昨天最后投出赞成票的玩家是邪恶的。", st.seat_is_evil(last_voter), "mid"))
        return out


SAVANT_RULES: list[FactRule] = [
    AlignmentDistRule(),
    SeatRelationRule(),
    RoleMakeupRule(),
    CountStatRule(),
    DrunkPoisonRule(),
    NightActionRule(),
    DeathExecRule(),
    AbilityInteractRule(),
    CompoundRule(),
    HistoryPublicRule(),
]


def build_savant_pool(st, seat: int, seed=None) -> dict:
    """运行全部 10 大类规则，输出去重、类别均衡、100% 真值精确验证的真话池与假话池。"""
    rng = random.Random(seed)
    truths, lies = [], []
    seen = set()
    for rule in SAVANT_RULES:
        if not rule.applies(st, seat):
            continue
        for it in rule.generate(st, seat, rng):
            if it["text"] in seen:
                continue
            seen.add(it["text"])
            (truths if it["is_true"] else lies).append(it)

    # 极端残局兜底：保证至少各有 2 条绝对精确的真/假命题
    if len(truths) < 2:
        d_cnt = sum(1 for x in st.alive if st.seat_is_evil(x))
        truths.append(_item("人数统计", f"当前存活玩家中共有 {d_cnt} 名邪恶玩家。", True, "mid"))
    if len(lies) < 2:
        d_cnt = sum(1 for x in st.alive if st.seat_is_evil(x))
        lies.append(_item("人数统计", f"当前存活玩家中共有 {d_cnt + 1} 名邪恶玩家。", False, "mid"))

    rng.shuffle(truths)
    rng.shuffle(lies)

    # 类别多样化优先排序，避免备选池全挤在同一个维度
    def diversify(items: list[dict], limit: int) -> list[dict]:
        picked, rest, used_cats = [], [], set()
        for x in items:
            if x["cat"] not in used_cats:
                used_cats.add(x["cat"])
                picked.append(x)
            else:
                rest.append(x)
        return (picked + rest)[:limit]

    t_list = diversify(truths, 12)
    l_list = diversify(lies, 12)
    for idx, x in enumerate(t_list, 1):
        x["id"] = f"T{idx}"
    for idx, x in enumerate(l_list, 1):
        x["id"] = f"L{idx}"
    return {"truths": t_list, "lies": l_list}


def pick_balanced_pair(pool: dict, rng: random.Random, *, all_false: bool = False, exclude_texts: set[str] | None = None) -> dict:
    """从真假池挑选类别不同、强度匹配、避开已排斥句子的高质量双声明。"""
    excl = exclude_texts or set()
    if all_false:
        cands = [x for x in pool["lies"] if x["text"] not in excl] or pool["lies"]
        if len(cands) >= 2:
            a = cands[0]
            b = next((x for x in cands[1:] if x["cat"] != a["cat"]), cands[1])
            return {
                "truth": a["text"],
                "lie": b["text"],
                "reason": f"涡流/醉毒生效：从「{a['cat']}」与「{b['cat']}」中各挑一条合理假句组合（可直接点选下方备选池替换）",
                "source": "fallback",
            }
        x = cands[0]
        return {"truth": x["text"], "lie": x["text"], "reason": "涡流/醉毒生效：本地规则生成双假句", "source": "fallback"}

    ts = [x for x in pool["truths"] if x["text"] not in excl] or pool["truths"]
    ls = [x for x in pool["lies"] if x["text"] not in excl] or pool["lies"]
    # 优先选强度一致且类别不同的真假配对，推理对称感最佳
    best_pairs = [(t, l) for t in ts[:6] for l in ls[:6] if t["cat"] != l["cat"] and t["strength"] == l["strength"]]
    if not best_pairs:
        best_pairs = [(t, l) for t in ts[:6] for l in ls[:6] if t["cat"] != l["cat"]]
    if not best_pairs:
        best_pairs = [(ts[0], ls[0])]
    t, l = rng.choice(best_pairs[:5])
    return {
        "truth": t["text"],
        "lie": l["text"],
        "reason": f"引擎精准配对：真句取自「{t['cat']}」、假句取自「{l['cat']}」，信息量势均力敌且防一眼假。",
        "source": "fallback",
    }
