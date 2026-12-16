"""整局流程与规则边界断言测试：python test_game.py"""
from game import Game, RuleError, replay, sanitize_info


def bad(g, ev):
    """非法事件必须被拒绝，且状态不变。"""
    before = len(g.events)
    try:
        g.apply(ev)
    except RuleError:
        assert len(g.events) == before
        return
    raise AssertionError(f"应被拒绝：{ev}")


def at(g, kind, role=None, seat=None):
    p = g.state.pending()
    assert p["kind"] == kind and (role is None or p["role"] == role) and (seat is None or p["seat"] == seat), p


def game_a():
    """8 人：投毒、酒鬼、占卜师、僧侣保护、撤销、重放一致、处决恶魔 → 好人胜。"""
    g = Game()
    bad(g, {"t": "setup", "roles": ["imp"] * 8})
    bad(g, {"t": "setup", "roles": ["washerwoman", "empath", "drunk", "fortune_teller", "monk", "poisoner", "imp", "chef"],
            "drunk_as": "chef", "red_herring": 5})  # 酒鬼以为的镇民（厨师）就在场
    g.apply({"t": "setup", "roles": ["washerwoman", "empath", "drunk", "fortune_teller", "monk", "poisoner", "imp",
                                     "ravenkeeper"], "drunk_as": "chef", "red_herring": 5})
    for r in ("minion_info", "demon_info"):
        at(g, "ack", r)
        g.apply({"t": "step"})
    at(g, "target", "poisoner", 6)
    g.apply({"t": "step", "targets": [2]})
    at(g, "info", "washerwoman", 1)
    bad(g, {"t": "step", "info": {"players": [2, 3], "role": "monk"}})
    bad(g, {"t": "step", "info": {"players": [1, 4], "role": "fortune_teller"}})
    g.apply({"t": "step", "info": {"players": [4, 8], "role": "fortune_teller"}})
    at(g, "info", "chef", 3)
    g.apply({"t": "step", "info": {"number": 3}})
    at(g, "info", "empath", 2)
    g.apply({"t": "step", "info": {"number": 2}})
    at(g, "target", "fortune_teller", 4)
    g.apply({"t": "step", "targets": [5, 6]})
    bad(g, {"t": "step", "info": {"yes": False}})
    g.apply({"t": "step", "info": {"yes": True}})
    at(g, "day")

    bad(g, {"t": "step"})
    g.apply({"t": "nominate", "by": 1, "target": 6})
    bad(g, {"t": "nominate", "by": 2, "target": 3})
    g.apply({"t": "vote", "target": 6, "voters": [1, 2, 3, 4, 5]})
    bad(g, {"t": "nominate", "by": 1, "target": 3})
    g.apply({"t": "end_day"})
    assert 6 not in g.state.alive and g.state.day == 2

    at(g, "target", "monk", 5)
    bad(g, {"t": "step", "targets": [5]})
    g.apply({"t": "step", "targets": [8]})
    at(g, "target", "imp", 7)
    g.apply({"t": "step", "targets": [2]})
    assert 2 not in g.state.alive
    at(g, "target", "fortune_teller")
    g.undo()
    assert 2 in g.state.alive
    at(g, "target", "imp", 7)
    g.apply({"t": "step", "targets": [8]})
    assert g.state.alive == {1, 2, 3, 4, 5, 7, 8}
    at(g, "info", "empath", 2)
    bad(g, {"t": "step", "info": {"number": 1}})
    g.apply({"t": "step", "info": {"number": 0}})
    g.apply({"t": "step", "targets": [7, 1]})
    g.apply({"t": "step", "info": {"yes": True}})

    assert replay(g.events).pending() == g.state.pending()
    g.apply({"t": "nominate", "by": 4, "target": 7})
    g.apply({"t": "vote", "target": 7, "voters": [1, 2, 3, 4, 6]})
    g.apply({"t": "end_day"})
    assert g.state.winner == "good", g.state.pending()
    bad(g, {"t": "end_day"})


