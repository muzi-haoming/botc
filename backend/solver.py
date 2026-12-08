"""好人视角求解器：只看公开信息（人数、死亡/处决/提名/开枪、公开信息板），枚举所有自洽的“世界”，
输出每个座位此刻是恶魔 / 属于邪恶阵营的后验概率。

世界 = 开局身份分配 + 红鲱鱼 + 每晚投毒目标 + 恶魔转移（自刀传位 / 红唇女郎接任）。
先验：身份分配均匀；红鲱鱼在好人中均匀；投毒目标在所有座位中均匀；传位在存活爪牙中均匀；
邪恶玩家的伪装在所有好人角色中均匀（似然 1/17），酒鬼以为的角色在不在场的镇民中均匀。
（不给声称加似然的话，“声称 X 的好人必须真是 X”要付出约 1/13 的代价、而撒谎的邪恶不付，会把所有声称者推向邪恶。）
醉酒 / 中毒的信息、邪恶玩家的声称不构成约束（说书人 / 邪恶可以任意编）。

建模假设：
- 好人如实声称自己（以为）的角色和信息；邪恶玩家的声称不构成约束。
- 未声称的好人座位：外来者逐个枚举；镇民用“通配”（未被占用的镇民之一），权重乘以可能的排列数。
- ponytail: 不检查夜里死亡是否可行（士兵、僧侣保护、平安夜、镇长替死落到谁身上），
  也不把投票模式当证据，这些约束只会让自洽世界变少，忽略它们只会让结果偏保守（世界偏多）。

时间预算内没枚举完就停：外层（恶魔 + 爪牙分配）是随机打乱后遍历的，已遍历部分是均匀子样本，
结果标为近似（exact=False，coverage = 已遍历比例）。
"""
import random
import time
from itertools import combinations, permutations
from math import perm

from game import info_true
from roles import BY_TEAM, COMPOSITION, is_evil, team

TF, OUT, MIN = BY_TEAM["townsfolk"], BY_TEAM["outsider"], BY_TEAM["minion"]
BLUFF_P = 1 / (len(TF) + len(OUT))


def public_view(st):
    """从对局状态提取好人能看到的一切。不含任何真实身份。夜里调用时，把今晚已发生的死亡当作天亮会公开的。"""
    items, first_nom, first_shot = [], set(), set()
    public = list(st.public)
    if st.phase == "night":
        public.append(("night", st.day, [s for s, ph, d, _ in st.deaths if ph == "night" and d == st.day]))
    for e in public:
        if e[0] == "nom":  # 只有第一次被提名可能触发贞洁者
            if e[3] in first_nom:
                continue
            first_nom.add(e[3])
        if e[0] == "shot":  # 猎手每局一次：只有每个座位第一次开枪可能是真猎手在用技能
            if e[2] in first_shot:
                continue
            first_shot.add(e[2])
        items.append(e)
    return {"n": st.n, "items": items, "claims": dict(st.claims), "reports": dict(st.reports)}


def _compile(view):
    """按夜分组：每夜 = 夜里死者 + 当夜被报告的信息 + 次日白天的公开事件。"""
    claims, nights = view["claims"], []
    by_night = {}
    for (s, k), (r, v) in view["reports"].items():
        if claims.get(s) == r:  # 改口后，旧角色下报的信息作废
            by_night.setdefault(k, []).append((s, r, v))
    for e in view["items"]:
        if e[0] == "night":
            nights.append({"k": e[1], "deaths": e[2], "reports": by_night.get(e[1], []), "day": []})
        else:
            nights[-1]["day"].append(e)
    for N in nights:  # 投毒目标只有落在这些座位上才影响结果，其余座位合并成一个分支
        N["rel"] = {s for s, _, _ in N["reports"]} | {e[3] if e[0] == "nom" else e[2] for e in N["day"]}
    return nights


