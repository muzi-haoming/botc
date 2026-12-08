"""单方案推荐解析 / 规则修复 / 思考开关配置测试（不调用外部模型）：python test_recommend.py"""
import os
import random

import recommend as rec

# 1. 单方案正常 JSON + 代码块包裹 + 大小写/字符串数字宽容
r = rec.parse('```json\n{"infos":{"2号":{"number":"1"},"4":{"players":["3",5],"role":"Fortune Teller"}},"reason":"单方案理由"}\n```')
assert r == {"infos": {2: {"number": 1}, 4: {"players": [3, 5], "role": "fortune_teller"}}, "reason": "单方案理由"}, r

# 2. 兼容模型偶发输出的 candidates 数组与坏括号抢救
BAD = '{"candidates":[{"infos":{"1":"{\\"players\\": [2, 5], \\"role\\": \\"empath\\"}","3":"{\\"number\\": 1}"}},"reason":"理由 {括号}"}]}'
r = rec.parse(BAD)
assert r["infos"] == {1: {"players": [2, 5], "role": "empath"}, 3: {"number": 1}}, r
assert r["reason"] == "理由 {括号}", r

assert rec.parse("没有 JSON") is None
assert rec.parse('{"infos": "坏"}') is None

# 3. 规则修复：缺失 / 非法的信息位换成最接近的合法信息并记下座位
slots = [{"seat": 2, "role": "empath", "sober": False}, {"seat": 3, "role": "chef", "sober": True}]
options = {2: [{"number": 0}, {"number": 1}, {"number": 2}], 3: [{"number": 1}]}
out, fixed = rec.repair({2: {"number": 5}, 3: {"number": 1}}, slots, options, random.Random(0))
assert out == {2: {"number": 2}, 3: {"number": 1}} and fixed == [2], (out, fixed)
out, fixed = rec.repair({}, slots, options, random.Random(0))
assert fixed == [2, 3] and out[3] == {"number": 1}

# 4. 思考模式开关测试
old_model, old_think = os.environ.get("LLM_MODEL"), os.environ.get("LLM_THINKING")
try:
    os.environ["LLM_MODEL"] = "deepseek-chat"
    os.environ["LLM_THINKING"] = "false"
    assert rec.llm_config()["model"] == "deepseek-chat" and rec.llm_config()["thinking"] is False
    os.environ["LLM_THINKING"] = "true"
    assert rec.llm_config()["model"] == "deepseek-reasoner" and rec.llm_config()["thinking"] is True
finally:
    if old_model is None:
        os.environ.pop("LLM_MODEL", None)
    else:
        os.environ["LLM_MODEL"] = old_model
    if old_think is None:
        os.environ.pop("LLM_THINKING", None)
    else:
        os.environ["LLM_THINKING"] = old_think

print("全部通过")
