"""《黯月初升》（Bad Moon Rising）剧本数据（25 角色：13 镇民 / 4 外来者 / 4 爪牙 / 4 恶魔）。"""

BMR_META = {
    "id": "bmr",
    "cn": "黯月初升",
    "en": "Bad Moon Rising",
    "desc": "死亡、免死保护与复活的暗夜博弈，含 4 位特色恶魔，5–15 人。",
}

BMR_ROLES = {
    # 镇民（13）
    "grandmother": dict(cn="祖母", team="townsfolk", info="granny",
                        ability="首夜得知一名善良玩家（孙子）及其角色。若恶魔杀死孙子，你也会死亡。"),
    "sailor": dict(cn="水手", team="townsfolk", act=1, alive_only=True,
                   ability="每晚选择一名存活玩家：你或他之一醉酒直到下个黄昏。你不会死亡。"),
    "chambermaid": dict(cn="侍女", team="townsfolk", act=2, not_self=True, alive_only=True, info="number",
                        ability="每晚选择两名存活的其他玩家，得知今晚他们中有几人因自身能力而醒来。"),
    "exorcist": dict(cn="驱魔人", team="townsfolk", act=1, not_self=True,
                     ability="每晚*选择一名与昨晚不同的玩家：若选中恶魔，恶魔得知你的身份且今晚不会醒来。"),
    "innkeeper": dict(cn="旅店老板", team="townsfolk", act=2,
                      ability="每晚*选择两名玩家，今晚他们不会死亡，但其中一人会醉酒直到下个黄昏。"),
    "gambler": dict(cn="赌徒", team="townsfolk", act=1, pick_role="all",
                    ability="每晚*选择一名玩家并猜测他的角色：若猜错，你死亡。"),
    "gossip": dict(cn="造谣者", team="townsfolk",
                   ability="每个白天可公开宣称一件事：若该声明为真，今晚会有一名玩家死亡。"),
    "courtier": dict(cn="廷臣", team="townsfolk", act=0, pick_role="all", optional=True, once=True,
                     ability="每局一次，夜晚可选择一个角色：若他在场，他会醉酒三天三夜。"),
    "professor": dict(cn="教授", team="townsfolk", act=1, dead_only=True, optional=True, once=True,
                      ability="每局一次，夜晚*可选择一名死亡玩家：若他是镇民，他复活。"),
    "minstrel": dict(cn="吟游诗人", team="townsfolk",
                     ability="当爪牙死于处决时，除旅行者外的所有其他玩家醉酒直到明天黄昏。"),
    "tea_lady": dict(cn="茶艺师", team="townsfolk",
                     ability="若与你相邻的两名存活玩家均为善良，他们两人不会死亡。"),
    "pacifist": dict(cn="和平主义者", team="townsfolk",
                     ability="被处决的善良玩家可能不会死亡。"),
    "fool": dict(cn="弄臣", team="townsfolk",
                 ability="你第一次即将死亡时，你不会死亡。"),

    # 外来者（4）
    "goon": dict(cn="莽夫", team="outsider",
                 ability="每晚第一个用能力选择你的玩家醉酒直到下个黄昏，且你转变为他的阵营。"),
    "lunatic": dict(cn="疯子", team="outsider", act=1,
                    ability="你以为自己是恶魔，但其实不是。真恶魔知道你是谁以及你每晚选择了谁。"),
    "tinker": dict(cn="修补匠", team="outsider",
                   ability="你在任何时候都可能死亡。"),
    "moonchild": dict(cn="月之子", team="outsider",
                      ability="当你得知自己死亡时，白天公开选择一名存活玩家：若他是善良的，今晚他死亡。"),

    # 爪牙（4）
    "godfather": dict(cn="教父", team="minion", act=1, info="roles_list",
                      ability="首夜得知哪些外来者在场。若白天有外来者死亡，今晚你选一名玩家死亡。外来者人数 -1 或 +1。"),
    "devils_advocate": dict(cn="魔鬼代言人", team="minion", act=1, alive_only=True,
                            ability="每晚选择一名与昨晚不同的存活玩家：若他明天被处决，他不会死亡。"),
    "assassin": dict(cn="刺客", team="minion", act=1, optional=True, once=True,
                     ability="每局一次，夜晚*可选择一名玩家死亡（无视保护与免死）。"),
    "mastermind": dict(cn="主谋", team="minion",
                       ability="若恶魔死于处决且原本游戏结束，改为再进行一天：该天若有人被处决，其阵营落败。"),

    # 恶魔（4）
    "zombuul": dict(cn="僵怖", team="demon", act=1,
                    ability="每晚*（若今天白天无人死亡）选择一名玩家死亡。你第一次死亡时仍存活但被当作死亡。"),
    "pukka": dict(cn="普卡", team="demon", act=1,
                  ability="每晚选择一名玩家中毒；你之前选中的中毒玩家死亡并恢复健康。"),
    "shabaloth": dict(cn="沙巴洛斯", team="demon", act=2,
                      ability="每晚*选择两名玩家死亡。昨晚被你杀死的玩家之一可能被吐出复活。"),
    "po": dict(cn="珀", team="demon", act=1, optional=True,
               ability="每晚*可选择一名玩家死亡。若昨晚你选择不攻击（蓄力），今晚你选择三名玩家死亡。"),
}

BMR_FIRST_NIGHT = [
    "minion_info", "demon_info", "lunatic_info",
    "sailor", "courtier", "godfather_info", "devils_advocate", "lunatic", "pukka",
    "grandmother", "chambermaid",
]
BMR_OTHER_NIGHTS = [
    "sailor", "innkeeper", "courtier", "gambler", "devils_advocate",
    "lunatic", "exorcist",
    "zombuul", "pukka", "shabaloth", "po",
    "assassin", "godfather", "professor",
    "gossip_kill", "moonchild_kill", "chambermaid",
]
