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

        # 1. 健康检查最小暴露与安全响应头、元数据
        r = client.get("/api/health")
        assert r.status_code == 200 and r.json() == {"ok": True}, r.json()
        assert r.headers.get("x-content-type-options") == "nosniff"
        assert r.headers.get("x-frame-options") == "DENY"
        assert r.headers.get("referrer-policy") == "no-referrer"
        assert "camera=()" in (r.headers.get("permissions-policy") or "")
        csp = r.headers.get("content-security-policy") or ""
        assert "frame-ancestors 'none'" in csp and "object-src 'none'" in csp and "script-src 'self'" in csp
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

        # 3. 推荐接口：非法 intent / 非法 exclude 必须 400 而非 500
        r = client.post("/api/recommend", json={"events": events, "intent": {"kind": "frame", "seat": 99}})
        assert r.status_code == 400
        r = client.post("/api/recommend", json={"events": events, "intent": {"kind": "unknown"}})
        assert r.status_code == 400
        r = client.post("/api/recommend", json={"events": events, "exclude": {"bad_seat": {"number": 1}}})
        assert r.status_code == 400
        r = client.post("/api/recommend", json={"events": events, "exclude": {"5": {"number": 1}}})  # 5号投毒者无信息位
        assert r.status_code == 400
        # 非法不可哈希 targets 返回 400 而非 500
        r = client.post("/api/apply", json={"events": events[:1], "event": {"t": "step", "targets": [[2]]}})
        assert r.status_code == 400

        # 4. 正常推荐（含带多余注入键的 exclude，应自动净化剥离多余键，且落盘脱敏玩家姓名）
        r = client.post("/api/recommend", json={
            "events": events,
            "intent": {"kind": "frame", "seat": 3, "text": "3号白天准备跳厨师"},
            "exclude": {"1": {"players": [2, 3], "role": "empath", "inject": "A" * 5000}},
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
            "meta": {"reason": "reset", "room_id": "AB12CD", "junk": "X" * 10000},
            "client_id": "test_client",
            "game_id": "test_game",
        })
        assert r.status_code == 200 and r.json()["ok"] is True

        # 非法遥测（垃圾 payload / 非法 role / 非法 rec_id）必须被拒绝且不落盘
        r = client.post("/api/telemetry/outcome", json={
            "rec_id": "../escape",
            "seat": 1,
            "role": "washerwoman",
            "final_info": {"number": 1},
        })
        assert r.status_code == 200 and r.json()["ok"] is False
        r = client.post("/api/telemetry/outcome", json={
            "rec_id": rec_out["rec_id"],
            "seat": 1,
            "role": "washerwoman",
            "final_info": {"junk": "A" * 10000},
        })
        assert r.status_code == 200 and r.json()["ok"] is False

        # 6. 验证数据湖三类 JSONL 文件均已正确落盘，且完成净化与姓名脱敏
        rows = {}
        for kind in ("rec", "rec_outcome", "game"):
            files = list((Path(tmp) / kind).glob("*.jsonl"))
            assert len(files) == 1, (kind, files)
            lines = files[0].read_text(encoding="utf-8").strip().splitlines()
            assert len(lines) == 1, (kind, len(lines))
            row = json.loads(lines[0])
            assert row["schema_version"] == 1 and row["type"] == kind
            assert row["client_id"] == "test_client" and row["game_id"] == "test_game"
            rows[kind] = row

        # 验证 exclude 注入键已剥离、meta 垃圾键已剥离、玩家真名已脱敏
        assert rows["rec"]["payload"]["exclude"] == {"1": {"players": [2, 3], "role": "empath"}}
        assert rows["rec"]["payload"]["events"][0]["names"] == ["1号", "2号", "3号", "4号", "5号", "6号"]
        assert rows["game"]["payload"]["events"][0]["names"] == ["1号", "2号", "3号", "4号", "5号", "6号"]
        assert rows["game"]["payload"]["meta"] == {"reason": "reset", "room_id": "AB12CD"}

        # 7. 验证数据湖单行上限与磁盘剩余空间保护
        import lake as lake_mod
        assert lake_mod.append("rec", {"blob": "A" * (70 * 1024)}) is False
        os.environ["LAKE_MIN_FREE_MB"] = "999999999"
        try:
            assert lake_mod.append("rec", {"small": 1}) is False
        finally:
            os.environ.pop("LAKE_MIN_FREE_MB", None)

        # 8. 验证请求体超限保护（> 128KB → 413）
        r = client.post("/api/telemetry/game", content=b"x" * (130 * 1024), headers={"content-type": "application/json"})
        assert r.status_code == 413

        # 9. 验证上游 LLM 异常不向前端泄露内部敏感文本
        import recommend as rec_mod
        orig_call = rec_mod.call_model
        os.environ["LLM_API_KEY"] = "dummy-key-for-test"
        async def _boom(*_a, **_kw):
            raise RuntimeError("internal_secret_endpoint https://10.9.9.9/v1 auth=secret123")
        rec_mod.call_model = _boom
        try:
            r = client.post("/api/recommend", json={"events": events[:2]})
            assert r.status_code == 200
            err_msg = r.json().get("error") or ""
            assert "10.9.9.9" not in err_msg and "secret123" not in err_msg and err_msg != ""
        finally:
            rec_mod.call_model = orig_call
            os.environ["LLM_API_KEY"] = ""

        # 10. 验证站内反馈接口（校验、脱敏对局快照、蜜罐拦截与落盘）
        r = client.post("/api/feedback", json={"category": "bug", "content": "太短"})
        assert r.status_code == 400
        r = client.post("/api/feedback", json={"category": "invalid", "content": "测试反馈内容超过五个字"})
        assert r.status_code == 400
        # 蜜罐命中静默返回 ok 但不写入数据湖
        r = client.post("/api/feedback", json={"category": "suggestion", "content": "垃圾广告内容超过五个字", "website": "http://spam.example"})
        assert r.status_code == 200 and r.json()["ok"] is True
        assert not list((Path(tmp) / "feedback").glob("*.jsonl"))
        # 正常携带对局快照反馈，验证姓名已脱敏
        r = client.post("/api/feedback", json={
            "category": "bug",
            "content": "第2天投票时希望按钮再大一点，手机点起来更顺手",
            "contact": "小红书@测试玩家",
            "page": "room",
            "room_id": "AB12CD",
            "events": events,
            "client_id": "test_client",
            "game_id": "test_game",
        })
        assert r.status_code == 200 and r.json()["ok"] is True
        fb_files = list((Path(tmp) / "feedback").glob("*.jsonl"))
        assert len(fb_files) == 1
        fb_row = json.loads(fb_files[0].read_text(encoding="utf-8").strip())
        assert fb_row["type"] == "feedback"
        assert fb_row["payload"]["category"] == "bug"
        assert fb_row["payload"]["contact"] == "小红书@测试玩家"
        assert fb_row["payload"]["game"]["events"][0]["names"] == ["1号", "2号", "3号", "4号", "5号", "6号"]

        # 11. 验证隐蔽管理员统计接口：未配密钥 404 → 错密钥 401 → 连续错 5 次 429 锁定 → 换 IP 正确密钥 200
        import admin_stats as adm_mod
        os.environ.pop("ADMIN_TOKEN", None)
        assert client.get("/api/admin/overview").status_code == 404

        os.environ["ADMIN_TOKEN"] = "SuperSecretTestToken_2026"
        try:
            # 模拟一局只走了 2 步就离开的“试用局”（不调 /api/telemetry/game），验证仍被自动记录且同局 Upsert 去重
            trial_gid = "deadbeef12345678"
            trial_cid = "cafe000011112222"
            tr1 = client.post("/api/apply", json={
                "events": [],
                "event": {"t": "setup", "edition": "tb", "roles": ["washerwoman", "chef", "empath", "saint", "poisoner", "imp"], "names": ["甲", "乙", "丙", "丁", "戊", "己"]},
                "game_id": trial_gid,
                "client_id": trial_cid,
                "room_id": "TRY001",
            })
            assert tr1.status_code == 200, tr1.text
            tr2 = client.post("/api/apply", json={
                "events": tr1.json()["events"],
                "event": {"t": "step", "targets": [2]},
                "game_id": trial_gid,
                "client_id": trial_cid,
                "room_id": "TRY001",
            })
            assert tr2.status_code == 200, tr2.text

            # 正确密钥验证聚合统计准确（含 live 两档实时在线 & 半途试用局快照）
            r = client.get("/api/admin/overview", headers={"Authorization": "Bearer SuperSecretTestToken_2026"})
            assert r.status_code == 200, r.text
            ov = r.json()
            assert ov["live"]["active_users"] >= 1
            assert ov["live"]["active_games"] >= 1
            assert any(x["room_id"] == "TRY001" for x in ov["live"]["active_list"])
            trial_games = [g for g in ov["recent_games"] if g["game_id"] == trial_gid]
            assert len(trial_games) == 1 and trial_games[0]["events_count"] == 2 and trial_games[0]["status"] == "active"
            assert trial_games[0]["raw_record"]["events"][0]["names"] == ["1号", "2号", "3号", "4号", "5号", "6号"]  # 已脱敏
            assert ov["summary"]["total_games"] >= 2
            assert ov["summary"]["total_recs"] >= 1
            assert ov["summary"]["total_feedback"] == 1
            assert ov["summary"]["today_setups"] >= 1
            assert len(ov["trend_14d"]) == 14
            assert ov["recent_feedback"][0]["contact"] == "小红书@测试玩家"
            assert ov["recent_feedback"][0]["game"]["n"] == 6
            assert len(ov["recent_outcomes"]) == 1
            assert len(ov["lake_files"]) >= 5
            assert "raw_record" in ov["recent_recs"][0] and "raw_record" in ov["recent_games"][0]

            # 验证数据湖 .tar.gz 安全打包导出（未鉴权 401，鉴权通过返回合法 gzip 归档，且含 sessions/）
            assert client.get("/api/admin/lake/export").status_code == 401
            er = client.get("/api/admin/lake/export", headers={"Authorization": "Bearer SuperSecretTestToken_2026"})
            assert er.status_code == 200 and er.headers.get("content-type") == "application/gzip"
            import io, tarfile
            with tarfile.open(fileobj=io.BytesIO(er.content), mode="r:gz") as tf:
                names = tf.getnames()
                assert any(n.startswith("lake/game/") for n in names) and any(n.startswith("lake/sessions/") for n in names) and any(n.startswith("lake/feedback/") for n in names), names

            # 连续错误 5 次触发防爆破锁定 429
            app_mod._ip_buckets["admin_fail"].clear()
            for _ in range(5):
                assert client.get("/api/admin/overview", headers={"Authorization": "Bearer wrong"}).status_code == 401
            assert client.get("/api/admin/overview", headers={"Authorization": "Bearer SuperSecretTestToken_2026"}).status_code == 429
        finally:
            os.environ.pop("ADMIN_TOKEN", None)
            adm_mod._reset_cache_for_tests()

        print("V1 端到端测试全部通过")


if __name__ == "__main__":
    run()
