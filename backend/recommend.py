"""说书人信息推荐：模型按意图生成候选 → 规则层修复非法项 → 求解器算好人视角的概率前后对比。
模型失败或候选不足时，用“随机合法候选 + 求解器按意图打分”的搜索补足，并标明来源。"""
import asyncio
import json
import os
import random
import re
import time
from concurrent.futures import ProcessPoolExecutor

from dotenv import load_dotenv
from openai import AsyncOpenAI

from roles import BY_TEAM, CN, ROLES, regs
from solver import public_view, solve

load_dotenv()

MODELS = {
    "dllm": dict(label="Mercury（dLLM）", model=os.getenv("DLLM_MODEL") or "mercury-2.5",
                 base_url=os.getenv("DLLM_BASE_URL") or "https://api.inceptionlabs.ai/v1", key=os.getenv("DLLM_API_KEY"),
                 extra={"reasoning_effort": os.getenv("DLLM_REASONING") or "instant"}),
    "ar": dict(label="Qwen（AR）", model=os.getenv("AR_MODEL") or "qwen3.5-122b-a10b",
               base_url=os.getenv("AR_BASE_URL") or "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
               key=os.getenv("AR_API_KEY"), extra={"enable_thinking": False}),
    "local": dict(label="本地模型", model=os.getenv("LOCAL_MODEL") or "dream",
                  base_url=os.getenv("LOCAL_BASE_URL") or "http://127.0.0.1:6007/v1", key="local", extra={}),
}
MENU_MAX = 40  # 合法选项不超过这个数就全部列给模型
SOLVE_BUDGET = 1.0  # 单次求解预算（秒）；候选并行求解
_pool = None
_clients = {}


def pool():
    global _pool
    if _pool is None:
        _pool = ProcessPoolExecutor(max_workers=min(4, os.cpu_count() or 2))
    return _pool


# ---------------- 信息位与视图 ----------------
def tonight_slots(st):
    """当夜还没发出的信息位（队列里的 info 步骤），当前步骤在最前。"""
    if st.phase != "night":
        return []
    return [{"seat": q["seat"], "role": q["role"], "sober": st.works(q["seat"])}
            for q in st.queue if q["kind"] == "info" and st._active(q)]  # 会被自动跳过的步骤（死人、无人处决的送葬者）不算


def with_reports(st, view, infos):
    """假设玩家天亮后如实报出这些信息（声称自己以为的角色）。"""
    view = {**view, "claims": dict(view["claims"]), "reports": dict(view["reports"])}
    for s, (role, v) in infos.items():
        if view["claims"].get(s, role) != role:
            continue  # 该玩家声称的是别的角色，这条信息他不会以这个身份报出
        view["claims"][s] = role
        view["reports"][(s, st.day)] = (role, v)
    return view


def base_view(st):
    """当前好人视角 + 今晚已经发出的信息（天亮会被报出）。"""
    given = {i["seat"]: (i["role"], i["info"]) for i in st.infos if i["night"] == st.day}
    return with_reports(st, public_view(st), given)


def _solve(view):
    return solve(view, budget=SOLVE_BUDGET)


async def solve_many(views):
    loop = asyncio.get_running_loop()
    return await asyncio.gather(*(loop.run_in_executor(pool(), _solve, v) for v in views))


def demon_seat(st):
    return next((s for s in st.alive if st.roles[s] == "imp"), None)


# ---------------- 意图打分（搜索补足 + 排序参考） ----------------
def objective(intent, res, st):
    if not res.get("consistent"):
        return -9.0
    d, pd, pe = demon_seat(st), res["p_demon"], res["p_evil"]
    kind = intent.get("kind", "balance")
    if kind == "frame" and intent.get("seat"):
        return pe[intent["seat"]] - 0.5 * max(0.0, pd[d] - 0.4)
    if kind == "protect":
        return -pd[d]
    if kind == "help":
        return pd[d]
    target = min(0.5, 0.15 + 0.08 * (st.day - 1))  # 平衡：真恶魔在好人眼中的概率随天数缓慢上升
    return -abs(pd[d] - target)