def _good_assignments(claims, good, To, Oo):
    """给好人座位分配角色。产出 (座位->角色, 权重)。声称的镇民可能是酒鬼。"""
    claimed = [s for s in good if s in claims]
    if any(is_evil(claims[s]) for s in claimed):
        return
    cr = [claims[s] for s in claimed]
    if len(set(cr)) != len(cr):
        return
    U = [s for s in good if s not in claims]
    claimed_tf = [s for s in claimed if team(claims[s]) == "townsfolk"]
    for drunk in [None] + claimed_tf:
        base = {s: ("drunk" if s == drunk else claims[s]) for s in claimed}
        used_out = {r for r in base.values() if team(r) == "outsider"}
        if drunk and "drunk" in cr:
            continue
        k_out = Oo - len(used_out)
        n_tf = len(claimed_tf) - (drunk is not None)
        w = len(U) - k_out
        if k_out < 0 or w < 0 or n_tf + w != To:
            continue
        pool = frozenset(r for r in TF if r not in cr)  # 酒鬼以为的镇民不在场，也不在通配池里
        mult = perm(len(pool), w)
        if not mult:
            continue
        if drunk:  # 酒鬼以为自己是哪个镇民：在不在场的镇民中均匀
            mult /= len(TF) - To
        for out_seats in combinations(U, k_out):
            for out_roles in permutations([r for r in OUT if r not in used_out], k_out):
                if drunk and "drunk" in out_roles:
                    continue
                roles = dict(base)
                roles.update(zip(out_seats, out_roles))
                roles.update({s: pool for s in U if s not in out_seats})
                yield roles, mult


def solve(view, budget=2.0, seed=0):
    t0 = time.perf_counter()
    n, claims = view["n"], view["claims"]
    T, O, M, _ = COMPOSITION[n]
    seats = range(1, n + 1)
    nights = _compile(view)
    outer = [(d, ms, mr) for d in seats for ms in combinations([x for x in seats if x != d], M)
             for mr in permutations(MIN, M)]
    random.Random(seed).shuffle(outer)

    demon_w, evil_w = [0.0] * (n + 1), [0.0] * (n + 1)
    total, worlds, done = 0.0, 0, 0
    for d, ms, mr in outer:
        if time.perf_counter() - t0 > budget:
            break
        done += 1
        evil = {d, *ms}
        good = [s for s in seats if s not in evil]
        To, Oo = (T - 2, O + 2) if "baron" in mr else (T, O)
        bluff_w = BLUFF_P ** sum(s in claims for s in evil)  # 邪恶玩家的伪装声称
        for groles, mult in _good_assignments(claims, good, To, Oo):
            mult *= bluff_w
            roles0 = {**groles, d: "imp", **dict(zip(ms, mr))}
            free = frozenset(s for s, r in roles0.items() if is_evil(r) or r == "drunk")  # 信息不受约束的座位
            # 红鲱鱼只有落在清醒占卜师查过的人身上才有影响，其余好人合并成一个分支
            hit = {x for N in nights for s, r, v in N["reports"] if r == "fortune_teller" and s not in free
                   for x in v["players"] if x in good}
            rhs = [(x, 1.0) for x in hit] + [(None, float(len(good) - len(hit)))]
            res = {}
            for rh, rw in rhs:
                if not rw:
                    continue
                for h, w in _walk(nights, 0, roles0, n, rh, d, frozenset(seats), None, free).items():
                    res[h] = res.get(h, 0.0) + w * mult * rw / len(good)
            if res:
                worlds += 1
                for h, w in res.items():
                    total += w
                    demon_w[h] += w
                    for s in evil:
                        evil_w[s] += w
    out = {"consistent": total > 0, "worlds": worlds, "exact": done == len(outer),
           "coverage": done / len(outer), "seconds": time.perf_counter() - t0}
    if total:
        out["p_demon"] = {s: demon_w[s] / total for s in seats}
        out["p_evil"] = {s: evil_w[s] / total for s in seats}
    return out


