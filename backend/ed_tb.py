"""《暗流涌动》（Trouble Brewing）剧本数据（22 角色）。"""

TB_META = {
    "id": "tb",
    "cn": "暗流涌动",
    "en": "Trouble Brewing",
    "desc": "经典入门剧本，信息推理与基础醉毒博弈，5–15 人。",
}

TB_ROLES = {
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
                           ability="每晚选择两名玩家，得知其中是否有恶魔。有一名善良玩家是“干扰项（红鲱鱼）”，查到也显示“是”。"),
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
    "recluse": dict(cn="陌客", team="outsider", ability="可能被登记为邪恶、爪牙甚至恶魔，即使已经死亡。"),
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

TB_FIRST_NIGHT = [
    "minion_info", "demon_info", "poisoner", "washerwoman", "librarian", "investigator",
    "chef", "empath", "fortune_teller", "butler", "spy",
]
TB_OTHER_NIGHTS = [
    "poisoner", "monk", "scarlet_woman", "imp", "ravenkeeper", "empath", "fortune_teller",
    "undertaker", "butler", "spy",
]