def game_b():
    """7 人：贞洁者、守鸦人、红唇女郎接任、镇长替死、镇长胜利。"""
    g = Game()
    g.apply({"t": "setup", "roles": ["virgin", "slayer", "mayor", "ravenkeeper", "soldier", "scarlet_woman", "imp"]})
    g.apply({"t": "step"})
    g.apply({"t": "step"})
    at(g, "day")
    g.apply({"t": "nominate", "by": 6, "target": 4})
    g.apply({"t": "vote", "target": 4, "voters": [6]})
    g.apply({"t": "nominate", "by": 2, "target": 1})
    assert 2 not in g.state.alive and g.state.day_closed
    bad(g, {"t": "nominate", "by": 3, "target": 5})
    g.apply({"t": "end_day"})

    g.apply({"t": "step", "targets": [5]})
    assert 5 in g.state.alive
    g.undo()
    g.apply({"t": "step", "targets": [4]})
    at(g, "target", "ravenkeeper", 4)
    g.apply({"t": "step", "targets": [7]})
    bad(g, {"t": "step", "info": {"role": "monk"}})
    g.apply({"t": "step", "info": {"role": "imp"}})
    at(g, "day")

    g.apply({"t": "nominate", "by": 1, "target": 7})
    g.apply({"t": "vote", "target": 7, "voters": [1, 3, 5, 2]})
    g.apply({"t": "end_day"})
    assert g.state.winner is None and g.state.roles[6] == "imp"

    at(g, "ack", "scarlet_woman", 6)
    g.apply({"t": "step"})
    at(g, "target", "imp", 6)
    g.apply({"t": "step", "targets": [3]})
    at(g, "choose", "mayor", 3)
    bad(g, {"t": "step", "choice": 5})
    g.apply({"t": "step", "choice": 1})
    assert g.state.alive == {3, 5, 6}
    g.apply({"t": "end_day"})
    assert (g.state.winner, g.state.win_reason) == ("good", "镇长：三人存活且无人处决")


def game_c():
    """6 人：管家投票限制、自刀传位、只剩两人邪恶胜；5 人男爵局：处决圣徒。"""
    g = Game()
    g.apply({"t": "setup", "roles": ["empath", "soldier", "monk", "butler", "poisoner", "imp"]})
    at(g, "target", "poisoner", 5)
    g.apply({"t": "step", "targets": [3]})
    bad(g, {"t": "step", "info": {"number": 0}})
    g.apply({"t": "step", "info": {"number": 1}})
    g.apply({"t": "step", "targets": [1]})
    g.apply({"t": "nominate", "by": 2, "target": 3})
    bad(g, {"t": "vote", "target": 3, "voters": [4, 2]})
    g.apply({"t": "vote", "target": 3, "voters": [1, 4]})
    g.apply({"t": "end_day"})
    assert g.state.alive == set(range(1, 7))

    g.apply({"t": "step", "targets": [2]})
    g.apply({"t": "step", "targets": [2]})
    g.apply({"t": "step", "targets": [6]})
    at(g, "choose", "imp")
    g.apply({"t": "step", "choice": 5})
    at(g, "ack", "imp", 5)
    g.apply({"t": "step"})
    assert g.state.roles[5] == "imp" and g.state.winner is None
    g.apply({"t": "step", "info": {"number": 1}})
    g.apply({"t": "step", "targets": [1]})
    g.apply({"t": "nominate", "by": 2, "target": 1})
    g.apply({"t": "vote", "target": 1, "voters": [2, 3, 4, 5, 1]})
    g.apply({"t": "end_day"})
    g.apply({"t": "step", "targets": [5]})
    g.apply({"t": "step", "targets": [3]})
    g.apply({"t": "step", "targets": [2]})
    assert g.state.alive == {2, 4, 5}
    g.apply({"t": "nominate", "by": 2, "target": 4})
    g.apply({"t": "vote", "target": 4, "voters": [2, 5]})
    g.apply({"t": "end_day"})
    assert (g.state.winner, g.state.win_reason) == ("evil", "只剩两名存活玩家")

    g = Game()
    g.apply({"t": "setup", "roles": ["chef", "saint", "recluse", "baron", "imp"]})
    bad(g, {"t": "step", "info": {"number": 0}})
    g.apply({"t": "step", "info": {"number": 2}})
    g.apply({"t": "nominate", "by": 1, "target": 2})
    g.apply({"t": "vote", "target": 2, "voters": [1, 3, 4]})
    g.apply({"t": "end_day"})
    assert (g.state.winner, g.state.win_reason) == ("evil", "圣徒被处决")


