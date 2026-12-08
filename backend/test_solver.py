"""求解器断言测试：python test_solver.py"""
from bench_solver import run
from game import Game
from solver import public_view, solve


def honest_board(g, bluffs):
    """好人如实声称；邪恶按 bluffs 伪装。"""
    st = g.state
    for s in st.seats:
        g.apply({"t": "claim", "seat": s, "role": bluffs.get(s, st.acting(s))})
    for i in st.infos:
        g.apply({"t": "report", "seat": i["seat"], "night": i["night"], "info": i["info"]})


def test_virgin_and_slayer():
    """7 人：贞洁者处决了提名者 → 贞洁者必是好人；猎手打死人后游戏继续 → 死者是恶魔、红唇女郎接任。"""
    g = Game()
    g.apply({"t": "setup", "roles": ["virgin", "slayer", "chef", "empath", "soldier", "scarlet_woman", "imp"]})
    g.apply({"t": "step"})
    g.apply({"t": "step"})
    g.apply({"t": "step", "info": {"number": 1}})               # 厨师：6-7 相邻
    g.apply({"t": "step", "info": {"number": 0}})               # 共情者 4：邻座 3、5
    honest_board(g, {6: "mayor", 7: "ravenkeeper"})
    r = solve(public_view(g.state))
    assert r["exact"] and r["consistent"] and r["p_demon"][7] > 0

    g.apply({"t": "nominate", "by": 3, "target": 1})            # 厨师提名贞洁者 → 厨师被处决
    g.apply({"t": "slayer", "by": 2, "target": 7})               # 猎手打死小恶魔 → 红唇女郎接任
    st = g.state
    assert st.roles[6] == "imp" and st.phase == "day"
    r = solve(public_view(st))
    assert r["p_evil"][1] == 0, r["p_evil"]                       # 贞洁者触发了 → 真贞洁者
    assert r["p_demon"][7] == 0 and r["p_demon"][6] > 0           # 死人不是恶魔
    assert r["p_evil"][7] == 1.0, r["p_evil"]                     # 清醒猎手打死的人只能是恶魔（场上没有隐士声称）
    assert abs(sum(r["p_demon"].values()) - 1) < 1e-9


def test_board_edits():
    """改口后旧信息作废；把共情者的报告改成不可能的数字 → 只有共情者是邪恶/中毒/酒鬼的世界留下。"""
    g = Game()
    g.apply({"t": "setup", "roles": ["washerwoman", "chef", "empath", "monk", "soldier", "spy", "imp"]})
    g.apply({"t": "step"})
    g.apply({"t": "step"})
    g.apply({"t": "step", "info": {"players": [3, 4], "role": "monk"}})
    g.apply({"t": "step", "info": {"number": 1}})
    g.apply({"t": "step", "info": {"number": 0}})               # 邻座 2、4 都是好人
    g.apply({"t": "step"})                                       # 间谍看魔典
    honest_board(g, {6: "mayor", 7: "ravenkeeper"})
    base = solve(public_view(g.state))
    g.apply({"t": "report", "seat": 3, "night": 1, "info": {"number": 2}})
    r = solve(public_view(g.state))
    assert r["p_evil"][3] > base["p_evil"][3]                     # 清醒共情者不可能报 2 → 他更可能是邪恶（或中毒）
    g.apply({"t": "claim", "seat": 3, "role": "monk"})            # 改口成僧侣（和 4 号撞了）
    r2 = solve(public_view(g.state))
    assert r2["p_evil"][3] + r2["p_evil"][4] >= 1.0 - 1e-9        # 两人声称同一角色：至少一个是邪恶


def test_tonight_slots():
    """会被自动跳过的步骤不能算进今晚的信息位（曾导致推荐 500：死掉的送葬者没有合法信息）。"""
    from recommend import tonight_slots
    g = Game()
    g.apply({"t": "setup", "roles": ["undertaker", "empath", "chef", "monk", "soldier", "poisoner", "imp"]})
    for e in [{}, {}, {"targets": [3]}, {"info": {"number": 0}}, {"info": {"number": 0}}]:
        g.apply({"t": "step", **e})
    g.apply({"t": "end_day"})                                      # 无人处决 → 送葬者今晚没有信息
    g.apply({"t": "step", "targets": [2]})                         # 投毒
    g.apply({"t": "step", "targets": [5]})                         # 僧侣
    g.apply({"t": "step", "targets": [1]})                         # 刀送葬者
    assert [sl["seat"] for sl in tonight_slots(g.state)] == [2], tonight_slots(g.state)
    assert all(g.state.info_options(sl["role"], sl["seat"]) for sl in tonight_slots(g.state))


if __name__ == "__main__":
    test_virgin_and_slayer()
    test_board_edits()
    test_tonight_slots()
    for n in range(5, 10):  # 随机对局性质：真实世界总在自洽世界中（run 内部断言）
        for seed in range(3):
            run(n, seed, 3, 30)
    print("全部通过")