# ---------------- 提示词与解析 ----------------
def fmt_info(role, v, names=None):
    nm = (lambda s: f"{s}号") if names is None else (lambda s: f"{s}号{names[s - 1]}")
    if v.get("none"):
        return "场上没有外来者"
    if "players" in v and "role" in v:
        return f"{nm(v['players'][0])}、{nm(v['players'][1])} 之一是{CN[v['role']]}"
    if "number" in v:
        return f"数字 {v['number']}"
    if "yes" in v:
        return f"{nm(v['players'][0])}、{nm(v['players'][1])} 中{'有' if v['yes'] else '没有'}恶魔"
    if "player" in v:
        return f"{nm(v['player'])} 是{CN[v['role']]}"
    return f"角色 {CN[v['role']]}"


def _regs(st, p):
    return regs(st.roles[p])


INTENT_TEXT = {"balance": "平衡局势：不让好人太早破案，也不让好人毫无头绪",
               "frame": "诬陷 {seat} 号：让好人怀疑他是邪恶/恶魔", "protect": "保护恶魔：让真恶魔在好人眼中更安全",
               "help": "给好人一点甜头：让好人离真相近一点"}


def build_prompt(st, slots, options, intent, before):
    names, d = st.names, demon_seat(st)
    L = [f"你是《血染钟楼·暗流涌动》的说书人助手。现在是第 {st.day} 夜，{st.n} 人局。请为今晚的信息位设计信息。", "",
         "【魔典（真实身份，只有说书人知道）】"]
    for s in st.seats:
        tags = []
        if s not in st.alive:
            tags.append("已死亡")
        if st.roles[s] == "drunk":
            tags.append(f"酒鬼，以为自己是{CN[st.drunk_as]}")
        if st.poisoned(s):
            tags.append("今晚中毒")
        if s == st.red_herring:
            tags.append("红鲱鱼")
        claim = st.claims.get(s)
        tags.append(f"公开声称{CN[claim]}" if claim else "尚未声称身份")
        tags.append(f"好人眼中是恶魔的概率 {before['p_demon'][s]:.0%}" if before.get("consistent") else "")
        L.append(f"- {s}号 {names[s - 1]}：{CN[st.roles[s]]}（{st.roles[s]}）；" + "；".join(t for t in tags if t))
    L += ["", "【已经发出的信息】"]
    L += [f"- 第{i['night']}夜 {i['seat']}号（{CN[i['role']]}）：{fmt_info(i['role'], i['info'])}" for i in st.infos] or ["- 无"]
    pub = [e for e in st.public if e[0] != "night"]
    if pub or st.deaths:
        L += ["", "【公开事件】"] + [f"- {s}号 死于第{k}{'夜' if ph == 'night' else '天'}（{c}）" for s, ph, k, c in st.deaths]
    L += ["", "【说书人意图】", INTENT_TEXT[intent.get("kind", "balance")].format(seat=intent.get("seat"))]
    if intent.get("text"):
        L.append("补充：" + intent["text"])
    L += ["", "【今晚的信息位】（清醒的玩家必须给真信息；醉酒/中毒的可以给任意格式合法的信息，通常应看起来可信）"]
    for sl in slots:
        s, role = sl["seat"], sl["role"]
        opts = options[s]
        L.append(f"- {s}号 {CN[role]}（{role}）：{'清醒，必须为真' if sl['sober'] else '醉酒/中毒，可以给假信息'}")
        if len(opts) <= MENU_MAX:
            L.append("  合法信息（只能从中选一条原样抄写）：" + " | ".join(json.dumps(o, ensure_ascii=False) for o in opts))
        elif ROLES[role]["info"] == "pair":  # 选项太多：给出约束而不是全列
            cat = [o["role"] for o in opts if "role" in o]
            L.append(f'  格式 {{"players":[a,b],"role":"<角色>"}}：a、b 是两名不同的玩家，都不能是 {s} 号自己；'
                     f"role 只能是：{', '.join(sorted(set(cat)))}" + ('；也可以 {"none":true}' if {"none": True} in opts else ""))
            if sl["sober"]:  # 真信息：两人中必须有一人“真是”这个角色（含隐士/间谍的登记）
                anchors = {}
                for o in opts:
                    if "players" in o:
                        for p in o["players"]:
                            if o["role"] in _regs(st, p):
                                anchors.setdefault(o["role"], set()).add(p)
                L.append("  必须为真：a、b 中至少一人真是该角色。可用的“真身”：" + "；".join(
                    f"{r}→{'/'.join(f'{p}号' for p in sorted(ps))}" for r, ps in sorted(anchors.items())) + "；另一人任意")
        else:
            L.append(f"  共 {len(opts)} 条合法信息，格式示例：{json.dumps(opts[0], ensure_ascii=False)}")
    L += ["", "role 字段用英文 ID：" + ", ".join(ROLES), "",
          f"给出 3 组不同思路的方案。每组的 infos 必须包含全部 {len(slots)} 个信息位：" + "、".join(f"{sl['seat']}号" for sl in slots)
          + "。信息直接写成 JSON 对象（不要写成字符串）。只输出一个 JSON 对象，不要其他文字：",
          '{"candidates":[{"infos":{"<座位号>":<信息JSON>, ...},"reason":"<一句话说明这样给的意图>"}, ...]}']
    return "\n".join(L)