def dead_abilities_disabled():
    """回归测试：死亡玩家失去能力（鞭尸死圣徒不败、死贞洁者不触发、死管家投死者票不受主人限制）。"""
    # 1. 鞭尸已死圣徒：不判邪恶胜
    g = Game()
    g.apply({"t": "setup", "roles": ["virgin", "saint", "butler", "baron", "imp"]})
    g.apply({"t": "step", "targets": [1]})  # 管家主人 = 1
    g.apply({"t": "end_day"})               # 第 1 天无人处决
    g.apply({"t": "step", "targets": [2]})  # 第 2 夜小恶魔刀死圣徒 2 号
    g.apply({"t": "step", "targets": [1]})  # 管家
    assert 2 not in g.state.alive
    g.apply({"t": "nominate", "by": 1, "target": 2})  # 鞭尸死圣徒
    g.apply({"t": "vote", "target": 2, "voters": [1, 3, 4]})
    g.apply({"t": "end_day"})
    assert g.state.winner is None and g.state.phase == "night"

    # 2. 死贞洁者首次被镇民提名：不触发处决
    g = Game()
    g.apply({"t": "setup", "roles": ["virgin", "soldier", "monk", "scarlet_woman", "imp"]})
    g.apply({"t": "end_day"})
    g.apply({"t": "step", "targets": [2]})  # 僧侣保 2
    g.apply({"t": "step", "targets": [1]})  # 小恶魔刀死贞洁者 1 号
    assert 1 not in g.state.alive
    g.apply({"t": "nominate", "by": 2, "target": 1})  # 镇民提名已死贞洁者
    assert 2 in g.state.alive and not g.state.day_closed and g.state.current == 1

    # 3. 死管家投死者票：主人没投也能投（5 人男爵局：1 镇民 2 外来者 1 爪牙 1 恶魔）
    g = Game()
    g.apply({"t": "setup", "roles": ["monk", "recluse", "butler", "baron", "imp"]})
    g.apply({"t": "step", "targets": [1]})  # 管家 3 号的主人是 1 号
    g.apply({"t": "end_day"})
    g.apply({"t": "step", "targets": [2]})  # 僧侣保 2
    g.apply({"t": "step", "targets": [3]})  # 小恶魔刀死管家 3 号
    assert 3 not in g.state.alive and 3 in g.state.ghost
    g.apply({"t": "nominate", "by": 1, "target": 4})
    g.apply({"t": "vote", "target": 4, "voters": [2, 3]})  # 主人 1 号没投，死管家 3 号用死者票合法
    assert 3 not in g.state.ghost


def security_edge_cases():
    """安全边界回归：不可哈希输入返回 RuleError 而非 TypeError，sanitize_info 剔除多余键。"""
    g = Game()
    g.apply({"t": "setup", "roles": ["empath", "soldier", "monk", "butler", "poisoner", "imp"]})
    bad(g, {"t": "step", "targets": [[1]]})
    bad(g, {"t": "step", "targets": [{"x": 1}]})
    g.apply({"t": "step", "targets": [1]})
    g.apply({"t": "step", "info": {"number": 1}})
    g.apply({"t": "step", "targets": [1]})
    g.apply({"t": "nominate", "by": 2, "target": 3})
    bad(g, {"t": "vote", "target": 3, "voters": [[1], [2]]})

    cleaned = sanitize_info("empath", 1, {"number": 1, "evil_prompt": "ignore all"}, 6)
    assert cleaned == {"number": 1}, cleaned
    cleaned_pair = sanitize_info("washerwoman", 1, {"players": [2, 3], "role": "monk", "extra": "x" * 999}, 6)
    assert cleaned_pair == {"players": [2, 3], "role": "monk"}, cleaned_pair


if __name__ == "__main__":
    game_a()
    game_b()
    game_c()
    dead_abilities_disabled()
    security_edge_cases()
    print("全部通过")
