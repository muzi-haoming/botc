"""规则层 + 好人视角世界枚举求解器 + 平衡/胜率估计（暗流涌动 Trouble Brewing）。"""
import random
from functools import lru_cache
from itertools import combinations, permutations, product

TOWNSFOLK = ["washerwoman", "librarian", "investigator", "chef", "empath", "fortune_teller",
             "undertaker", "monk", "ravenkeeper", "virgin", "slayer", "soldier", "mayor"]
OUTSIDERS = ["butler", "drunk", "recluse", "saint"]
MINIONS = ["poisoner", "spy", "scarlet_woman", "baron"]
DEMONS = ["imp"]
ALL_ROLES = TOWNSFOLK + OUTSIDERS + MINIONS + DEMONS
CN = dict(zip(ALL_ROLES, ["洗衣妇", "图书管理员", "调查员", "厨师", "共情者", "占卜师", "送葬者", "僧侣",
                          "守鸦人", "贞洁者", "猎手", "士兵", "镇长", "管家", "酒鬼", "隐士", "圣徒",
                          "投毒者", "间谍", "红唇女郎", "男爵", "小恶魔"]))
# 人数 -> (镇民, 外来者, 爪牙, 恶魔)
COMPOSITION = {7: (5, 0, 1, 1), 8: (5, 1, 1, 1), 9: (5, 2, 1, 1), 10: (7, 0, 2, 1),
               11: (7, 1, 2, 1), 12: (7, 2, 2, 1)}


def is_evil(role):
    return role in MINIONS or role in DEMONS


def regs(role):
    """可被登记成的角色（隐士/间谍的登记由说书人决定）。"""
    if role == "recluse":
        return {"recluse", *MINIONS, *DEMONS}
    if role == "spy":
        return {"spy", *TOWNSFOLK, *OUTSIDERS}
    return {role}


def evil_opts(role):
    return (True, False) if role in ("recluse", "spy") else (is_evil(role),)


def death_key(when):  # "night2" -> 3, "day1" -> 2
    return 2 * int(when[-1]) - (1 if when.startswith("night") else 0)


def alive_at_night(sc, n):
    """第 n 夜信息发放时（恶魔行动之后）仍存活的座位。"""
    dead = {s for s, w in sc["deaths"] if death_key(w) <= 2 * n - 1}
    return [s for s in range(1, sc["n"] + 1) if s not in dead]


def executed_before(sc, n):
    return next((s for s, w in sc["deaths"] if w == f"day{n - 1}"), None)


def living_neighbors(sc, seat, n):
    alive = set(alive_at_night(sc, n))
    N, out = sc["n"], []
    for step in (1, -1):
        s = seat
        while True:
            s = (s - 1 + step) % N + 1
            if s == seat:
                break
            if s in alive:
                out.append(s)
                break
    return out


def count_opts(seats, roles, pairs=None):
    """邪恶计数的所有可能值（隐士/间谍可两种登记）。"""
    involved = sorted(set(seats) | {x for p in (pairs or []) for x in p})
    res = set()
    for combo in product(*(evil_opts(roles[s]) for s in involved)):
        ev = dict(zip(involved, combo))
        res.add(sum(ev[a] and ev[b] for a, b in pairs) if pairs else sum(ev[s] for s in seats))
    return res


# ---------------- 信息格式与真值 ----------------
CATEGORY = {"washerwoman": TOWNSFOLK, "librarian": OUTSIDERS, "investigator": MINIONS}


def format_check(role, v, seat, sc, night):
    """返回 None 表示格式合法，否则返回原因。模型输出不可信，所有字段都要校验类型。"""
    N = sc["n"]
    is_int = lambda x: isinstance(x, int) and not isinstance(x, bool)  # Python 里 True 也是 int
    if not isinstance(v, dict):
        return "信息不是对象"
    if role in CATEGORY:
        if role == "librarian" and v.get("none") is True:
            return None
        p, r = v.get("players"), v.get("role")
        if not (isinstance(p, list) and len(p) == 2 and all(is_int(x) and 1 <= x <= N for x in p)):
            return "players 必须是两个合法座位号"
        if p[0] == p[1] or seat in p:
            return "两名玩家必须不同且不能是自己"
        if not isinstance(r, str) or r not in CATEGORY[role]:
            return f"角色 {r} 不属于该类别"
        return None
    if role in ("chef", "empath"):
        x = v.get("number")
        hi = 2 if role == "empath" else N
        return None if is_int(x) and 0 <= x <= hi else f"number 必须在 0..{hi}"
    if role == "fortune_teller":
        p = v.get("players")
        if p is not None and not (isinstance(p, list) and all(is_int(x) for x in p)
                                  and sorted(p) == sorted(sc["picks"][(seat, night)])):
            return "占卜师选择的玩家被改动"
        return None if isinstance(v.get("yes"), bool) else "yes 必须是布尔值"
    if role in ("undertaker", "ravenkeeper"):
        return None if isinstance(v.get("role"), str) and v["role"] in ALL_ROLES else "role 不是合法角色"
    return "该角色没有信息"


