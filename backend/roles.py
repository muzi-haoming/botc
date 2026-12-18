"""官方三大剧本角色注册表（暗流涌动 TB / 黯月初升 BMR / 梦殒春宵 S&V）。

向后兼容约束：
- 模块顶层继续导出 ROLES / FIRST_NIGHT / OTHER_NIGHTS / BY_TEAM / CN（默认指向 tb 或全量字典），
  确保既有单测与旧代码零破坏。
- 多剧本入口统一通过 EDITIONS[ed_id] 与 ALL_ROLES 查询。
"""
from ed_bmr import BMR_FIRST_NIGHT, BMR_META, BMR_OTHER_NIGHTS, BMR_ROLES
from ed_snv import SNV_FIRST_NIGHT, SNV_META, SNV_OTHER_NIGHTS, SNV_ROLES
from ed_tb import TB_FIRST_NIGHT, TB_META, TB_OTHER_NIGHTS, TB_ROLES

TEAMS = ["townsfolk", "outsider", "minion", "demon"]

# 人数 -> (镇民, 外来者, 爪牙, 恶魔)
COMPOSITION = {
    5: (3, 0, 1, 1), 6: (3, 1, 1, 1), 7: (5, 0, 1, 1), 8: (5, 1, 1, 1), 9: (5, 2, 1, 1),
    10: (7, 0, 2, 1), 11: (7, 1, 2, 1), 12: (7, 2, 2, 1), 13: (9, 0, 3, 1), 14: (9, 1, 3, 1),
    15: (9, 2, 3, 1),
}


def _normalize_roles(raw: dict) -> dict:
    out = {}
    for k, d in raw.items():
        item = dict(d)
        item.setdefault("act", 0)
        item.setdefault("info", None)
        item.setdefault("when", None)
        item.setdefault("pick_role", None)
        item.setdefault("optional", False)
        item.setdefault("once", False)
        out[k] = item
    return out


def _build_edition(meta: dict, raw_roles: dict, first_night: list, other_nights: list) -> dict:
    roles = _normalize_roles(raw_roles)
    by_team = {t: [r for r, d in roles.items() if d["team"] == t] for t in TEAMS}
    return {
        **meta,
        "roles": roles,
        "teams": by_team,
        "first_night": list(first_night),
        "other_nights": list(other_nights),
    }


EDITIONS = {
    "tb": _build_edition(TB_META, TB_ROLES, TB_FIRST_NIGHT, TB_OTHER_NIGHTS),
    "bmr": _build_edition(BMR_META, BMR_ROLES, BMR_FIRST_NIGHT, BMR_OTHER_NIGHTS),
    "snv": _build_edition(SNV_META, SNV_ROLES, SNV_FIRST_NIGHT, SNV_OTHER_NIGHTS),
}
EDITION_ORDER = ["tb", "bmr", "snv"]

# 全剧本 72 角色汇总字典（供通用校验、中文名映射与数据湖验证使用）
ALL_ROLES = {}
for _ed in EDITION_ORDER:
    for _rid, _rd in EDITIONS[_ed]["roles"].items():
        ALL_ROLES[_rid] = {**_rd, "edition": _ed}

CN = {r: d["cn"] for r, d in ALL_ROLES.items()}

# 兼容旧版 TB 顶层导出
ROLES = EDITIONS["tb"]["roles"]
BY_TEAM = EDITIONS["tb"]["teams"]
FIRST_NIGHT = EDITIONS["tb"]["first_night"]
OTHER_NIGHTS = EDITIONS["tb"]["other_nights"]


def get_edition(ed_id: str | None) -> dict:
    return EDITIONS[ed_id if ed_id in EDITIONS else "tb"]


def edition_roles(ed_id: str | None) -> dict:
    return get_edition(ed_id)["roles"]


def team(role) -> str:
    """role 也可以是 frozenset：兼容旧版求解器通配。"""
    return "townsfolk" if isinstance(role, frozenset) else ALL_ROLES[role]["team"]


def is_evil(role) -> bool:
    return team(role) in ("minion", "demon")


def is_demon(role) -> bool:
    return not isinstance(role, frozenset) and ALL_ROLES[role]["team"] == "demon"


def regs(role, ed_id: str = "tb") -> set:
    """角色可登记成的角色集合（隐士 / 间谍仅在暗流涌动存在）。"""
    if isinstance(role, frozenset):
        return role
    bt = get_edition(ed_id)["teams"]
    if role == "recluse":
        return {"recluse", *bt["minion"], *bt["demon"]}
    if role == "spy":
        return {"spy", *bt["townsfolk"], *bt["outsider"]}
    return {role}


def evil_opts(role) -> tuple:
    """被当作邪恶的可能取值。"""
    return (True, False) if role in ("recluse", "spy") else (is_evil(role),)


def allowed_compositions(n: int, roles: list[str], ed_id: str = "tb") -> list[tuple[int, int, int, int]]:
    """计算给定人数、剧本和已选角色下所有合法的 (镇民, 外来者, 爪牙, 恶魔) 阵营组合。"""
    T, O, M, D = COMPOSITION[n]
    opts = {(T, O, M, D)}
    if ed_id == "tb" and "baron" in roles:
        opts = {(T - 2, O + 2, M, D)}
    elif ed_id == "bmr" and "godfather" in roles:
        # 教父：外来者 -1 或 +1（边界允许 0..4 外来者）
        cand = set()
        for delta in (-1, 1):
            nt, no = T - delta, O + delta
            if nt >= 0 and 0 <= no <= len(EDITIONS["bmr"]["teams"]["outsider"]):
                cand.add((nt, no, M, D))
        opts = cand or opts
    elif ed_id == "snv":
        delta = 0
        if "fang_gu" in roles:
            delta += 1
        if "vigormortis" in roles:
            delta -= 1
        nt, no = T - delta, O + delta
        if nt >= 0 and 0 <= no <= len(EDITIONS["snv"]["teams"]["outsider"]):
            opts = {(nt, no, M, D)}
    return sorted(opts)
