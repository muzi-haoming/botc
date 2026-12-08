"""整局流程断言测试：python test_game.py"""
from game import Game, RuleError


class ListStore:
    """测试用存储：和 db.EventStore 一样的 append / pop 接口。"""

    def __init__(self):
        self.rows = {}

    def append(self, idx, ev):
        assert idx not in self.rows
        self.rows[idx] = ev

    def pop(self, idx):
        assert idx == max(self.rows)
        del self.rows[idx]

    def events(self):
        return [self.rows[i] for i in sorted(self.rows)]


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
    """8 人：投毒、酒鬼、占卜师、僧侣保护、撤销、持久化、处决恶魔 → 好人胜。"""
    store = ListStore()
    g = Game(store=store)
    bad(g, {"t": "setup", "roles": ["imp"] * 8})
    bad(g, {"t": "setup", "roles": ["washerwoman", "empath", "drunk", "fortune_teller", "monk", "poisoner", "imp", "chef"],
            "drunk_as": "chef", "red_herring": 5})  # 酒鬼以为的镇民（厨师）就在场
    g.apply({"t": "setup", "roles": ["washerwoman", "empath", "drunk", "fortune_teller", "monk", "poisoner", "imp",
                                     "ravenkeeper"], "drunk_as": "chef", "red_herring": 5})
    for r in ("minion_info", "demon_info"):
        at(g, "ack", r)
        g.apply({"t": "step"})
    at(g, "target", "poisoner", 6)
    g.apply({"t": "step", "targets": [2]})                      # 毒共情者
    at(g, "info", "washerwoman", 1)
    bad(g, {"t": "step", "info": {"players": [2, 3], "role": "monk"}})  # 清醒洗衣妇不能给假信息
    bad(g, {"t": "step", "info": {"players": [1, 4], "role": "fortune_teller"}})  # 不能含自己
    g.apply({"t": "step", "info": {"players": [4, 8], "role": "fortune_teller"}})
    at(g, "info", "chef", 3)                                     # 酒鬼按厨师醒来，可给假信息
    g.apply({"t": "step", "info": {"number": 3}})
    at(g, "info", "empath", 2)                                   # 中毒共情者：真值是 0，给 2 也合法
    g.apply({"t": "step", "info": {"number": 2}})
    at(g, "target", "fortune_teller", 4)
    g.apply({"t": "step", "targets": [5, 6]})                   # 5 号是红鲱鱼
    bad(g, {"t": "step", "info": {"yes": False}})
    g.apply({"t": "step", "info": {"yes": True}})
    at(g, "day")

    bad(g, {"t": "step"})
    g.apply({"t": "nominate", "by": 1, "target": 6})
    bad(g, {"t": "nominate", "by": 2, "target": 3})              # 6 号的提名还没投
    g.apply({"t": "vote", "target": 6, "voters": [1, 2, 3, 4, 5]})
    bad(g, {"t": "nominate", "by": 1, "target": 3})              # 1 号今天已提名过
    g.apply({"t": "end_day"})
    assert 6 not in g.state.alive and g.state.day == 2

    at(g, "target", "monk", 5)
    bad(g, {"t": "step", "targets": [5]})                        # 僧侣不能选自己
    g.apply({"t": "step", "targets": [8]})
    at(g, "target", "imp", 7)
    g.apply({"t": "step", "targets": [2]})
    assert 2 not in g.state.alive                                # 共情者被刀，共情者步骤跳过
    at(g, "target", "fortune_teller")
    g.undo()
    assert 2 in g.state.alive
    at(g, "target", "imp", 7)
    g.apply({"t": "step", "targets": [8]})                       # 僧侣保护 → 平安夜
    assert g.state.alive == {1, 2, 3, 4, 5, 7, 8}
    at(g, "info", "empath", 2)
    bad(g, {"t": "step", "info": {"number": 1}})                 # 已不再中毒：邻座 1、3 都是好人
    g.apply({"t": "step", "info": {"number": 0}})
    g.apply({"t": "step", "targets": [7, 1]})
    g.apply({"t": "step", "info": {"yes": True}})

    assert store.events() == g.events                              # 非法事件没写进存储，撤销也删掉了
    assert Game(store.events()).state.pending() == g.state.pending()  # 从存储重放一致
    g.apply({"t": "nominate", "by": 4, "target": 7})
    g.apply({"t": "vote", "target": 7, "voters": [1, 2, 3, 4, 6]})  # 6 号用死者票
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
    g.apply({"t": "nominate", "by": 2, "target": 1})             # 猎手是镇民 → 立刻被处决
    assert 2 not in g.state.alive and g.state.day_closed
    bad(g, {"t": "nominate", "by": 3, "target": 5})
    g.apply({"t": "end_day"})

    g.apply({"t": "step", "targets": [5]})                       # 刀士兵：无效
    assert 5 in g.state.alive
    g.undo()
    g.apply({"t": "step", "targets": [4]})                       # 刀守鸦人
    at(g, "target", "ravenkeeper", 4)
    g.apply({"t": "step", "targets": [7]})
    bad(g, {"t": "step", "info": {"role": "monk"}})
    g.apply({"t": "step", "info": {"role": "imp"}})
    at(g, "day")

    g.apply({"t": "nominate", "by": 1, "target": 7})
    g.apply({"t": "vote", "target": 7, "voters": [1, 3, 5, 2]})
    g.apply({"t": "end_day"})                                    # 5 人存活时恶魔被处决 → 红唇女郎接任
    assert g.state.winner is None and g.state.roles[6] == "imp"

    at(g, "ack", "scarlet_woman", 6)
    g.apply({"t": "step"})
    at(g, "target", "imp", 6)
    g.apply({"t": "step", "targets": [3]})                       # 刀镇长 → 说书人选替死
    at(g, "choose", "mayor", 3)
    bad(g, {"t": "step", "choice": 5})                           # 士兵不能替死
    g.apply({"t": "step", "choice": 1})
    assert g.state.alive == {3, 5, 6}
    g.apply({"t": "end_day"})
    assert (g.state.winner, g.state.win_reason) == ("good", "镇长：三人存活且无人处决")


