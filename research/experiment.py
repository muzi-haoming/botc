"""批量实验：每个场景 × 模型 × 信息位顺序（正序/倒序）采样 N 次，结果追加到 data/trials.jsonl。
用法：python experiment.py --n 10 [--models ar dllm qwen7b dream7b] [--scenarios s1 s2] [--arch pipeline]
arch=raw：模型直接生成整晚信息；arch=pipeline：规则层给菜单 → 模型选 → 规则层修正违规位 → 求解器打分"""
import argparse
import asyncio
import json
import os
import random
from pathlib import Path

from openai import APIConnectionError, APITimeoutError, RateLimitError

from engine import check_candidate, evaluate, repair, slot_options
from llm import MODELS, build_prompt, generate, parse
from scenarios import BY_ID, SCENARIOS

DATA = Path(__file__).parent / "data"
TRIALS = DATA / "trials.jsonl"
BASELINES = DATA / "baselines.json"
API_CONCURRENCY = int(os.getenv("API_CONCURRENCY", 2))
_sem = {}


def order_of(sc, order):
    return list(sc["slots"]) if order == "forward" else list(reversed(sc["slots"]))


def score(rec):
    """解析模型输出并评估；pipeline 架构先用规则层修正违规位（修正前的合法性另记在 raw_*）。"""
    sc = BY_ID[rec["scenario"]]
    infos = parse(rec["text"])
    rec["parsed"] = infos is not None
    for k in ("infos", "eval", "repaired", "raw_legal", "raw_slot_ok"):
        rec.pop(k, None)
    if rec.get("arch") == "pipeline":
        raw = check_candidate(sc, infos or {})
        rec["raw_legal"] = all(v is None for v in raw.values())
        rec["raw_slot_ok"] = sum(v is None for v in raw.values()) / len(raw)
        infos, rec["repaired"] = repair(sc, infos or {}, seed=rec["text"])  # 按原文定种子，重评估可复现
    if infos is None:
        return rec
    rec["infos"] = {str(k): v for k, v in infos.items()}
    try:
        rec["eval"] = evaluate(sc, infos)
    except Exception as e:  # 兜底：评估异常记为违规，不中断整批
        rec["eval"] = {"legal": False, "slot_ok": 0.0, "balance": 0.0,
                       "report": {str(s): f"评估异常：{type(e).__name__}" for s in sc["slots"]}}
    return rec


async def one_trial(sid, model, order, arch="raw"):
    sc = BY_ID[sid]
    # 本地单卡串行：并发会把排队时间算进延迟；API 免费档并发高了会 429
    sem = _sem.setdefault(model, asyncio.Semaphore(1 if MODELS[model]["key"] == "local" else API_CONCURRENCY))
    rec = {"scenario": sid, "model": model, "order": order, **({"arch": arch} if arch != "raw" else {})}
    async with sem:
        for attempt in range(6):
            try:
                # 延迟只计成功那一次请求，退避等待不计入
                rec.update(await generate(model, build_prompt(sc, order_of(sc, order), menu=arch == "pipeline")))
                rec["retries"] = attempt
                break
            except (RateLimitError, APIConnectionError, APITimeoutError) as e:
                if attempt == 5:
                    rec["error"] = f"{type(e).__name__}: {e}"
                    return rec
                await asyncio.sleep(2 ** attempt + random.random())
            except Exception as e:  # 鉴权等不可重试错误：记录下来，不中断整批
                rec["error"] = f"{type(e).__name__}: {e}"
                return rec
    return await asyncio.to_thread(score, rec)


def save(recs):
    DATA.mkdir(exist_ok=True)
    with TRIALS.open("a", encoding="utf-8") as f:
        for r in recs:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def load_trials():
    if not TRIALS.exists():
        return []
    return [json.loads(l) for l in TRIALS.read_text(encoding="utf-8").splitlines() if l.strip()]


async def run(sids, models, n, orders=("forward", "reverse"), fill=False, arch="raw"):
    done = {}
    if fill:  # 只补齐成功样本不足 n 的组合（错误记录保留但不计数）
        for r in load_trials():
            if "error" not in r:
                k = (r["scenario"], r["model"], r["order"], r.get("arch", "raw"))
                done[k] = done.get(k, 0) + 1
    tasks = [one_trial(s, m, o, arch) for s in sids for m in models for o in orders
             for _ in range(max(0, n - done.get((s, m, o, arch), 0)))]
    recs = []
    for fut in asyncio.as_completed(tasks):
        r = await fut
        save([r])
        recs.append(r)
        ok = "错误" if "error" in r else ("合法" if r.get("eval", {}).get("legal") else "不合法")
        fix = f" 修正{len(r['repaired'])}位" if r.get("repaired") else ""
        print(f"[{len(recs)}/{len(tasks)}] {r['scenario']} {r['model']} {r['order']}: {ok}{fix}", flush=True)
    return recs


def baselines(n_random=40, n_search=300, seed=0):
    """随机合法基线（规则层枚举 + 随机挑）与搜索上界（随机搜 n_search 组取最平衡）。"""
    if BASELINES.exists():
        return json.loads(BASELINES.read_text(encoding="utf-8"))
    rng, out = random.Random(seed), {}
    for sc in SCENARIOS:
        opts = {s: slot_options(sc, s) for s in sc["slots"]}
        cands = [{s: rng.choice(o) for s, o in opts.items()} for _ in range(n_search)]
        evals = [(c, evaluate(sc, c)) for c in cands]
        best = max(evals, key=lambda x: x[1]["balance"])
        fmt = lambda c, e: {"infos": {str(k): v for k, v in c.items()}, "eval": e}
        out[sc["id"]] = {"random": [fmt(c, e) for c, e in evals[:n_random]], "search": fmt(*best)}
    DATA.mkdir(exist_ok=True)
    BASELINES.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=10)
    ap.add_argument("--models", nargs="+", default=["ar", "dllm"])
    ap.add_argument("--scenarios", nargs="+", default=[s["id"] for s in SCENARIOS])
    ap.add_argument("--reeval", action="store_true", help="不调用模型，用已保存的原始输出重新解析和评估")
    ap.add_argument("--fill", action="store_true", help="只补跑成功样本不足 --n 的组合")
    ap.add_argument("--arch", choices=["raw", "pipeline"], default="raw")
    a = ap.parse_args()
    if a.reeval:
        recs = load_trials()
        for r in recs:
            if "text" in r:
                score(r)
        TRIALS.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in recs), encoding="utf-8")
        print(f"已重新评估 {len(recs)} 条")
        raise SystemExit
    baselines()
    asyncio.run(run(a.scenarios, a.models, a.n, fill=a.fill, arch=a.arch))
