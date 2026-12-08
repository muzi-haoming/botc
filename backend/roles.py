"""暗流涌动（Trouble Brewing）角色数据。声明式：加剧本 = 加一份这样的数据 + game.py 里对应的结算/真值规则。
技能描述为自行转述，不是官方原文。

每个角色字段：
  cn      中文名
  team    townsfolk / outsider / minion / demon
  act     夜间要点几个座位（0 = 不选人）；not_self = 不能选自己
  info    夜间信息格式：pair（两名玩家 + 一个角色）/ number / ft / role；None = 无信息
  when    夜间唤醒条件：每晚 / killed（当晚被恶魔杀死）/ executed（今天白天有人被处决）/ became_demon
  ability 技能说明（给人看）
"""

ROLES = {
    "washerwoman": dict(cn="洗衣妇", team="townsfolk", info="pair", category="townsfolk",
                        ability="首夜得知两名玩家之一是某个特定的镇民角色。"),
    "librarian": dict(cn="图书管理员", team="townsfolk", info="pair", category="outsider",
                      ability="首夜得知两名玩家之一是某个特定的外来者角色；场上没有外来者则得知“没有”。"),
    "investigator": dict(cn="调查员", team="townsfolk", info="pair", category="minion",
                         ability="首夜得知两名玩家之一是某个特定的爪牙角色。"),
    "chef": dict(cn="厨师", team="townsfolk", info="number",
                 ability="首夜得知场上有多少对相邻而坐的邪恶玩家。"),
    "empath": dict(cn="共情者", team="townsfolk", info="number",
                   ability="每晚得知与自己相邻的两名存活玩家中有几名邪恶玩家。"),
    "fortune_teller": dict(cn="占卜师", team="townsfolk", act=2, info="ft",
                           ability="每晚选择两名玩家，得知其中是否有恶魔。有一名好人是“红鲱鱼”，查到也显示“是”。"),
    "undertaker": dict(cn="送葬者", team="townsfolk", info="role", when="executed",
                       ability="每晚（首夜除外）得知今天白天被处决玩家的角色。"),
    "monk": dict(cn="僧侣", team="townsfolk", act=1, not_self=True,
                 ability="每晚（首夜除外）选择一名其他玩家，当晚他不会被恶魔杀死。"),
    "ravenkeeper": dict(cn="守鸦人", team="townsfolk", act=1, info="role", when="killed",
                        ability="若在夜里死亡，醒来选择一名玩家，得知他的角色。"),
    "virgin": dict(cn="贞洁者", team="townsfolk",
                   ability="第一次被提名时，若提名者是镇民，提名者立即被处决。"),
    "slayer": dict(cn="猎手", team="townsfolk",
                   ability="每局一次，白天公开选择一名玩家：若他是恶魔，他立即死亡。"),
    "soldier": dict(cn="士兵", team="townsfolk", ability="不会被恶魔杀死。"),
    "mayor": dict(cn="镇长", team="townsfolk",
                  ability="只剩三名存活玩家且当天无人被处决时，好人获胜；夜里被杀时可能由其他玩家替死。"),
    "butler": dict(cn="管家", team="outsider", act=1, not_self=True,
                   ability="每晚选择一名玩家作为主人，第二天只有主人投票时自己才能投票。"),
    "drunk": dict(cn="酒鬼", team="outsider", ability="以为自己是某个镇民，其实技能不生效。"),
    "recluse": dict(cn="隐士", team="outsider", ability="可能被登记为邪恶、爪牙甚至恶魔，即使已经死亡。"),
    "saint": dict(cn="圣徒", team="outsider", ability="如果被处决，邪恶阵营直接获胜。"),
    "poisoner": dict(cn="投毒者", team="minion", act=1,
                     ability="每晚选择一名玩家，他当晚和次日白天中毒。"),
    "spy": dict(cn="间谍", team="minion", ability="每晚可以看魔典；可能被登记为好人、镇民或外来者，即使已经死亡。"),
    "scarlet_woman": dict(cn="红唇女郎", team="minion", when="became_demon",
                          ability="场上至少五名存活玩家时恶魔死亡，她变成恶魔。"),
    "baron": dict(cn="男爵", team="minion", ability="场上多出两名外来者（替换两名镇民）。"),
    "imp": dict(cn="小恶魔", team="demon", act=1,
                ability="每晚（首夜除外）选择一名玩家，他死亡。若杀死自己，一名爪牙变成小恶魔。"),
}
for _r in ROLES.values():
    _r.setdefault("act", 0)
    _r.setdefault("info", None)
    _r.setdefault("when", None)

# 夜晚顺序（官方夜晚顺序表）。minion_info / demon_info 是首夜 7 人及以上的互认步骤。
FIRST_NIGHT = ["minion_info", "demon_info", "poisoner", "washerwoman", "librarian", "investigator",
               "chef", "empath", "fortune_teller", "butler", "spy"]
OTHER_NIGHTS = ["poisoner", "monk", "scarlet_woman", "imp", "ravenkeeper", "empath", "fortune_teller",
                "undertaker", "butler", "spy"]

# 人数 -> (镇民, 外来者, 爪牙, 恶魔)；男爵在场时镇民 -2、外来者 +2
COMPOSITION = {5: (3, 0, 1, 1), 6: (3, 1, 1, 1), 7: (5, 0, 1, 1), 8: (5, 1, 1, 1), 9: (5, 2, 1, 1),
               10: (7, 0, 2, 1), 11: (7, 1, 2, 1), 12: (7, 2, 2, 1), 13: (9, 0, 3, 1), 14: (9, 1, 3, 1),
               15: (9, 2, 3, 1)}

TEAMS = ["townsfolk", "outsider", "minion", "demon"]
BY_TEAM = {t: [r for r, d in ROLES.items() if d["team"] == t] for t in TEAMS}
CN = {r: d["cn"] for r, d in ROLES.items()}


def team(role):
    """role 也可以是 frozenset：求解器里“未声称的好人座位”，是集合中某个镇民（通配）。"""
    return "townsfolk" if isinstance(role, frozenset) else ROLES[role]["team"]


def is_evil(role):
    return team(role) in ("minion", "demon")


def regs(role):
    """这个角色可以被登记成的角色集合（隐士 / 间谍的登记每次由说书人决定）。"""
    if isinstance(role, frozenset):
        return role
    if role == "recluse":
        return {"recluse", *BY_TEAM["minion"], *BY_TEAM["demon"]}
    if role == "spy":
        return {"spy", *BY_TEAM["townsfolk"], *BY_TEAM["outsider"]}
    return {role}


def evil_opts(role):
    """被当作邪恶的可能取值。"""
    return (True, False) if role in ("recluse", "spy") else (is_evil(role),)
