"""《梦殒春宵》（Sects & Violets）剧本数据（25 角色：13 镇民 / 4 外来者 / 4 爪牙 / 4 恶魔）。"""

SNV_META = {
    "id": "snv",
    "cn": "梦殒春宵",
    "en": "Sects & Violets",
    "desc": "高密度信息推理、疯狂机制与角色变换，最适合搭配 AI 参谋，5–15 人。",
}

SNV_ROLES = {
    # 镇民（13）
    "clockmaker": dict(cn="钟表匠", team="townsfolk", info="number",
                       ability="首夜得知恶魔与距离他最近的爪牙之间相隔多少个座位。"),
    "dreamer": dict(cn="筑梦师", team="townsfolk", act=1, not_self=True, info="dream",
                    ability="每晚选择一名其他玩家，得知一个善良角色和一个邪恶角色，其中一个是他的真实角色。"),
    "snake_charmer": dict(cn="舞蛇人", team="townsfolk", act=1, alive_only=True,
                          ability="每晚选择一名存活玩家：若选中恶魔，你们交换角色与阵营，且原恶魔中毒。"),
    "mathematician": dict(cn="数学家", team="townsfolk", info="number",
                          ability="每晚得知自黎明以来，有多少名玩家的能力因他人能力而未正常工作。"),
    "flowergirl": dict(cn="卖花女孩", team="townsfolk", info="yesno",
                       ability="每晚*得知今天白天恶魔是否投过票。"),
    "town_crier": dict(cn="城镇公告员", team="townsfolk", info="yesno",
                       ability="每晚*得知今天白天是否有爪牙发起过提名。"),
    "oracle": dict(cn="神谕者", team="townsfolk", info="number",
                   ability="每晚*得知死亡玩家中有几名邪恶玩家。"),
    "savant": dict(cn="博学者", team="townsfolk",
                   ability="每个白天可私下向说书人得知两条信息：一条为真，一条为假。"),
    "seamstress": dict(cn="女裁缝", team="townsfolk", act=2, not_self=True, info="yesno", optional=True, once=True,
                       ability="每局一次，夜晚可选择两名其他玩家，得知他们是否属于同一阵营。"),
    "philosopher": dict(cn="哲学家", team="townsfolk", act=0, pick_role="good", optional=True, once=True,
                        ability="每局一次，夜晚可选择一个善良角色获得其能力；若该角色在场，原持有者醉酒。"),
    "artist": dict(cn="艺术家", team="townsfolk",
                   ability="每局一次，白天可私下向说书人问一个“是/否”问题。"),
    "juggler": dict(cn="杂耍艺人", team="townsfolk", info="number",
                    ability="第一天公开猜测至多五名玩家的角色；当晚得知你猜对了几个。"),
    "sage": dict(cn="贤者", team="townsfolk", info="pair_demon", when="killed",
                 ability="若恶魔杀死了你，你得知两名玩家，其中一人是恶魔。"),

    # 外来者（4）
    "mutant": dict(cn="畸形秀演员", team="outsider",
                   ability="如果你“疯狂”地证明自己是外来者，你可能被处决。"),
    "sweetheart": dict(cn="心上人", team="outsider",
                       ability="当你死亡时，一名玩家从此醉酒。"),
    "barber": dict(cn="理发师", team="outsider",
                   ability="如果你今天或今晚死亡，恶魔可以选择两名玩家（不能选其他恶魔）交换角色。"),
    "klutz": dict(cn="呆瓜", team="outsider",
                  ability="当你得知自己死亡时，公开选择一名存活玩家：若他是邪恶的，你的阵营落败。"),

    # 爪牙（4）
    "evil_twin": dict(cn="镜像双子", team="minion",
                      ability="你与一名对立阵营的好人互相知道彼此。若他被处决，邪恶获胜；你们均存活时好人无法获胜。"),
    "witch": dict(cn="女巫", team="minion", act=1,
                  ability="每晚选择一名玩家：若他明天发起提名，他立即死亡（仅剩三人存活时失效）。"),
    "cerenovus": dict(cn="洗脑师", team="minion", act=1, pick_role="good",
                      ability="每晚选择一名玩家和一个善良角色：他明天必须“疯狂”地证明自己是该角色，否则可能被处决。"),
    "pit_hag": dict(cn="麻脸巫婆", team="minion", act=1, pick_role="all",
                    ability="每晚*选择一名玩家和一个不在场角色，将他变成该角色（若变出恶魔，今晚由说书人决定谁死亡）。"),

    # 恶魔（4）
    "fang_gu": dict(cn="方古", team="demon", act=1,
                    ability="每晚*选择一名玩家死亡。第一个被你选中的外来者会变成邪恶方古，而你死亡。外来者 +1。"),
    "vigormortis": dict(cn="亡骨魔", team="demon", act=1,
                        ability="每晚*选择一名玩家死亡。被你杀死的爪牙保留能力，且相邻一名镇民中毒。外来者 -1。"),
    "no_dashii": dict(cn="诺-达鲺", team="demon", act=1,
                      ability="每晚*选择一名玩家死亡。与你相邻的两名镇民永久中毒。"),
    "vortox": dict(cn="涡流", team="demon", act=1,
                   ability="每晚*选择一名玩家死亡。所有镇民的能力都会产生错误信息。若白天无人被处决，邪恶获胜。"),
}

SNV_FIRST_NIGHT = [
    "minion_info", "demon_info",
    "philosopher", "snake_charmer", "evil_twin_info", "witch", "cerenovus",
    "clockmaker", "dreamer", "seamstress", "mathematician",
]
SNV_OTHER_NIGHTS = [
    "philosopher", "snake_charmer", "witch", "cerenovus", "pit_hag",
    "fang_gu", "vigormortis", "no_dashii", "vortox",
    "barber_swap", "sweetheart_drunk", "sage",
    "dreamer", "flowergirl", "town_crier", "oracle", "seamstress", "juggler", "mathematician",
]
