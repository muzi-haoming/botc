"""10 局连续对局 × 第 1–4 夜 = 40 个场景。程序按固定种子生成，规则层和求解器校验。
每局逐夜推进：投毒 → 恶魔杀人 → 信息角色得到信息 → 白天处决。前几夜的信息由“参考说书人”给出
（随机合法候选中平衡分最高的一组），所以第 N 夜的场景带着前面真实发生过的历史。
用法：python games.py  重新生成 data/games.json（约几分钟）；其他模块用 load_games()。"""
import json
import random
from pathlib import Path

from engine import (CN, COMPOSITION, DEMONS, MINIONS, OUTSIDERS, TOWNSFOLK, all_values, alive_at_night,
                    evaluate, is_evil, must_be_true, slot_options)

OUT = Path(__file__).parent / "data" / "games.json"
NIGHTS = 4
SIZES = [7, 7, 8, 8, 8, 9, 9, 9, 10, 10]
FIRST_ONLY = {"washerwoman", "librarian", "investigator", "chef"}
INFO = FIRST_ONLY | {"empath", "fortune_teller", "undertaker", "ravenkeeper"}
REF_CANDIDATES = 30  # 参考说书人每夜从多少组随机合法候选里挑最平衡的


def has_info(role, k, executed_yesterday, killed_tonight):
    return (role in FIRST_ONLY and k == 1) or role in ("empath", "fortune_teller") \
        or (role == "undertaker" and k >= 2 and executed_yesterday is not None) \
        or (role == "ravenkeeper" and killed_tonight)


def deal(rng, n):
    """按人数配置发角色；邪恶玩家和酒鬼声称一个不在场的镇民。返回 [(真实, 声称)]。"""
    T, O, M, _ = COMPOSITION[n]
    minions = rng.sample(MINIONS, M)
    if "baron" in minions:
        T, O = T - 2, O + 2
    if O > len(OUTSIDERS):
        return None
    # 至少放一个每晚都有信息的角色，否则后几夜没有信息位
    town = rng.sample([r for r in TOWNSFOLK if r not in ("empath", "fortune_teller")], T - 1)
    town.append(rng.choice(["empath", "fortune_teller"]))
    roles = town + rng.sample(OUTSIDERS, O) + minions + DEMONS
    rng.shuffle(roles)
    free = [r for r in TOWNSFOLK if r not in roles]
    rng.shuffle(free)
    seats = []
    for r in roles:
        if r == "drunk":  # 酒鬼优先以为自己是信息角色，才有假信息可发
            c = next((x for x in free if x in INFO and x != "ravenkeeper"), free[0])
        elif is_evil(r):  # 坏人不跳占卜师（报假信息要配合玩家选择，太复杂）
            c = next(x for x in free if x != "fortune_teller")
        else:
            c = r
        if c != r:
            free.remove(c)
        seats.append((r, c))
    return seats


def make_sc(gid, k, seats, red_herring, deaths, poisoned, picks, history, slots, target, title):
    demon = next(i for i, (t, _) in enumerate(seats, 1) if t == "imp")
    return dict(id=f"{gid}n{k}", game=gid, title=f"{title} · 第{k}夜", night=k, n=len(seats), seats=seats,
                target=target, slots=slots, poisoned=dict(poisoned), red_herring=red_herring,
                deaths=list(deaths), picks=dict(picks), history=list(history), evil_tonight=[],
                goal=f"把怀疑引向无辜的 {target} 号，同时别让好人在今晚之后就锁定真恶魔 {demon} 号。")


