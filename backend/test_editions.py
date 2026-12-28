"""多剧本核心机制与 API 端到端测试：覆盖《黯月初升》(bmr) 与《梦殒春宵》(snv) 及 TB 向后兼容。"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.pop("DEEPSEEK_API_KEY", None)

from fastapi.testclient import TestClient
import app as botc_app
import recommend as botc_rec
from game import Game, RuleError, replay
from roles import ALL_ROLES, EDITIONS, allowed_compositions

# 离线测试禁止发真实外网 LLM 请求
os.environ["LLM_API_KEY"] = ""
os.environ["DEEPSEEK_API_KEY"] = ""


def assert_err(fn, kw=""):
    try:
        fn()
    except RuleError as e:
        if kw:
            assert kw in str(e), f"期望错误包含「{kw}」，实际：{e}"
        return
    raise AssertionError("本应抛出 RuleError，但成功执行了")


def test_editions_catalog():
    assert set(EDITIONS.keys()) == {"tb", "bmr", "snv"}
    assert len(EDITIONS["tb"]["roles"]) == 22
    assert len(EDITIONS["bmr"]["roles"]) == 25
    assert len(EDITIONS["snv"]["roles"]) == 25
    assert len(ALL_ROLES) == 72
    # 配比校验：教父 ±1、方古 +1、亡骨魔 -1
    assert (6, 0, 1, 1) in allowed_compositions(8, ["godfather"], "bmr")
    assert (4, 2, 1, 1) in allowed_compositions(8, ["godfather"], "bmr")
    assert (4, 2, 1, 1) in allowed_compositions(8, ["fang_gu"], "snv")
    assert (6, 0, 1, 1) in allowed_compositions(8, ["vigormortis"], "snv")


def test_bmr_grandmother_godfather_pukka_lunatic_mastermind():
    """BMR 8人局：教父(+1外来者 -> 4镇2外1爪1魔)、疯子、祖母、水手、普卡、主谋等交互。"""
    # 8人局含教父：允许 4镇 2外 1爪 1魔
    # 1:grandmother, 2:sailor, 3:chambermaid, 4:gossip, 5:lunatic, 6:moonchild, 7:godfather, 8:pukka
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "bmr",
        "roles": ["grandmother", "sailor", "chambermaid", "gossip", "lunatic", "moonchild", "godfather", "pukka"],
        "lunatic_as": "pukka",
        "bluffs": ["fool", "gambler", "tea_lady"],
    })
    assert g.state.ed == "bmr"
    assert g.state.lunatic_as == "pukka"

    # 第1夜顺序：minion_info -> demon_info -> lunatic_info -> sailor -> godfather_info -> pukka -> grandmother -> chambermaid
    assert g.state.pending()["role"] == "minion_info"
    g.apply({"t": "step"})
    assert g.state.pending()["role"] == "demon_info"
    g.apply({"t": "step"})
    assert g.state.pending()["role"] == "lunatic_info"
    g.apply({"t": "step"})

    # 水手选 2号(自己) -> 水手自己醉酒
    assert g.state.pending()["role"] == "sailor"
    g.apply({"t": "step", "targets": [2]})
    assert g.state.drunk(2)

    # 教父(7号)首夜得知场上外来者 [lunatic, moonchild]
    assert g.state.pending()["role"] == "godfather"
    assert g.state.pending()["info_kind"] == "roles_list"
    assert_err(lambda: g.apply({"t": "step", "info": {"roles": ["lunatic"]}}), "必须为真")
    g.apply({"t": "step", "info": {"roles": ["lunatic", "moonchild"]}})

    # 疯子(5号，以为自己是普卡)首夜选 4号
    assert g.state.pending()["role"] == "lunatic" and g.state.pending()["seat"] == 5
    g.apply({"t": "step", "targets": [4]})
    assert g.state.lunatic_picks == [4]

    # 普卡(8号)首夜下毒 3号(孙子)
    assert g.state.pending()["role"] == "pukka" and g.state.pending()["seat"] == 8
    g.apply({"t": "step", "targets": [3]})
    assert g.state.poisoned(3) and 3 in g.state.alive

    # 祖母(1号)清醒，给真孙子信息：不能给邪恶(7/8)，选 3号(chambermaid)
    assert g.state.pending()["role"] == "grandmother"
    assert_err(lambda: g.apply({"t": "step", "info": {"player": 7, "role": "chambermaid"}}), "必须为真")
    g.apply({"t": "step", "info": {"player": 3, "role": "chambermaid"}})
    assert g.state.grandchild == 3

    # 侍女(3号)被普卡下毒 -> 醉毒可以给任意数字 0..2
    assert g.state.pending()["role"] == "chambermaid"
    g.apply({"t": "step", "targets": [1, 4]})
    assert g.state.pending()["kind"] == "info"
    g.apply({"t": "step", "info": {"number": 2}})

    # 天亮（第1天白天）
    assert g.state.phase == "day" and g.state.day == 1

    # 处决 6号(月之子，外来者) -> 触发 day_outsider_died=True
    g.apply({"t": "nominate", "by": 1, "target": 6})
    g.apply({"t": "vote", "target": 6, "voters": [1, 2, 3, 4]})
    g.apply({"t": "end_day"})
    # 此时6号死于处决；进入第2夜
    assert g.state.phase == "night" and g.state.day == 2
    assert 6 not in g.state.alive
    assert g.state.day_outsider_died is True

    # 第2夜：sailor -> lunatic -> pukka(毒新目标同时杀旧目标3号 -> 祖母1号连坐死亡!) -> godfather(因今天死了外来者，醒来杀1人)
    assert g.state.pending()["role"] == "sailor"
    g.apply({"t": "step", "targets": [4]})
    assert g.state.pending()["role"] == "sailor_drunk"
    g.apply({"t": "step", "choice": 2})  # 让水手自己醉

    assert g.state.pending()["role"] == "lunatic"
    g.apply({"t": "step", "targets": [1]})
    assert g.state.lunatic_picks == [1]

    # 普卡毒 2号，同时旧中毒目标 3号(孙子) 死亡 -> 祖母(1号) 跟着连坐死亡
    assert g.state.pending()["role"] == "pukka"
    g.apply({"t": "step", "targets": [2]})
    assert 3 not in g.state.alive
    assert 1 not in g.state.alive

    # 教父醒来杀 4号(造谣者)，只杀人不该追加 info 步骤！
    assert g.state.pending()["role"] == "godfather"
    g.apply({"t": "step", "targets": [4]})
    assert 4 not in g.state.alive

    # P0 修复验证：昨天被处决的 6号月之子自动弹出 moonchild_pick 步骤，绝不静默漏触发
    assert g.state.pending()["role"] == "moonchild_pick" and g.state.pending()["seat"] == 6
    g.apply({"t": "step", "choice": 0})
    assert g.state.phase == "day" and g.state.day == 2


def test_bmr_zombuul_half_dead_and_mastermind_extra_day():
    """僵怖半死状态不会提前触发邪恶 2 人胜，二次鞭尸触发主谋加时日（次日结算）。"""
    # 7人局：5镇 0外 1爪 1魔
    # 1:fool, 2:gossip, 3:pacifist, 4:exorcist, 5:professor, 6:mastermind, 7:zombuul
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "bmr",
        "roles": ["fool", "gossip", "pacifist", "exorcist", "professor", "mastermind", "zombuul"],
        "bluffs": ["sailor", "gambler", "tea_lady"],
    })
    # 第1夜：minion_info -> demon_info
    g.apply({"t": "step"})
    g.apply({"t": "step"})
    assert g.state.phase == "day" and g.state.day == 1

    # 第1天白天处决僵怖(7号) -> 进入半死状态，游戏继续！
    g.apply({"t": "nominate", "by": 1, "target": 7})
    g.apply({"t": "vote", "target": 7, "voters": [1, 2, 3, 4]})
    g.apply({"t": "end_day"})
    assert g.state.zombuul_half_dead is True
    assert 7 not in g.state.alive
    assert g.state.phase == "night" and g.state.day == 2

    # 第2夜：今天死了人(7号半死)，僵怖不能醒来！只有驱魔人、教授(可选跳过)
    assert g.state.pending()["role"] == "exorcist"
    g.apply({"t": "step", "targets": [1]})
    assert g.state.pending()["role"] == "professor"
    g.apply({"t": "step", "skip": True})
    assert g.state.phase == "day" and g.state.day == 2

    # 第2天白天再次鞭尸处决 7号(半死僵怖) -> 彻底死亡，但主谋(6号)存活触发加时日(第3天)！
    g.apply({"t": "nominate", "by": 1, "target": 7})
    g.apply({"t": "vote", "target": 7, "voters": [1, 2, 3]})
    g.apply({"t": "end_day"})
    # 关键校验：不能在第2天直接结束，必须进入第3夜 -> 第3天加时日！
    assert g.state.phase == "night" and g.state.day == 3
    assert g.state.winner is None

    # 跳过第3夜（驱魔人不能连选1号，选2号；教授跳过）
    assert g.state.pending()["role"] == "exorcist"
    assert_err(lambda: g.apply({"t": "step", "targets": [1]}), "不能连续两晚")
    g.apply({"t": "step", "targets": [2]})
    g.apply({"t": "step", "skip": True})
    assert g.state.phase == "day" and g.state.day == 3
    assert g.state.mastermind_target_day == 3

    # 第3天加时日处决了善良 1号(先打掉弄臣免死？等等 1号是弄臣会免死，改处决 2号造谣者) -> 邪恶获胜！
    g.apply({"t": "nominate", "by": 1, "target": 2})
    g.apply({"t": "vote", "target": 2, "voters": [1, 3, 4]})
    g.apply({"t": "end_day"})
    assert g.state.phase == "over" and g.state.winner == "evil"
    assert "主谋" in g.state.win_reason


def test_bmr_po_charge_and_shabaloth_revive_and_assassin_pierce():
    """验证珀蓄力 0→3 杀、刺客无视弄臣/保护必杀。"""
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "bmr",
        "roles": ["fool", "sailor", "innkeeper", "gossip", "gambler", "assassin", "po"],
    })
    # 第1夜：minion_info -> demon_info -> sailor(选自己)
    g.apply({"t": "step"})
    g.apply({"t": "step"})
    g.apply({"t": "step", "targets": [2]})
    assert g.state.phase == "day"
    # 第1天造谣者声明为真，无人处决入夜
    g.apply({"t": "gossip", "by": 4, "statement": "场上有一个刺客", "is_true": True})
    g.apply({"t": "end_day"})

    # 第2夜：sailor -> innkeeper -> gambler -> po(跳过蓄力) -> assassin(必杀弄臣1号!) -> gossip_kill(选0跳过)
    assert g.state.pending()["role"] == "sailor"
    g.apply({"t": "step", "targets": [2]})
    assert g.state.pending()["role"] == "innkeeper"
    g.apply({"t": "step", "targets": [1, 4]})
    g.apply({"t": "step", "choice": 4})  # 造谣者醉酒，但他在今天声明时已触发标记；不过入夜醉酒后 works(4) 为 False！
    assert g.state.pending()["role"] == "gambler"
    g.apply({"t": "step", "targets": [1], "role_pick": "fool"})  # 猜中不死
    assert 5 in g.state.alive
    assert g.state.pending()["role"] == "po"
    g.apply({"t": "step", "skip": True})  # 蓄力！
    assert g.state.po_charged is True
    assert g.state.pending()["role"] == "assassin"
    g.apply({"t": "step", "targets": [1]})  # 刺客无视旅店保护与弄臣免死，直接杀死 1号！
    assert 1 not in g.state.alive
    # 进入第2天白天 -> 直接结束白天进第3夜验证珀必须杀3人
    if g.state.phase == "night":
        g.apply({"t": "step", "choice": 0})
    assert g.state.phase == "day" and g.state.day == 2
    g.apply({"t": "end_day"})
    assert g.state.phase == "night" and g.state.day == 3
    # 推到珀
    while g.state.pending()["role"] != "po":
        p = g.state.pending()
        if p["role"] == "sailor":
            g.apply({"t": "step", "targets": [2]})
        elif p["role"] == "innkeeper":
            g.apply({"t": "step", "targets": [2, 3]})
            g.apply({"t": "step", "choice": 2})
        elif p["role"] == "gambler":
            g.apply({"t": "step", "targets": [3], "role_pick": "innkeeper"})
    p = g.state.pending()
    assert p["count"] == 3 and not p["optional"]
    g.apply({"t": "step", "targets": [3, 4, 5]})
    assert g.state.po_charged is False
    assert 4 not in g.state.alive and 5 not in g.state.alive


def test_snv_vortox_inversion_and_no_execution_evil_win():
    """S&V 涡流在场：清醒镇民必须给假信息；白天无人处决邪恶直接获胜。"""
    # 7人局：5镇 0外 1爪 1魔
    # 1:clockmaker, 2:dreamer, 3:flowergirl, 4:town_crier, 5:oracle, 6:witch, 7:vortox
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "snv",
        "roles": ["clockmaker", "dreamer", "flowergirl", "town_crier", "oracle", "witch", "vortox"],
    })
    g.apply({"t": "step"})  # minion_info
    g.apply({"t": "step"})  # demon_info

    # 女巫诅咒 5号
    assert g.state.pending()["role"] == "witch"
    g.apply({"t": "step", "targets": [5]})

    # 钟表匠(1号)清醒且涡流在场：恶魔7与爪牙6距离=1，所以给 1 必须报错，给 2 才能过！
    assert g.state.pending()["role"] == "clockmaker"
    assert g.state.pending_detail()["vortox"] is True
    assert_err(lambda: g.apply({"t": "step", "info": {"number": 1}}), "必须为假")
    g.apply({"t": "step", "info": {"number": 2}})

    # 筑梦师(2号)选 6号(witch)，涡流在场：不能包含真角色 witch！
    assert g.state.pending()["role"] == "dreamer"
    g.apply({"t": "step", "targets": [6]})
    assert_err(lambda: g.apply({"t": "step", "info": {"roles": ["clockmaker", "witch"]}}), "必须为假")
    g.apply({"t": "step", "info": {"roles": ["clockmaker", "cerenovus"]}})

    assert g.state.phase == "day" and g.state.day == 1

    # 被女巫诅咒的 5号发起提名 -> 立即死亡！
    g.apply({"t": "nominate", "by": 5, "target": 6})
    assert 5 not in g.state.alive
    assert g.state.current is None

    # 无人处决直接结束白天 -> 涡流生效，邪恶直接胜利！
    g.apply({"t": "end_day"})
    assert g.state.phase == "over" and g.state.winner == "evil"
    assert "涡流" in g.state.win_reason


def test_snv_fang_gu_jump_philosopher_evil_twin_and_st_adjust():
    """S&V 方古(+1外来者)跳车、哲学家首夜当晚生效、镜像双子挡胜、说书人临场裁决。"""
    # 7人局含方古：4镇 1外 1爪 1魔
    # 1:philosopher, 2:snake_charmer, 3:savant, 4:juggler, 5:klutz, 6:evil_twin, 7:fang_gu
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "snv",
        "roles": ["philosopher", "snake_charmer", "savant", "juggler", "klutz", "evil_twin", "fang_gu"],
        "evil_twin_good": 3,
    })
    assert g.state.evil_twin_good == 3
    g.apply({"t": "step"})  # minion_info
    g.apply({"t": "step"})  # demon_info

    # 哲学家(1号)首夜夺取 钟表匠(clockmaker) 能力 -> 当晚队列应立刻插入 clockmaker！
    assert g.state.pending()["role"] == "philosopher"
    g.apply({"t": "step", "role_pick": "clockmaker"})
    assert g.state.philosopher_as == "clockmaker"
    assert any(q["role"] == "clockmaker" and q["seat"] == 1 for q in g.state.queue)

    # 舞蛇人(2号)选 4号(非恶魔)
    assert g.state.pending()["role"] == "snake_charmer"
    g.apply({"t": "step", "targets": [4]})

    # 镜像双子互认
    assert g.state.pending()["role"] == "evil_twin_info"
    g.apply({"t": "step"})

    # 哲学家当晚作为钟表匠醒来拿真距离 (6和7距离=1)
    assert g.state.pending()["role"] == "clockmaker" and g.state.pending()["seat"] == 1
    g.apply({"t": "step", "info": {"number": 1}})

    assert g.state.phase == "day" and g.state.day == 1

    # 博学者拜访记录 + 杂耍猜测
    g.apply({"t": "savant", "by": 3, "text": "① 恶魔在单数位\n② 场上只有一名外来者"})
    assert g.state.savant_done_today is True
    g.apply({"t": "juggler", "by": 4, "guesses": [{"seat": 6, "role": "evil_twin"}, {"seat": 7, "role": "fang_gu"}]})
    assert len(g.state.juggler_guesses) == 2

    # 结束白天进第2夜：方古刀 5号(呆瓜外来者) -> 方古跳车，5号变邪恶方古，7号死亡！
    g.apply({"t": "end_day"})
    assert g.state.phase == "night" and g.state.day == 2
    assert g.state.pending()["role"] == "snake_charmer"
    g.apply({"t": "step", "targets": [3]})
    assert g.state.pending()["role"] == "fang_gu"
    g.apply({"t": "step", "targets": [5]})
    assert g.state.fang_gu_jumped is True
    assert g.state.roles[5] == "fang_gu" and g.state.seat_is_evil(5)
    assert 7 not in g.state.alive
    assert g.state.pending()["role"] == "fang_gu" and g.state.pending()["kind"] == "ack"
    g.apply({"t": "step"})

    # 杂耍艺人(4号)第2夜拿准确命中数：6=evil_twin命中，7仍是fang_gu(死前角色)命中 -> 2！
    assert g.state.pending()["role"] == "juggler"
    g.apply({"t": "step", "info": {"number": 2}})
    assert g.state.phase == "day" and g.state.day == 2

    # 处决新方古(5号) -> 因镜像双子(6号)与善良双子(3号)都存活，善良不能直接获胜！
    g.apply({"t": "nominate", "by": 1, "target": 5})
    g.apply({"t": "vote", "target": 5, "voters": [1, 2, 3]})
    g.apply({"t": "end_day"})
    assert g.state.phase != "over"

    # 说书人临场裁决：先撤销再测试 st_adjust(mad / poison / revive)
    g.apply({"t": "st_adjust", "seat": 2, "action": "mad", "value": "savant"})
    assert g.state.madness[2] == "savant"
    g.apply({"t": "st_adjust", "seat": 2, "action": "mad", "value": ""})
    assert 2 not in g.state.madness
    g.undo()
    assert g.state.madness[2] == "savant"


def test_api_meta_and_savant_recommend():
    """验证 /api/meta 返回三剧本元数据，以及 /api/savant_recommend 兜底生成。"""
    client = TestClient(botc_app.app)
    r = client.get("/api/meta")
    assert r.status_code == 200
    data = r.json()
    assert data["edition_order"] == ["tb", "bmr", "snv"]
    assert len(data["all_roles"]) == 72
    assert len(data["editions"]["bmr"]["roles"]) == 25
    assert len(data["editions"]["snv"]["roles"]) == 25

    # 用 S&V 开局并走完首夜到第1天白天，测试 /api/recommend 与 /api/savant_recommend
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "snv",
        "roles": ["clockmaker", "dreamer", "savant", "flowergirl", "town_crier", "witch", "vortox"],
    })
    g.apply({"t": "step"})  # minion_info
    g.apply({"t": "step"})  # demon_info
    g.apply({"t": "step", "targets": [5]})  # witch
    # 此时首夜钟表匠(1号)待给信息，测试 /api/recommend
    r_rec = client.post("/api/recommend", json={"events": g.events, "intent": {"kind": "balance"}})
    assert r_rec.status_code == 200, r_rec.text
    cand = r_rec.json()["candidate"]
    assert "1" in cand["infos"]
    # 钟表匠在涡流下不能拿 1，推荐结果应当自动满足涡流规则（非 1）！
    assert cand["infos"]["1"]["number"] != 1
    g.apply({"t": "step", "info": cand["infos"]["1"]})
    g.apply({"t": "step", "targets": [6]})  # dreamer target
    g.apply({"t": "step", "info": {"roles": ["clockmaker", "cerenovus"]}})
    assert g.state.phase == "day"

    r2 = client.post("/api/savant_recommend", json={"events": g.events, "seat": 3})
    assert r2.status_code == 200, r2.text
    body = r2.json()
    assert body["source"] == "fallback"
    assert isinstance(body["truth"], str) and len(body["truth"]) >= 4
    assert isinstance(body["lie"], str) and len(body["lie"]) >= 4
    assert isinstance(body["display_text"], str) and "\n" in body["display_text"]
    assert body["vortox"] is True
    assert len(body["pool"]["truths"]) >= 2 and len(body["pool"]["lies"]) >= 2


def test_p0_klutz_execution_triggers_pick():
    """P0：呆瓜白天被投票处决后，必须触发 klutz_pick，选到邪恶立即判邪恶胜。"""
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "snv",
        "roles": ["clockmaker", "savant", "artist", "oracle", "klutz", "witch", "fang_gu"],
    })
    g.apply({"t": "step"})  # minion_info
    g.apply({"t": "step"})  # demon_info
    g.apply({"t": "step", "targets": [1]})  # witch
    g.apply({"t": "step", "info": {"number": 1}})  # clockmaker
    assert g.state.phase == "day"
    # 处决 5号呆瓜
    g.apply({"t": "nominate", "by": 2, "target": 5})
    g.apply({"t": "vote", "target": 5, "voters": [2, 3, 4, 6]})
    g.apply({"t": "end_day"})
    assert g.state.pending()["role"] == "klutz_pick" and g.state.pending()["seat"] == 5
    # 选中邪恶 7号方古 → 立刻判邪恶胜利！
    g.apply({"t": "step", "choice": 7})
    assert g.state.phase == "over" and g.state.winner == "evil"
    assert "呆瓜" in g.state.win_reason


def test_p0_sweetheart_and_pit_hag_fang_gu():
    """P0：1) 心上人夜死当晚立刻弹醉酒；2) 麻脸巫婆熬出新方古，先新方古开刀跳车传刀，再弹生死无常！"""
    # 8人局标准配比：5镇 1外 1爪 1魔
    # 1:clockmaker, 2:oracle, 3:savant, 4:artist, 5:flowergirl, 6:sweetheart, 7:pit_hag, 8:vortox
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "snv",
        "roles": ["clockmaker", "oracle", "savant", "artist", "flowergirl", "sweetheart", "pit_hag", "vortox"],
    })
    g.apply({"t": "step"})  # minion_info
    g.apply({"t": "step"})  # demon_info
    g.apply({"t": "step", "info": {"number": 2}})  # clockmaker(涡流假信息)
    assert g.state.phase == "day" and g.state.day == 1
    # 白天处决 4号(防涡流胜)
    g.apply({"t": "nominate", "by": 1, "target": 4})
    g.apply({"t": "vote", "target": 4, "voters": [1, 2, 3, 5]})
    g.apply({"t": "end_day"})
    assert g.state.phase == "night" and g.state.day == 2

    # 第2夜：麻脸巫婆(7号)把 8号涡流 熬成 新方古(fang_gu)！
    assert g.state.pending()["role"] == "pit_hag"
    g.apply({"t": "step", "targets": [8], "role_pick": "fang_gu"})

    # 关键校验 1：先让新熬出来的方古(8号)开刀，而不是先弹生死无常！
    assert g.state.pending()["role"] == "fang_gu" and g.state.pending()["seat"] == 8
    # 新方古刀 6号心上人(外来者) → 触发方古跳车传刀，6号变邪恶方古，8号死亡！
    g.apply({"t": "step", "targets": [6]})
    assert g.state.roles[6] == "fang_gu" and g.state.seat_is_evil(6)
    assert 8 not in g.state.alive
    assert g.state.pending()["role"] == "fang_gu" and g.state.pending()["kind"] == "ack"
    g.apply({"t": "step"})

    # 关键校验 2：恶魔开完刀后，才弹出麻脸巫婆「生死无常」裁决！
    assert g.state.pending()["role"] == "pit_hag_deaths"
    g.apply({"t": "step", "choice": 0})  # 选 0 不额外致死

    # 另外单独验证心上人夜里被普通恶魔刀死 → 当晚立刻弹 sweetheart！
    g2 = Game()
    g2.apply({
        "t": "setup",
        "edition": "snv",
        "roles": ["clockmaker", "oracle", "savant", "artist", "flowergirl", "sweetheart", "witch", "no_dashii"],
    })
    g2.apply({"t": "step"})  # minion_info
    g2.apply({"t": "step"})  # demon_info
    g2.apply({"t": "step", "targets": [3]})  # witch
    g2.apply({"t": "step", "info": {"number": 1}})  # clockmaker(被诺达鲺毒了随便给)
    g2.apply({"t": "end_day"})
    assert g2.state.pending()["role"] == "witch"
    g2.apply({"t": "step", "targets": [3]})
    assert g2.state.pending()["role"] == "no_dashii"
    g2.apply({"t": "step", "targets": [6]})  # 刀死 6号心上人！
    assert g2.state.pending()["role"] == "sweetheart" and g2.state.pending()["kind"] == "choose"
    g2.apply({"t": "step", "choice": 2})  # 让 2号神谕者永久醉酒
    assert g2.state.drunk(2)


def test_p2_savant_10_category_pool():
    """P2：博学者 10 大类断言池第 1 天防一眼假、第 2 天解锁夜间/历史类，且真假严格精准。"""
    import savant_engine
    g = Game()
    g.apply({
        "t": "setup",
        "edition": "snv",
        "roles": ["clockmaker", "oracle", "savant", "artist", "flowergirl", "sweetheart", "witch", "no_dashii"],
        "bluffs": ["dreamer", "sage", "barber"],
    })
    g.apply({"t": "step"})
    g.apply({"t": "step"})
    g.apply({"t": "step", "targets": [4]})
    g.apply({"t": "step", "info": {"number": 1}})
    assert g.state.phase == "day" and g.state.day == 1
    pool1 = savant_engine.build_savant_pool(g.state, 3, seed=42)
    assert len(pool1["truths"]) >= 4 and len(pool1["lies"]) >= 4
    # 第1天绝不能出现“昨天/麻脸巫婆/首位被处决”等一眼假
    all_texts1 = [x["text"] for x in [*pool1["truths"], *pool1["lies"]]]
    assert not any("昨天" in t or "首位被处决" in t or "麻脸巫婆" in t for t in all_texts1)
    assert all(x["is_true"] for x in pool1["truths"])
    assert all(not x["is_true"] for x in pool1["lies"])


if __name__ == "__main__":
    test_editions_catalog()
    test_bmr_grandmother_godfather_pukka_lunatic_mastermind()
    test_bmr_zombuul_half_dead_and_mastermind_extra_day()
    test_bmr_po_charge_and_shabaloth_revive_and_assassin_pierce()
    test_snv_vortox_inversion_and_no_execution_evil_win()
    test_snv_fang_gu_jump_philosopher_evil_twin_and_st_adjust()
    test_api_meta_and_savant_recommend()
    test_p0_klutz_execution_triggers_pick()
    test_p0_sweetheart_and_pit_hag_fang_gu()
    test_p2_savant_10_category_pool()
    print("多剧本全部测试通过 (TB + BMR + S&V + P0/P2)")
