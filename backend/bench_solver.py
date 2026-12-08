"""随机对局 → 求解器：(1) 性质检查：真实世界必须总在自洽世界之中；(2) 实测各人数的枚举耗时。
用法：python bench_solver.py [每个人数的局数=3] [最大天数=3]"""
import random
import statistics
import sys

from game import Game, info_values as values
from roles import BY_TEAM, COMPOSITION, ROLES, is_evil
from solver import public_view, solve

TF, OUT, MIN = BY_TEAM["townsfolk"], BY_TEAM["outsider"], BY_TEAM["minion"]


def deal(rng, n):
    T, O, M, _ = COMPOSITION[n]
    minions = rng.sample(MIN, M)
    if "baron" in minions:
        T, O = T - 2, O + 2
    roles = rng.sample(TF, T) + rng.sample(OUT, O) + minions + ["imp"]
    rng.shuffle(roles)
    ev = {"t": "setup", "roles": roles}
    if "drunk" in roles:
        ev["drunk_as"] = rng.choice([r for r in TF if r not in roles])
    if "fortune_teller" in roles or ev.get("drunk_as") == "fortune_teller":
        ev["red_herring"] = rng.choice([i + 1 for i, r in enumerate(roles) if not is_evil(r)])
    return ev


def night_step(rng, g):
    st, p = g.state, g.state.pending()
    if p["kind"] == "ack":
        return g.apply({"t": "step"})
    if p["kind"] == "choose":
        return g.apply({"t": "step", "choice": rng.choice(p["options"])})
    s, role = p["seat"], p["role"]
    if p["kind"] == "target":
        cand = [x for x in st.seats if not (ROLES[role].get("not_self") and x == s)]
        if role == "imp":
            cand = [x for x in st.alive if x != s] if rng.random() > 0.1 else [s]
        return g.apply({"t": "step", "targets": rng.sample(cand, p["count"])})
    v = dict(rng.choice(st.info_options(role, s)))
    v.pop("players", None) if role == "fortune_teller" else v.pop("player", None)  # 选的人已在 target 步骤给出
    g.apply({"t": "step", "info": v})


def fill_board(rng, g, bluffs):
    """好人如实声称并报全部信息；邪恶声称伪装身份，报随机（格式合法）的信息。"""
    st = g.state
    for s in st.seats:
        if s in bluffs:
            g.apply({"t": "claim", "seat": s, "role": bluffs[s]})
            if ROLES[bluffs[s]]["info"] in ("pair", "number", "ft") and s in st.alive:
                for k in range(1, st.day + 1):
                    if k == 1 or bluffs[s] in ("empath", "fortune_teller"):
                        picks = rng.sample(list(st.seats), 2)
                        g.apply({"t": "report", "seat": s, "night": k,
                                 "info": rng.choice(values(bluffs[s], s, st.n, picks))})
        else:
            g.apply({"t": "claim", "seat": s, "role": st.acting(s)})
    for i in st.infos:
        g.apply({"t": "report", "seat": i["seat"], "night": i["night"], "info": i["info"]})


def day_actions(rng, g):
    st = g.state
    if rng.random() < 0.3:
        g.apply({"t": "slayer", "by": rng.choice(sorted(st.alive)), "target": rng.choice(list(st.seats)),
                 "recluse_as_demon": rng.random() < 0.5})
    for _ in range(rng.randint(0, 2)):
        st = g.state
        if st.phase != "day" or st.day_closed:
            return
        by = [x for x in st.alive if x not in st.nominators]
        tg = [x for x in st.seats if x not in st.nominees]
        if not by or not tg:
            return
        t = rng.choice(tg)
        g.apply({"t": "nominate", "by": rng.choice(by), "target": t, "spy_as_townsfolk": rng.random() < 0.5})
        if g.state.current == t:
            voters = [x for x in (g.state.alive | g.state.ghost) if g.state.roles[x] != "butler" and rng.random() < 0.6]
            g.apply({"t": "vote", "target": t, "voters": voters})


def run(n, seed, max_day, budget):
    rng = random.Random(seed)
    g = Game()
    g.apply(deal(rng, n))
    st = g.state
    in_play = set(st.roles.values()) | {st.drunk_as}
    k = sum(is_evil(r) for r in st.roles.values())
    pool = [r for r in TF + OUT if r not in in_play and r != "drunk"]  # 不在场的好人角色不够时，只能撞已在场的身份
    bl = rng.sample(pool, k) if len(pool) >= k else pool + rng.sample([r for r in TF if r in in_play], k - len(pool))
    bluffs = dict(zip([s for s in st.seats if is_evil(st.roles[s])], bl))
    out = []
    while g.state.phase != "over" and g.state.day <= max_day:
        if g.state.phase == "night":
            night_step(rng, g)
            continue
        fill_board(rng, g, bluffs)
        st = g.state
        r = solve(public_view(st), budget=budget)
        demon = next(s for s in st.alive if st.roles[s] == "imp")
        if r["exact"]:  # 性质：真实世界必在自洽世界中
            assert r["consistent"] and r["p_demon"][demon] > 0, (n, seed, st.day, g.events)
            assert all(r["p_evil"][s] > 0 for s in st.seats if s in bluffs)
        out.append((st.day, r))
        day_actions(rng, g)
        if g.state.phase == "day":
            g.apply({"t": "end_day"})
    return out


if __name__ == "__main__":
    games = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    max_day = int(sys.argv[2]) if len(sys.argv) > 2 else 3
    budget = 30.0
    print(f"{'人数':>4} {'局×天':>6} {'精确':>5} {'中位秒':>7} {'最大秒':>7} {'世界数中位':>9}")
    for n in sorted(COMPOSITION):
        rows = [(day, r) for seed in range(games) for day, r in run(n, seed, max_day, budget)]
        secs = [r["seconds"] for _, r in rows]
        print(f"{n:>4} {len(rows):>6} {sum(r['exact'] for _, r in rows):>5} {statistics.median(secs):>7.2f}"
              f" {max(secs):>7.2f} {statistics.median(r['worlds'] for _, r in rows):>9}", flush=True)