def gen_game(seed, n, idx):
    rng = random.Random(seed)
    seats = deal(rng, n)
    if not seats:
        return None
    gid = f"g{idx}"
    roles = {i: t for i, (t, _) in enumerate(seats, 1)}
    claims = {i: c for i, (_, c) in enumerate(seats, 1)}
    demon = next(s for s, r in roles.items() if r == "imp")
    good = [s for s in roles if not is_evil(roles[s])]
    ft = "fortune_teller" in claims.values()
    red_herring = rng.choice(good) if ft else None
    exec_days = set(rng.sample(range(1, NIGHTS), min(NIGHTS - 1, n - 6)))
    feats = [CN[r] for r in ("drunk", "poisoner", "spy", "recluse", "baron", "scarlet_woman", "saint") if r in roles.values()]
    title = f"{n}人局 · " + "+".join(feats or ["全员清醒"])

    deaths, poisoned, picks, history, nights = [], {}, {}, [], []
    alive = set(roles)
    for k in range(1, NIGHTS + 1):
        events = []
        executed = None
        if k >= 2 and (k - 1) in exec_days:  # 第 k-1 天白天处决（不处决恶魔和圣徒，让对局继续）
            cands = [s for s in alive if s != demon and roles[s] != "saint"]
            executed = rng.choice(cands)
            alive.discard(executed)
            deaths.append((executed, f"day{k - 1}"))
            events.append(f"第{k - 1}天：处决 {executed} 号（{CN[roles[executed]]}）")
        elif k >= 2:
            events.append(f"第{k - 1}天：无人被处决")
        pseat = next((s for s in alive if roles[s] == "poisoner"), None)
        if pseat:  # 投毒者优先毒信息角色
            tgt = [s for s in alive if not is_evil(roles[s]) and claims[s] in INFO] or [s for s in alive if s != pseat]
            poisoned[k] = rng.choice(tgt)
            events.append(f"第{k}夜：投毒者毒了 {poisoned[k]} 号")
        killed = None
        if k >= 2:
            killed = rng.choice([s for s in alive if not is_evil(roles[s]) and roles[s] != "soldier"])
            alive.discard(killed)
            deaths.append((killed, f"night{k}"))
            events.append(f"第{k}夜：恶魔杀死 {killed} 号（{CN[roles[killed]]}）")
        # 夜里被杀的只有守鸦人还会醒来拿信息
        slots = sorted(s for s in good if (s in alive or (s == killed and claims[s] == "ravenkeeper"))
                       and has_info(claims[s], k, executed, s == killed))
        for s in slots:
            if claims[s] == "fortune_teller":
                picks[(s, k)] = sorted(rng.sample([x for x in alive if x != s], 2))
            if claims[s] == "ravenkeeper":
                picks[(s, k)] = rng.choice([x for x in roles if x != s])
        if not slots:
            return None
        targets = [s for s in alive if s in good and s not in slots] or [s for s in alive if s in good]
        sc = make_sc(gid, k, seats, red_herring, deaths, poisoned, picks, history, slots, rng.choice(targets), title)
        # 参考说书人：随机合法候选里挑最平衡的一组，作为这晚“实际发出”的信息
        opts = {s: slot_options(sc, s) for s in slots}
        best = None
        for _ in range(REF_CANDIDATES):
            cand = {s: rng.choice(o) for s, o in opts.items()}
            ev = evaluate(sc, cand)
            if ev.get("win") is not None and (best is None or ev["balance"] > best[1]["balance"]):
                best = (cand, ev)
        if best is None:
            return None
        nights.append({"sc": sc, "events": events, "reference": {
            "infos": {str(s): v for s, v in best[0].items()}, "win": best[1]["win"], "balance": best[1]["balance"],
            "worlds": best[1]["worlds"], "p_true_demon": best[1]["p_true_demon"]}})
        history = history + [(s, k, v) for s, v in best[0].items()]
        # 坏人白天公布自己跳的信息角色的“信息”（随机编），第二天起好人能看到
        for s in sorted(alive):
            if is_evil(roles[s]) and has_info(claims[s], k, executed, False) and claims[s] != "fortune_teller":
                history.append((s, k, rng.choice(all_values(claims[s], s, sc, k))))
    fals = sum(not must_be_true(nt["sc"], s, nt["sc"]["night"]) for nt in nights for s in nt["sc"]["slots"])
    if fals < 2:  # 至少要有两次可造假的机会，否则说书人没什么可设计的
        return None
    return {"id": gid, "title": title, "n": n, "seed": seed, "nights": nights}


# ---------- JSON 存取（元组键转成列表） ----------
def _dump_sc(sc):
    return {**sc, "poisoned": [[k, v] for k, v in sc["poisoned"].items()],
            "picks": [[s, k, v] for (s, k), v in sc["picks"].items()]}


def _load_sc(sc):
    return {**sc, "seats": [tuple(x) for x in sc["seats"]], "deaths": [tuple(x) for x in sc["deaths"]],
            "poisoned": {k: v for k, v in sc["poisoned"]}, "picks": {(s, k): v for s, k, v in sc["picks"]},
            "history": [tuple(x) for x in sc["history"]]}


def load_games():
    if not OUT.exists():
        return []
    games = json.loads(OUT.read_text(encoding="utf-8"))
    for g in games:
        for nt in g["nights"]:
            nt["sc"] = _load_sc(nt["sc"])
    return games


if __name__ == "__main__":
    games, seed = [], 0
    for idx, n in enumerate(SIZES, 1):
        while True:
            seed += 1
            g = gen_game(seed, n, idx)
            if g:
                games.append(g)
                print(f"{g['id']} seed={seed} {g['title']}  参考平衡分 "
                      + " ".join(f"{nt['reference']['balance']:.2f}" for nt in g["nights"]), flush=True)
                break
    for g in games:
        for nt in g["nights"]:
            nt["sc"] = _dump_sc(nt["sc"])
    OUT.write_text(json.dumps(games, ensure_ascii=False), encoding="utf-8")
    print("已写入", OUT)
