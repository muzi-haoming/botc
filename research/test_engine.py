"""自检：场景自洽、历史真信息为真、真实世界在求解器里存活、随机合法候选可评估。"""
import random
import time
from engine import (COMPOSITION, OUTSIDERS, TOWNSFOLK, claim, evaluate, must_be_true, slot_options,
                    solve, true_roles, truth_ok)
from scenarios import SCENARIOS

for sc in SCENARIOS:
    roles = true_roles(sc)
    T, O, M, D = COMPOSITION[sc["n"]]
    baron = "baron" in roles.values()
    assert sum(r in TOWNSFOLK for r in roles.values()) == T - 2 * baron, sc["id"]
    assert sum(r in OUTSIDERS for r in roles.values()) == O + 2 * baron, sc["id"]
    for s, n, v in sc["history"]:
        if must_be_true(sc, s, n):
            assert truth_ok(claim(sc, s), v, s, n, roles, sc, sc["red_herring"]), (sc["id"], s, n, v)
    t = time.time()
    base = solve(sc, sc["history"] + sc["evil_tonight"])
    assert base["consistent"], sc["id"]
    opts = {s: slot_options(sc, s) for s in sc["slots"]}
    assert all(opts.values()), (sc["id"], {s: len(o) for s, o in opts.items()})
    r = evaluate(sc, {s: random.choice(o) for s, o in opts.items()})
    assert r["legal"] and r["win"] is not None, (sc["id"], r)
    print(f'{sc["id"]}: 世界数 {base["worlds"]:>4} → {r["worlds"]:>4}  好人胜率 {r["win"]:.2f}  '
          f'恶魔后验 {r["p_true_demon"]:.2f}  选项 {[len(o) for o in opts.values()]}  {time.time() - t:.2f}s')
print("OK")

# repair：已合法的不动，违规的改成合法且尽量贴近原意
from engine import repair
sc = SCENARIOS[0]
good = {s: slot_options(sc, s)[0] for s in sc["slots"]}
assert repair(sc, good) == (good, [])
fixed, rep = repair(sc, {**good, sc["slots"][0]: {"players": [1, 1], "role": "chef"}, sc["slots"][1]: None})
assert rep == sc["slots"][:2] and evaluate(sc, fixed)["legal"], rep
assert repair(sc, {})[1] == sc["slots"]
print("repair OK")

# 40 个对局场景：清醒玩家的历史信息为真、真实世界自洽、每个信息位有合法选项
from engine import alive_at_night
from games import load_games
for g in load_games():
    for nt in g["nights"]:
        sc = nt["sc"]
        roles = true_roles(sc)
        for s, n, v in sc["history"]:
            if roles[s] == claim(sc, s) and sc["poisoned"].get(n) != s and roles[s] not in ("imp",) and s in roles \
                    and not (roles[s] in ("poisoner", "spy", "scarlet_woman", "baron")):
                assert truth_ok(claim(sc, s), v, s, n, roles, sc, sc["red_herring"]), (sc["id"], s, n, v)
        assert solve(sc, sc["history"])["consistent"], sc["id"]
        assert all(slot_options(sc, s) for s in sc["slots"]), sc["id"]
        assert sc["target"] in alive_at_night(sc, sc["night"]), sc["id"]
print("games OK")