def game_c():
    """6 人：管家投票限制、自刀传位、只剩两人邪恶胜；5 人男爵局：处决圣徒。"""
    g = Game()
    g.apply({"t": "setup", "roles": ["empath", "soldier", "monk", "butler", "poisoner", "imp"]})
    at(g, "target", "poisoner", 5)                               # 6 人局没有互认步骤
    g.apply({"t": "step", "targets": [3]})
    bad(g, {"t": "step", "info": {"number": 0}})                 # 邻座 6、2：1 个邪恶
    g.apply({"t": "step", "info": {"number": 1}})
    g.apply({"t": "step", "targets": [1]})                       # 管家主人 = 1
    g.apply({"t": "nominate", "by": 2, "target": 3})
    bad(g, {"t": "vote", "target": 3, "voters": [4, 2]})
    g.apply({"t": "vote", "target": 3, "voters": [1, 4]})
    g.apply({"t": "end_day"})                                    # 2 票 < 3，无人处决
    assert g.state.alive == set(range(1, 7))

    g.apply({"t": "step", "targets": [2]})                       # 投毒
    g.apply({"t": "step", "targets": [2]})                       # 僧侣
    g.apply({"t": "step", "targets": [6]})                       # 小恶魔自刀
    at(g, "choose", "imp")
    g.apply({"t": "step", "choice": 5})
    at(g, "ack", "imp", 5)
    g.apply({"t": "step"})
    assert g.state.roles[5] == "imp" and g.state.winner is None
    g.apply({"t": "step", "info": {"number": 1}})                # 共情者：6 号已死，邻座是 2 和 5（新恶魔）
    g.apply({"t": "step", "targets": [1]})
    g.apply({"t": "nominate", "by": 2, "target": 1})
    g.apply({"t": "vote", "target": 1, "voters": [2, 3, 4, 5, 1]})
    g.apply({"t": "end_day"})
    g.apply({"t": "step", "targets": [5]})                       # 投毒者已变成恶魔，无投毒步骤 → 僧侣
    g.apply({"t": "step", "targets": [3]})                       # 恶魔刀僧侣
    g.apply({"t": "step", "targets": [2]})                       # 管家
    assert g.state.alive == {2, 4, 5}
    g.apply({"t": "nominate", "by": 2, "target": 4})
    g.apply({"t": "vote", "target": 4, "voters": [2, 5]})
    g.apply({"t": "end_day"})
    assert (g.state.winner, g.state.win_reason) == ("evil", "只剩两名存活玩家")

    g = Game()
    g.apply({"t": "setup", "roles": ["chef", "saint", "recluse", "baron", "imp"]})
    bad(g, {"t": "step", "info": {"number": 0}})                 # 男爵-小恶魔相邻 = 1 对（隐士可算可不算）
    g.apply({"t": "step", "info": {"number": 2}})                # 隐士登记为邪恶：3-4、4-5 两对
    g.apply({"t": "nominate", "by": 1, "target": 2})
    g.apply({"t": "vote", "target": 2, "voters": [1, 3, 4]})
    g.apply({"t": "end_day"})
    assert (g.state.winner, g.state.win_reason) == ("evil", "圣徒被处决")


if __name__ == "__main__":
    game_a()
    game_b()
    game_c()
    print("全部通过")