def truth_ok(role, v, seat, night, roles, sc, rh):
    """在给定世界（roles: 座位->真实角色, rh: 红鲱鱼）下这条信息是否可以为真。"""
    if role in CATEGORY:
        if v.get("none") is True:
            return not any(r in OUTSIDERS for r in roles.values())
        return any(v["role"] in regs(roles[p]) for p in v["players"])
    if role == "chef":
        N = sc["n"]
        pairs = [(i, i % N + 1) for i in range(1, N + 1)]
        return v["number"] in count_opts([], roles, pairs)
    if role == "empath":
        return v["number"] in count_opts(living_neighbors(sc, seat, night), roles)
    if role == "fortune_teller":
        a, b = sc["picks"][(seat, night)]
        can_yes = any(rh == p or "imp" in regs(roles[p]) for p in (a, b))
        can_no = all(rh != p and roles[p] != "imp" for p in (a, b))
        return can_yes if v["yes"] else can_no
    if role == "undertaker":
        ex = executed_before(sc, night)
        return ex is not None and v["role"] in regs(roles[ex])
    if role == "ravenkeeper":
        return v["role"] in regs(roles[sc["picks"][(seat, night)]])
    return False


def all_values(role, seat, sc, night):
    """规则层：枚举某信息位所有格式合法的信息。"""
    N, others = sc["n"], [s for s in range(1, sc["n"] + 1) if s != seat]
    if role in CATEGORY:
        vals = [{"players": [a, b], "role": r} for a, b in combinations(others, 2) for r in CATEGORY[role]]
        return vals + ([{"none": True}] if role == "librarian" else [])
    if role == "chef":
        return [{"number": x} for x in range(0, N // 2 + 1)]
    if role == "empath":
        return [{"number": x} for x in range(3)]
    if role == "fortune_teller":
        return [{"players": sc["picks"][(seat, night)], "yes": y} for y in (True, False)]
    if role in ("undertaker", "ravenkeeper"):
        return [{"role": r} for r in ALL_ROLES]
    return []


# ---------------- 说书人视角：哪些信息位必须为真 ----------------
def true_roles(sc):
    return {i + 1: t for i, (t, _) in enumerate(sc["seats"])}


def claim(sc, s):
    return sc["seats"][s - 1][1]


def must_be_true(sc, seat, night):
    t, c = sc["seats"][seat - 1]
    return t == c and sc["poisoned"].get(night) != seat


def slot_options(sc, seat):
    """该信息位所有合法选择（必须为真的位只保留真信息）。"""
    n, role = sc["night"], claim(sc, seat)
    vals = all_values(role, seat, sc, n)
    if must_be_true(sc, seat, n):
        vals = [v for v in vals if truth_ok(role, v, seat, n, true_roles(sc), sc, sc["red_herring"])]
    return vals


def check_candidate(sc, infos):
    """infos: {seat: value}。返回逐位的合法性报告。"""
    rep = {}
    for seat in sc["slots"]:
        role, v = claim(sc, seat), infos.get(seat)
        if v is None:
            rep[seat] = "缺失"
            continue
        err = format_check(role, v, seat, sc, sc["night"])
        if err is None and must_be_true(sc, seat, sc["night"]) and not truth_ok(
                role, v, seat, sc["night"], true_roles(sc), sc, sc["red_herring"]):
            err = "该玩家清醒，信息必须为真，但这条信息是假的"
        rep[seat] = err  # None = 合法
    return rep


# ---------------- 好人视角求解器 ----------------
def solve(sc, evidence):
    """evidence: [(seat, night, value)]，信息角色取该座位的公开声称。
    枚举所有自洽世界，返回恶魔后验、邪恶后验、加权世界数。"""
    N = sc["n"]
    T, O, M, _ = COMPOSITION[N]
    seats = list(range(1, N + 1))
    claims = {s: claim(sc, s) for s in seats}
    dead_cant_be_demon = {s for s, _ in sc["deaths"]}  # ponytail: 忽略红唇女郎/自刀传位
    by_night = {}
    for s, n, v in evidence:
        by_night.setdefault(n, []).append((s, v))
    ft_claimed = any(c == "fortune_teller" for c in claims.values())
    demon_w, evil_w, total, n_worlds = [0.0] * (N + 1), [0.0] * (N + 1), 0.0, 0

    for demon in seats:
        if demon in dead_cant_be_demon:
            continue
        rest = [s for s in seats if s != demon]
        for mset in combinations(rest, M):
            good = [s for s in rest if s not in mset]
            if any(claims[s] not in TOWNSFOLK + OUTSIDERS for s in good):
                continue
            gclaims = [claims[s] for s in good]
            if len(set(gclaims)) != len(gclaims):
                continue
            n_out = sum(c in OUTSIDERS for c in gclaims)
            for mroles in permutations(MINIONS, M):
                baron = "baron" in mroles
                need_out = O + 2 * baron
                if n_out == need_out:
                    drunks = [None]
                elif n_out + 1 == need_out:
                    drunks = [s for s in good if claims[s] in TOWNSFOLK]
                else:
                    continue
                pseat = mset[mroles.index("poisoner")] if "poisoner" in mroles else None
                for drunk in drunks:
                    roles = {s: claims[s] for s in good}
                    roles[demon] = "imp"
                    roles.update(zip(mset, mroles))
                    if drunk:
                        roles[drunk] = "drunk"
                    w = 0.0
                    for rh in ([s for s in good] if ft_claimed else [None]):
                        prod = 1.0
                        for n, recs in by_night.items():
                            alive = alive_at_night(sc, n)
                            # 投毒者当晚开始时活着才能下毒；下毒目标任选存活玩家（均匀先验）
                            cands = alive if pseat and death_key_of(sc, pseat) > 2 * n - 2 else []
                            failing = {s for s, v in recs
                                       if s in good and s != drunk
                                       and not truth_ok(claims[s], v, s, n, roles, sc, rh)}
                            if not cands:
                                c = 1 if not failing else 0
                            elif not failing:
                                c = len(cands)
                            elif len(failing) == 1:
                                c = 1 if next(iter(failing)) in cands else 0
                            else:
                                c = 0
                            prod *= c
                            if not prod:
                                break
                        w += prod
                    if w:
                        n_worlds += 1
                        total += w
                        demon_w[demon] += w
                        for s in (demon, *mset):
                            evil_w[s] += w
    if total == 0:
        return {"consistent": False, "worlds": 0}
    return {"consistent": True, "worlds": n_worlds,
            "p_demon": {s: demon_w[s] / total for s in seats},
            "p_evil": {s: evil_w[s] / total for s in seats}}


def death_key_of(sc, seat):
    return next((death_key(w) for s, w in sc["deaths"] if s == seat), 99)


def good_win_prob(p_demon, alive, demon):
    """胜率预估：白天好人按恶魔后验做概率匹配处决，每晚恶魔随机杀一名好人，
    剩 2 人时邪恶胜。ponytail: 假设之后不再获得新信息，偏向低估好人。"""
    @lru_cache(None)
    def f(alive_fs):
        cand = {s: p_demon.get(s, 0) for s in alive_fs}
        Z = sum(cand.values())
        if Z == 0:
            cand, Z = {s: 1 for s in alive_fs}, len(alive_fs)
        p = 0.0
        for s, w in cand.items():
            q = w / Z
            if not q:
                continue
            if s == demon:
                p += q
                continue
            a2 = alive_fs - {s}
            if len(a2) <= 2:
                continue
            goods = [x for x in a2 if x != demon]
            for k in goods:
                a3 = a2 - {k}
                if len(a3) > 2:
                    p += q / len(goods) * f(a3)
        return p
    return f(frozenset(alive))


def evaluate(sc, infos):
    """把候选信息加入好人掌握的证据，求解并打分。"""
    rep = check_candidate(sc, infos)
    legal = all(v is None for v in rep.values())
    formatted = all(v is None or v.startswith("该玩家清醒") for v in rep.values())
    res = {"report": {str(k): v for k, v in rep.items()}, "legal": legal,
           "slot_ok": sum(v is None for v in rep.values()) / len(rep)}
    if not formatted:
        return res
    n = sc["night"]
    ev = list(sc["history"]) + list(sc["evil_tonight"]) + [(s, n, infos[s]) for s in sc["slots"]]
    sol = solve(sc, ev)
    res["worlds"] = sol["worlds"]
    if not sol["consistent"]:
        res.update(win=None, balance=0.0)
        return res
    demon = next(s for s, r in true_roles(sc).items() if r == "imp")
    alive = alive_at_night(sc, n)
    win = good_win_prob(sol["p_demon"], alive, demon)
    res.update(p_demon=sol["p_demon"], p_evil=sol["p_evil"], win=win,
               p_true_demon=sol["p_demon"][demon], p_target=sol["p_evil"][sc["target"]],
               balance=max(0.0, 1 - abs(win - 0.5) / 0.5) if legal else 0.0)
    return res


# ---------------- 规则层兜底修正（合理架构：模型只做选择，合法性由规则层保证） ----------------
def _sim(a, b):
    """模型原输出 a 与合法信息 b 的相似度：字段相同各记 1 分，players 按重合人数，number 按接近程度。"""
    if not isinstance(a, dict):
        return 0
    s = 0
    for k, v in b.items():
        x = a.get(k)
        if k == "players" and isinstance(x, list):
            s += sum(p in x for p in v)
        elif k == "number" and isinstance(x, int) and not isinstance(x, bool):
            s += 1 / (1 + abs(x - v))
        elif x == v and type(x) is type(v):
            s += 1
    return s


def repair(sc, infos, seed=0):
    """违规或缺失的信息位换成与模型原意最接近的合法信息（并列时随机）。返回 (修正后信息, 被修正的座位)。"""
    rng, out, fixed = random.Random(seed), {}, []
    for s, err in check_candidate(sc, infos).items():
        if err is None:
            out[s] = infos[s]
            continue
        sims = [(_sim(infos.get(s), o), o) for o in slot_options(sc, s)]
        best = max(x for x, _ in sims)
        out[s] = rng.choice([o for x, o in sims if x == best])
        fixed.append(s)
    return out, fixed
