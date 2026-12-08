"""FastAPI：提供场景、实验结果，并支持在界面上实时追加采样。启动：uvicorn app:app --reload"""
import urllib.request

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from engine import CN, alive_at_night, claim, must_be_true, slot_options
from experiment import baselines, load_trials, run
from games import load_games
from llm import MODELS, PAIRS, build_prompt
from rules import payload as rules_payload
from scenarios import BY_ID, SCENARIOS

app = FastAPI()


def public(sc):
    n = sc["night"]
    return {
        "id": sc["id"], "title": sc["title"], "night": n, "n": sc["n"], "goal": sc["goal"], "target": sc["target"],
        "red_herring": sc["red_herring"], "poisoned": sc["poisoned"].get(n),
        "deaths": [{"seat": s, "when": w} for s, w in sc["deaths"]], "alive": alive_at_night(sc, n),
        "seats": [{"seat": i, "role": t, "claim": c, "role_cn": CN[t], "claim_cn": CN[c]}
                  for i, (t, c) in enumerate(sc["seats"], 1)],
        "slots": [{"seat": s, "role": claim(sc, s), "role_cn": CN[claim(sc, s)], "must_true": must_be_true(sc, s, n),
                   "n_options": len(slot_options(sc, s)), "options": slot_options(sc, s)[:30],
                   "pick": sc["picks"].get((s, n))} for s in sc["slots"]],
        "history": [{"seat": s, "night": nn, "info": v} for s, nn, v in sc["history"] + sc["evil_tonight"]],
        "prompt": {"raw": build_prompt(sc, sc["slots"]), "pipeline": build_prompt(sc, sc["slots"], menu=True)},
    }


def ready(cfg):
    if cfg["key"] != "local":
        return bool(cfg["key"])
    try:  # 本地 GPU 服务：探测隧道是否通
        urllib.request.urlopen(cfg["base_url"].removesuffix("/v1") + "/docs", timeout=0.5)
        return True
    except OSError:
        return False


@app.get("/api/meta")
def meta():
    return {"models": {k: {"label": v["label"], "ready": ready(v)} for k, v in MODELS.items()},
            "pairs": PAIRS, "roles_cn": CN, "scenarios": [public(s) for s in SCENARIOS]}


@app.get("/api/base")
def base():
    """基础数据：规则、角色、10 局 × 4 夜的对局场景。"""
    games = [{"id": g["id"], "title": g["title"], "n": g["n"], "seed": g["seed"],
              "nights": [{**public(nt["sc"]), "events": nt["events"], "reference": nt["reference"]} for nt in g["nights"]]}
             for g in load_games()]
    return {**rules_payload(), "games": games}


@app.get("/api/results")
def results():
    return {"trials": load_trials(), "baselines": baselines()}


class RunReq(BaseModel):
    scenario: str
    model: str
    n: int = 3
    arch: str = "pipeline"


@app.post("/api/run")
async def live_run(req: RunReq):
    if req.scenario not in BY_ID or req.model not in MODELS:
        raise HTTPException(400, "未知场景或模型")
    if not ready(MODELS[req.model]):
        raise HTTPException(400, f"{MODELS[req.model]['label']} 未就绪（缺 key 或 GPU 服务/隧道未启动）")
    return await run([req.scenario], [req.model], max(1, min(req.n, 10)), arch=req.arch)
