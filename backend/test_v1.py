"""V1 无状态 API、限流边界、DeepSeek 兜底与 JSONL 数据湖端到端测试：python test_v1.py"""
import json
import os
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient


def run():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["LAKE_DIR"] = tmp
        os.environ["LLM_API_KEY"] = ""  # 测试离线兜底路径，不消耗真实额度
        os.environ["LLM_MODEL"] = "deepseek-chat"
        os.environ["LLM_THINKING"] = "false"

        import app as app_mod

        client = TestClient(app_mod.app)

        # 1. 健康检查与元数据
        r = client.get("/api/health")
        assert r.status_code == 200 and r.json()["ok"] is True
        r = client.get("/api/meta")
        assert r.status_code == 200 and "washerwoman" in r.json()["roles"]

        # 2. 无状态开局与单步推进
        r = client.post("/api/state", json={"events": []})
        assert r.status_code == 200 and r.json()["phase"] == "setup"

        setup_ev = {
            "t": "setup",
            "roles": ["washerwoman", "empath", "drunk", "monk", "poisoner", "imp"],
            "names": ["甲", "乙", "丙", "丁", "戊", "己"],
            "drunk_as": "chef",
            "bluffs": ["soldier", "mayor", "saint"],
        }
        r = client.post("/api/apply", json={"events": [], "event": setup_ev})
        assert r.status_code == 200
        d = r.json()
        assert d["phase"] == "night" and d["pending"]["role"] == "poisoner"
        events = d["events"]

        # 投毒 2 号
        r = client.post("/api/apply", json={"events": events, "event": {"t": "step", "targets": [2]}})
        assert r.status_code == 200
        events = r.json()["events"]
        assert r.json()["pending"]["kind"] == "info" and r.json()["pending"]["role"] == "washerwoman"

        # 3. 推荐接口：非法 intent 必须 400 而非 500
        r = client.post("/api/recommend", json={"events": events, "intent": {"kind": "frame", "seat": 99}})
        assert r.status_code == 400
        r = client.post("/api/recommend", json={"events": events, "intent": {"kind": "unknown"}})
        assert r.status_code == 400

        # 4. 正常推荐（未配 Key 自动走本地规则兜底，且写入数据湖）
        r = client.post("/api/recommend", json={
            "events": events,
            "intent": {"kind": "frame", "seat": 3, "text": "3号白天准备跳厨师"},
            "client_id": "test_client",
            "game_id": "test_game",
        })
        assert r.status_code == 200
        rec_out = r.json()
        assert rec_out["rec_id"] and rec_out["candidate"]["source"] == "fallback"
        assert "1" in rec_out["candidate"]["infos"]

        # 5. 提交信息 + 上报偏好结果 + 归档整局
        info1 = rec_out["candidate"]["infos"]["1"]
        r = client.post("/api/apply", json={"events": events, "event": {"t": "step", "info": info1}})
        assert r.status_code == 200
        events = r.json()["events"]

        # 走完第一夜（3号酒鬼厨师、2号中毒共情者）进入第 1 天，测试投票记录中的 ghost_voters
        for ev in ({"t": "step", "info": {"number": 0}}, {"t": "step", "info": {"number": 0}}):
            r = client.post("/api/apply", json={"events": events, "event": ev})
            assert r.status_code == 200
            events = r.json()["events"]
        # 第 1 天处决 5 号（投毒者）
        for ev in (
            {"t": "nominate", "by": 1, "target": 5},
            {"t": "vote", "target": 5, "voters": [1, 2, 3, 4]},
            {"t": "end_day"},
        ):
            r = client.post("/api/apply", json={"events": events, "event": ev})
            assert r.status_code == 200
            events = r.json()["events"]
        assert events[-2]["ghost_voters"] == []  # 第 1 天全员存活，无死者票
        # 第 2 夜（僧侣保护 1、小恶魔刀 4、共情者给 0）进入第 2 天
        for ev in (
            {"t": "step", "targets": [1]},
            {"t": "step", "targets": [4]},
            {"t": "step", "info": {"number": 0}},
        ):
            r = client.post("/api/apply", json={"events": events, "event": ev})
            assert r.status_code == 200
            events = r.json()["events"]
        # 第 2 天投票：1、2 号活人票 + 5 号死者票
        r = client.post("/api/apply", json={"events": events, "event": {"t": "nominate", "by": 1, "target": 6}})
        assert r.status_code == 200
        events = r.json()["events"]
        r = client.post("/api/apply", json={"events": events, "event": {"t": "vote", "target": 6, "voters": [5, 1, 2]}})
        assert r.status_code == 200
        events = r.json()["events"]
        assert events[-1]["ghost_voters"] == [5], events[-1]

        r = client.post("/api/telemetry/outcome", json={
            "rec_id": rec_out["rec_id"],
            "seat": 1,
            "role": "washerwoman",
            "day": 1,
            "adopted": True,
            "edited": False,
            "final_info": info1,
            "client_id": "test_client",
            "game_id": "test_game",
        })
        assert r.status_code == 200 and r.json()["ok"] is True

        r = client.post("/api/telemetry/game", json={
            "events": events,
            "meta": {"reason": "reset"},
            "client_id": "test_client",
            "game_id": "test_game",
        })
        assert r.status_code == 200 and r.json()["ok"] is True

        # 6. 验证数据湖三类 JSONL 文件均已正确落盘
        for kind in ("rec", "rec_outcome", "game"):
            files = list((Path(tmp) / kind).glob("*.jsonl"))
            assert len(files) == 1, (kind, files)
            row = json.loads(files[0].read_text(encoding="utf-8").strip())
            assert row["schema_version"] == 1 and row["type"] == kind
            assert row["client_id"] == "test_client" and row["game_id"] == "test_game"

        # 7. 验证请求体超限保护（> 128KB → 413）
        r = client.post("/api/telemetry/game", content=b"x" * (130 * 1024), headers={"content-type": "application/json"})
        assert r.status_code == 413

        print("V1 端到端测试全部通过")


if __name__ == "__main__":
    run()
