"""接口端到端测试（需要先启动服务：uvicorn app:app --port 8000）。会新建一个房间。
用法：python test_api.py [--model] [地址]   加 --model 会真实调用模型生成推荐；地址默认 http://127.0.0.1:8000"""
import json
import sys
import urllib.error
import urllib.request

BASE = next((a for a in sys.argv[1:] if a.startswith("http")), "http://127.0.0.1:8000").rstrip("/")


ST = None


def req(path, body=None, token=None, expect=200):
    if path.startswith("/api/st/"):
        path = ST + path[len("/api/st"):]
    data = None if body is None else json.dumps(body).encode()
    r = urllib.request.Request(BASE + path, data=data, method="GET" if body is None else "POST",
                               headers={"content-type": "application/json", "x-token": token or ""})
    try:
        with urllib.request.urlopen(r, timeout=180) as f:
            code, out = f.status, json.loads(f.read())
    except urllib.error.HTTPError as e:
        code, out = e.code, json.loads(e.read() or b"{}")
    assert code == expect, (path, code, out)
    return out


def main(with_model):
    global ST
    room = req("/api/rooms", {})
    tok, rid = room["st_token"], room["room"]
    ST = f"/api/r/{rid}/st"
    req("/api/st/state", token="wrong", expect=403)
    roles = ["washerwoman", "empath", "drunk", "fortune_teller", "monk", "poisoner", "imp", "ravenkeeper"]
    req("/api/st/event", {"t": "setup", "roles": roles[:7]}, tok, expect=400)  # 人数配置不对
    s = req("/api/st/event", {"t": "setup", "roles": roles, "drunk_as": "chef", "red_herring": 5,
                              "names": list("ABCDEFGH"), "bluffs": ["mayor", "soldier", "virgin"]}, tok)
    assert s["pending"]["kind"] == "ack"
    req("/api/st/event", {"t": "setup", "roles": roles}, tok, expect=400)  # 已开局

    # 玩家视角隔离
    links = s["links"]
    k3 = links["3"].split("k=")[1]
    p3 = req(f"/api/r/{rid}/p/3?k={k3}")
    assert p3["role"] == "chef" and not p3["evil"] and "reveal" not in p3, p3   # 酒鬼看到的是厨师
    assert "roles" not in p3 and "drunk" not in json.dumps(p3)
    req(f"/api/r/{rid}/p/4?k={k3}", expect=403)                                          # 别人的令牌不能看
    k7 = links["7"].split("k=")[1]
    p7 = req(f"/api/r/{rid}/p/7?k={k7}")
    assert p7["role"] == "imp" and p7["minions"] == [6] and p7["bluffs"] == ["mayor", "soldier", "virgin"]

    step = lambda b: req("/api/st/event", {"t": "step", **b}, tok)
    step({}), step({})
    s = step({"targets": [2]})                                                   # 毒共情者
    p = s["pending"]
    assert p["kind"] == "info" and p["seat"] == 1 and p["sober"] and p["options_count"] > 0
    req("/api/st/event", {"t": "step", "info": {"players": [2, 3], "role": "monk"}}, tok, expect=400)

    sol = req("/api/st/solve", token=tok)
    assert sol["consistent"]
    ev = req("/api/st/evaluate", {"infos": {"1": {"players": [4, 8], "role": "fortune_teller"}}}, tok)
    assert ev["after"]["consistent"] and not ev["errors"]
    ev = req("/api/st/evaluate", {"infos": {"1": {"players": [2, 3], "role": "monk"}}}, tok)
    assert "1" in ev["errors"]

    if with_model:
        for model in ("dllm", "ar"):
            r = req("/api/st/recommend", {"intent": {"kind": "frame", "seat": 5}, "model": model}, tok)
            print(model, r["model"], f"{r['latency']:.1f}s", "error:", r["error"],
                  [(c["source"], c["fixed"]) for c in r["candidates"]])
            assert len(r["candidates"]) == 3 and all(c["result"]["consistent"] is not None for c in r["candidates"])
            assert all(str(sl["seat"]) in {str(k) for k in c["infos"]} for c in r["candidates"] for sl in r["slots"])
        assert req("/api/st/state", token=tok)["meta"]["intent"]["seat"] == 5      # 意图沿用

    s = step({"info": {"players": [4, 8], "role": "fortune_teller"}})
    s = step({"info": {"number": 2}})                                            # 酒鬼厨师
    s = step({"info": {"number": 2}})                                            # 中毒共情者
    s = step({"targets": [5, 6]})
    s = step({"info": {"yes": True}})
    assert s["phase"] == "day"
    p4 = req(f"/api/r/{rid}/p/4?k={links['4'].split('k=')[1]}")
    assert p4["infos"][0]["info"] == {"yes": True, "players": [5, 6]}

    # 批量预填 + 一次撤销
    n0 = len(s["events"])
    s = req("/api/st/events", [{"t": "claim", "seat": 1, "role": "washerwoman"},
                               {"t": "report", "seat": 1, "night": 1, "info": {"players": [4, 8], "role": "fortune_teller"}}], tok)
    assert len(s["events"]) == n0 + 1 and s["claims"]["1"] == "washerwoman"
    s = req("/api/st/undo", {}, tok)
    assert len(s["events"]) == n0 and "1" not in s["claims"]

    s = req("/api/st/event", {"t": "nominate", "by": 1, "target": 7}, tok)
    s = req("/api/st/event", {"t": "vote", "target": 7, "voters": [1, 2, 3, 4, 5]}, tok)
    s = req("/api/st/event", {"t": "end_day"}, tok)
    assert s["winner"] == "good"
    assert req(f"/api/r/{rid}/p/3?k={k3}")["reveal"]["3"] == "drunk"                      # 结束后才公开
    print("接口测试通过")


if __name__ == "__main__":
    main("--model" in sys.argv)