def _norm(v):
    """只宽容格式（整条信息写成 JSON 字符串、大小写、空格、数字写成字符串），不宽容语义。"""
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except json.JSONDecodeError:
            return v
    if not isinstance(v, dict):
        return v
    v = dict(v)
    if isinstance(v.get("role"), str):
        v["role"] = v["role"].strip().lower().replace(" ", "_")
    if isinstance(v.get("players"), list):
        v["players"] = [int(x) if isinstance(x, str) and x.strip().isdigit() else x for x in v["players"]]
    for k in ("number", "player"):
        if isinstance(v.get(k), str) and v[k].strip().isdigit():
            v[k] = int(v[k])
    if isinstance(v.get("yes"), str):
        v["yes"] = v["yes"].strip().lower() in ("true", "yes", "是")
    return v


def _balanced(text, i):
    """从 text[i] == '{' 开始找配对的 '}'（跳过字符串里的括号），返回结束下标或 -1。"""
    depth, in_str, esc = 0, False, False
    for j in range(i, len(text)):
        c = text[j]
        if in_str:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                in_str = False
            continue
        if c == '"':
            in_str = True
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return j
    return -1


def _salvage(text):
    """整体 JSON 坏了（多一个括号之类）时，逐个抠出 "infos":{...} 和后面的 reason。"""
    out = []
    for m in re.finditer(r'"infos"\s*:\s*\{', text):
        end = _balanced(text, m.end() - 1)
        if end < 0:
            continue
        try:
            infos = json.loads(text[m.end() - 1:end + 1])
        except json.JSONDecodeError:
            continue
        r = re.search(r'"reason"\s*:\s*"((?:[^"\\]|\\.)*)"', text[end:end + 800])
        try:
            reason = json.loads(f'"{r.group(1)}"') if r else ""
        except json.JSONDecodeError:
            reason = r.group(1)
        out.append({"infos": infos, "reason": reason})
    return {"candidates": out}


def parse(text):
    m = re.search(r"\{.*\}", text or "", re.S)
    if not m:
        return []
    try:
        obj = json.loads(m.group(0))
    except json.JSONDecodeError:
        obj = _salvage(m.group(0))
    out = []
    for c in (obj.get("candidates") or [])[:3] if isinstance(obj, dict) else []:
        if not isinstance(c, dict) or not isinstance(c.get("infos"), dict):
            continue
        infos = {}
        for k, v in c["infos"].items():
            try:
                infos[int(str(k).rstrip("号"))] = _norm(v)
            except ValueError:
                pass
        out.append({"infos": infos, "reason": str(c.get("reason") or "")[:200]})
    return out


def _sim(a, b):
    """模型原输出 a 与合法信息 b 的相似度。"""
    if not isinstance(a, dict):
        return 0
    s = 0.0
    for k, v in b.items():
        x = a.get(k)
        if k == "players" and isinstance(x, list):
            s += sum(p in x for p in v)
        elif k == "number" and isinstance(x, int) and not isinstance(x, bool):
            s += 1 / (1 + abs(x - v))
        elif x == v and type(x) is type(v):
            s += 1
    return s