def _walk(nights, i, roles0, n, rh, holder, alive, ex_role, free):
    """逐夜推进一个世界，返回 {此刻的恶魔座位: 似然}。holder = 当前恶魔，ex_role = 前一天被处决者的角色。"""
    if i == len(nights):
        return {holder: 1.0}
    N = nights[i]
    pz = next((s for s, r in roles0.items() if r == "poisoner"), None)
    if pz is not None and pz in alive and pz != holder:
        rel = N["rel"] & alive
        opts = [(x, 1.0) for x in rel] + [(None, float(n - len(rel)))]
        norm = n  # 投毒目标在所有座位中均匀（毒死人 = 没毒到任何有影响的人）
    else:
        opts, norm = [(None, 1.0)], 1
    out, failing = {}, {}
    for p, m in opts:
        if not m:
            continue
        for h2, a2, w2 in _night_deaths(roles0, holder, alive, N["deaths"], p):
            if (h2, a2) not in failing:  # 与投毒目标无关，只算一次；中毒者的信息可以为假
                roles = {**roles0, h2: "imp"}
                failing[h2, a2] = {s for s, r, v in N["reports"]
                                   if s not in free and not info_true(r, s, v, roles, a2, n, rh, ex_role)}
            f = failing[h2, a2]
            if f and f != {p}:
                continue
            day = _day(roles0, N["day"], h2, a2, p)
            if day is None:
                continue
            h3, a3, ex3 = day
            for h, w in _walk(nights, i + 1, roles0, n, rh, h3, a3, ex3, free).items():
                out[h] = out.get(h, 0.0) + w * m * w2 / norm
    return out


def _sw_catch(roles0, alive_before, a2, p):
    sw = [y for y in a2 if roles0[y] == "scarlet_woman" and y != p]
    return sw[0] if sw and len(alive_before) >= 5 else None


def _night_deaths(roles0, holder, alive, deaths, p):
    """夜里死者依次结算。恶魔夜里死 = 自刀（或被替死）：红唇女郎接任，否则存活爪牙之一接任。"""
    branches = [(holder, alive, 1.0)]
    for x in deaths:
        nb = []
        for h, a, w in branches:
            a2 = a - {x}
            if x != h:
                nb.append((h, a2, w))
                continue
            sw = _sw_catch(roles0, a, a2, p)
            if sw:
                nb.append((sw, a2, w))
                continue
            mins = [y for y in a2 if team(roles0[y]) == "minion"]
            nb += [(y, a2, w / len(mins)) for y in mins]
        branches = nb
    return branches


def _day(roles0, items, h, a, p):
    """白天公开事件在这个世界里是否可能发生。返回 (恶魔, 存活, 被处决者角色) 或 None。"""
    ex = None
    for e in items:
        if e[0] == "nom":
            _, _, b, t, killed = e
            if roles0[t] == "virgin" and p != t:
                rb = roles0[b]
                reg = {True, False} if rb == "spy" else {team(rb) == "townsfolk"}
                if killed not in reg:
                    return None
            elif killed and not isinstance(roles0[t], frozenset):  # ponytail: 通配镇民可能是贞洁者，放行
                return None
            continue
        if e[0] == "shot":
            _, _, b, t, died = e
            if roles0[b] == "slayer" and p != b:
                can = {True} if t == h else {True, False} if roles0[t] == "recluse" else {False}
                if died not in can:
                    return None
            elif died:
                return None
            x = t if died else None
        else:  # exec
            _, _, s, was_alive = e
            ex = "imp" if s == h else roles0[s]
            if was_alive and roles0[s] == "saint" and p != s:
                return None  # 清醒圣徒被处决，游戏已经结束
            x = s if was_alive else None
        if x is not None:
            a2 = a - {x}
            if x == h:  # 白天恶魔死亡：只有红唇女郎能接任，否则游戏已经结束
                h = _sw_catch(roles0, a, a2, p)
                if h is None:
                    return None
            a = a2
    return h, a, ex
