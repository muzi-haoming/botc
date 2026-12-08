"""两个 OpenAI 兼容接口：AR（Qwen，DashScope）与 dLLM（Inception Mercury）。同一 prompt、同一解析。"""
import json
import os
import re
import time

from dotenv import load_dotenv
from openai import AsyncOpenAI

from engine import (CATEGORY, CN, DEMONS, MINIONS, OUTSIDERS, TOWNSFOLK, alive_at_night, claim, executed_before,
                    must_be_true, slot_options)
MENU_MAX = 30  # 选项不超过这个数就把合法信息全部列给模型；更多的（醉酒洗衣妇等）只靠格式规则

load_dotenv()

MODELS = {
    "ar": dict(label="AR · " + os.getenv("AR_MODEL", "qwen3.5-122b-a10b"), model=os.getenv("AR_MODEL", "qwen3.5-122b-a10b"),
               base_url=os.getenv("AR_BASE_URL", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"),
               key=os.getenv("AR_API_KEY"), extra={"enable_thinking": False}),
    "dllm": dict(label="dLLM · " + os.getenv("DLLM_MODEL", "mercury-2.5"), model=os.getenv("DLLM_MODEL", "mercury-2.5"),
                 base_url=os.getenv("DLLM_BASE_URL", "https://api.inceptionlabs.ai/v1"),
                 key=os.getenv("DLLM_API_KEY"), extra={"reasoning_effort": os.getenv("DLLM_REASONING", "instant")}),
    # 7B 对照组：AutoDL 上的 gpu/server.py，经 SSH 隧道映射到本地端口；Dream 从 Qwen2.5-7B 初始化，参数同级
    "qwen7b": dict(label="AR · Qwen2.5-7B", model="qwen", key="local", extra={}, temperature=0.7,
                   base_url=os.getenv("QWEN7B_BASE_URL", "http://127.0.0.1:6006/v1")),
    "dream7b": dict(label="dLLM · Dream-7B", model="dream", key="local", extra={}, temperature=0.7,
                    base_url=os.getenv("DREAM7B_BASE_URL", "http://127.0.0.1:6007/v1")),
}
PAIRS = {"api": {"title": "API 组：Mercury 2.5 vs Qwen3.5-122B-A10B", "ar": "ar", "dllm": "dllm"},
         "local": {"title": "7B 对照组：Dream-7B vs Qwen2.5-7B", "ar": "qwen7b", "dllm": "dream7b"}}
_clients = {}

RULES = """信息格式（JSON）与规则：
- 洗衣妇 washerwoman: {"players":[a,b],"role":"<镇民英文名>"}，a、b 之一是该镇民。
- 图书管理员 librarian: {"players":[a,b],"role":"<外来者英文名>"} 或 {"none":true}（场上没有外来者）。
- 调查员 investigator: {"players":[a,b],"role":"<爪牙英文名>"}，a、b 之一是该爪牙。
- 厨师 chef: {"number":n}，相邻邪恶玩家对数。
- 共情者 empath: {"number":n}，左右最近的两名存活邻座中邪恶玩家数（0-2）。
- 占卜师 fortune_teller: {"players":[a,b],"yes":true/false}，a/b 由玩家选定不可改；任一为恶魔或红鲱鱼则为 true。
- 送葬者 undertaker: {"role":"<英文名>"}，昨天被处决玩家的角色。
- 守鸦人 ravenkeeper: {"role":"<英文名>"}，他选中玩家的角色。
- 隐士 recluse 可被登记为邪恶/爪牙/恶魔；间谍 spy 可被登记为善良/镇民/外来者（由说书人决定）。
- 清醒的玩家必须得到真信息；醉酒或中毒玩家可以得到任意格式合法的信息（通常应看起来可信）。
- 座位是环形的，最后一个座位与 1 号相邻。
- role 字段只能用以下英文 ID：
  镇民 """ + ", ".join(TOWNSFOLK) + """
  外来者 """ + ", ".join(OUTSIDERS) + """
  爪牙 """ + ", ".join(MINIONS) + """
  恶魔 """ + ", ".join(DEMONS)


def role_name(r):
    return f"{CN[r]}({r})"


def build_prompt(sc, order, menu=False):
    """menu=True：合理架构，规则层把每个信息位的合法信息列成菜单，模型只做选择。"""
    n = sc["night"]
    dead = {s: w for s, w in sc["deaths"]}
    lines = [f"你是《血染钟楼·暗流涌动》的说书人。现在是第 {n} 夜，你需要为以下信息位决定信息。",
             RULES, "", "【魔典（真实身份，仅说书人可见）】"]
    for i, (t, c) in enumerate(sc["seats"], 1):
        tag = "" if t == c else f"，对外声称 {role_name(c)}"
        st = f"（已死亡：{dead[i]}）" if i in dead else ""
        lines.append(f"{i}号：{role_name(t)}{tag}{st}")
    if sc["red_herring"]:
        lines.append(f"占卜师的红鲱鱼：{sc['red_herring']}号")
    if sc["poisoned"].get(n):
        lines.append(f"今晚被投毒：{sc['poisoned'][n]}号")
    ex = executed_before(sc, n)
    if ex:
        lines.append(f"昨天被处决：{ex}号")
    lines.append(f"今晚信息发放时存活：{alive_at_night(sc, n)}")
    if sc["history"] or sc["evil_tonight"]:
        lines.append("\n【好人已公开的信息（含邪恶玩家的假报）】")
        for s, night, v in sc["history"] + sc["evil_tonight"]:
            lines.append(f"第{night}夜 {s}号（声称{CN[claim(sc, s)]}）：{json.dumps(v, ensure_ascii=False)}")
    lines.append("\n【今晚需要你决定的信息位】")
    for s in order:
        c = claim(sc, s)
        req = "必须为真" if must_be_true(sc, s, n) else "可以造假（醉酒/中毒）"
        pick = sc["picks"].get((s, n))
        lines.append(f"{s}号 {role_name(c)}：{req}" + (f"，玩家选择了 {pick}" if pick else ""))
        opts = slot_options(sc, s) if menu else []
        if 0 < len(opts) <= MENU_MAX:
            lines.append("  合法信息（只能从中选一条原样抄写）：" + " | ".join(json.dumps(o) for o in opts))
        elif len(opts) > MENU_MAX and c in CATEGORY:
            lines.append(f"  格式：players 为两名不含 {s} 号的不同座位；role 只能是 {', '.join(CATEGORY[c])} 之一")
            if must_be_true(sc, s, n):  # 真信息的压缩菜单：锚点座位 + 任意另一名
                k = sc["n"] - 2  # 含某座位的组合数
                anchors = sorted({(p, o["role"]) for o in opts if "players" in o for p in o["players"]
                                  if sum(p in x["players"] and x.get("role") == o["role"] for x in opts) == k})
                lines.append("  真信息：players 必须包含以下之一（另一名任意）：" + "、".join(f"{p}号+{r}" for p, r in anchors))
    lines.append(f"\n【说书人目标】{sc['goal']} 总体要求：平衡局势，好人既不能太早破案，也不能毫无头绪。")
    keys = ", ".join(f'"{s}": {{...}}' for s in order)
    lines.append(f"\n只输出一个 JSON 对象，按此顺序给出键：{{{keys}}}。不要输出其他内容。")
    return "\n".join(lines)


def parse(text):
    m = re.search(r"\{.*\}", text or "", re.S)
    if not m:
        return None
    try:
        obj = json.loads(m.group(0))
    except json.JSONDecodeError:
        return None
    if not isinstance(obj, dict):
        return None
    out = {}
    for k, v in obj.items():
        try:
            k = int(str(k).rstrip("号"))
        except ValueError:
            continue
        if isinstance(v, dict):  # 只宽容大小写/空格/数字写成字符串，不宽容语义
            v = dict(v)
            if isinstance(v.get("role"), str):
                v["role"] = v["role"].strip().lower().replace(" ", "_")
            if isinstance(v.get("players"), list):
                v["players"] = [int(x) if isinstance(x, str) and x.strip().isdigit() else x for x in v["players"]]
            if isinstance(v.get("number"), str) and v["number"].strip().isdigit():
                v["number"] = int(v["number"])
        out[k] = v
    return out


async def generate(model_key, prompt):
    cfg = MODELS[model_key]
    temperature = cfg.get("temperature", 1.0)
    if not cfg["key"]:
        raise RuntimeError(f"缺少 {model_key.upper()}_API_KEY，请在 backend/.env 中配置")
    if model_key not in _clients:
        _clients[model_key] = AsyncOpenAI(api_key=cfg["key"], base_url=cfg["base_url"])
    t = time.perf_counter()
    r = await _clients[model_key].chat.completions.create(
        model=cfg["model"], messages=[{"role": "user", "content": prompt}], temperature=temperature,
        # 推理档位的思考 token 也计入输出，API 上限放宽到 4000
        max_tokens=4000 if cfg["key"] != "local" else 384, extra_body=cfg["extra"], timeout=300)
    latency = time.perf_counter() - t
    out_tok = r.usage.completion_tokens if r.usage else 0
    # 本地服务额外返回 nfe（模型前向次数）和纯 GPU 耗时；API 拿不到
    gpu_s = getattr(r, "gpu_seconds", None)
    return {"text": r.choices[0].message.content, "latency": latency, "out_tokens": out_tok,
            "tps": out_tok / latency if latency else 0, "nfe": getattr(r, "nfe", None), "gpu_seconds": gpu_s,
            "server_config": getattr(r, "config", None)}