def repair(infos, slots, options, rng):
    """不合法 / 缺失的信息位换成与模型原意最接近的合法信息。返回 (修正后信息, 被修正的座位)。"""
    out, fixed = {}, []
    for sl in slots:
        s, v, opts = sl["seat"], infos.get(sl["seat"]), options[sl["seat"]]
        if v in opts:
            out[s] = v
            continue
        sims = [(_sim(v, o), i) for i, o in enumerate(opts)]
        best = max(x for x, _ in sims)
        out[s] = opts[rng.choice([i for x, i in sims if x == best])]
        fixed.append(s)
    return out, fixed


async def call_model(model_key, prompt):
    if model_key not in MODELS:
        raise RuntimeError("本局模型推荐额度已用完，改用搜索")
    cfg = MODELS[model_key]
    if not cfg["key"]:
        raise RuntimeError(f"没有配置 {model_key} 的 API key（backend/.env）")
    if model_key not in _clients:
        _clients[model_key] = AsyncOpenAI(api_key=cfg["key"], base_url=cfg["base_url"], max_retries=0)
    for attempt in range(4):  # 免费额度会 429，退避重试
        try:
            r = await _clients[model_key].chat.completions.create(
                model=cfg["model"], messages=[{"role": "user", "content": prompt}], temperature=0.8,
                max_tokens=3000, extra_body=cfg["extra"], timeout=60)
            return r.choices[0].message.content
        except Exception as e:  # noqa: BLE001 —— 网络 / 限流 / 服务错误都按重试处理
            if attempt == 3 or "429" not in str(e) and "rate" not in str(e).lower():
                raise
            await asyncio.sleep(1.5 * (attempt + 1))


# ---------------- 对外接口 ----------------
async def evaluate(st, infos_list):
    """infos_list: [{座位: 信息}]。返回 (before, [after...])，before = 当前好人视角。"""
    slots = {sl["seat"]: sl["role"] for sl in tonight_slots(st)}
    base = base_view(st)
    views = [base] + [with_reports(st, base, {s: (slots[s], v) for s, v in inf.items() if s in slots})
                      for inf in infos_list]
    res = await solve_many(views)
    return res[0], res[1:]


async def recommend(st, intent, model_key="dllm", seed=None):
    slots = tonight_slots(st)
    if not slots:
        return {"slots": [], "candidates": [], "error": "现在没有需要发信息的信息位"}
    rng = random.Random(seed)
    options = {sl["seat"]: st.info_options(sl["role"], sl["seat"]) for sl in slots}
    before = (await solve_many([base_view(st)]))[0]
    t0, err, raw = time.perf_counter(), None, ""
    cands = []
    try:
        raw = await call_model(model_key, build_prompt(st, slots, options, intent, before))
        for c in parse(raw):
            infos, fixed = repair(c["infos"], slots, options, rng)
            cands.append({"infos": infos, "fixed": fixed, "reason": c["reason"], "source": "model"})
    except Exception as e:  # noqa: BLE001
        err = f"模型调用失败：{e}"[:300]
    latency = time.perf_counter() - t0
    if not cands and not err:
        err = "模型输出无法解析"

    seen, uniq = set(), []
    for c in cands:
        key = json.dumps(sorted(c["infos"].items()), sort_keys=True)
        if key not in seen:
            seen.add(key)
            uniq.append(c)
    if len(uniq) < 3:  # 搜索补足：随机合法候选里按意图挑最好的
        pool_c = []
        for _ in range(12):
            infos = {s: rng.choice(o) for s, o in options.items()}
            key = json.dumps(sorted(infos.items()), sort_keys=True)
            if key not in seen:
                seen.add(key)
                pool_c.append(infos)
        if pool_c:
            _, res = await evaluate(st, pool_c)
            ranked = sorted(zip(pool_c, res), key=lambda x: -objective(intent, x[1], st))
            uniq += [{"infos": inf, "fixed": [], "reason": "搜索：随机合法候选中最符合意图的一组", "source": "search"}
                     for inf, _ in ranked[:3 - len(uniq)]]
    _, after = await evaluate(st, [c["infos"] for c in uniq])
    for c, r in zip(uniq, after):
        c["result"] = r
        c["score"] = objective(intent, r, st)
    return {"slots": slots, "options_count": {s: len(o) for s, o in options.items()}, "before": before,
            "candidates": uniq, "model": MODELS.get(model_key, {}).get("label", "搜索"), "latency": latency, "error": err,
            "demon": demon_seat(st)}
