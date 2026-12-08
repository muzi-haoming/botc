"""推荐解析 / 修复的断言测试（不调用模型）：python test_recommend.py"""
import random

import recommend as rec

# Qwen 实际出现过的坏 JSON：infos 后多一个 }，信息写成字符串
BAD = ('{"candidates":[{"infos":{"1":"{\\"players\\": [2, 5], \\"role\\": \\"empath\\"}","3":"{\\"number\\": 1}"}},'
       '"reason":"理由一 {括号}"},{"infos":{"1":"{\\"players\\": [4, 5], \\"role\\": \\"monk\\"}","3":"{\\"number\\": 2}"}},'
       '"reason":"理由\\"二\\""}]}')

r = rec.parse(BAD)
assert len(r) == 2, r
assert r[0]["infos"] == {1: {"players": [2, 5], "role": "empath"}, 3: {"number": 1}}, r
assert r[0]["reason"] == "理由一 {括号}" and r[1]["reason"] == '理由"二"', r

r = rec.parse('```json\n{"candidates":[{"infos":{"2号":{"number":"1"},"4":{"players":["3",5],"role":"Fortune Teller"}},"reason":"x"}]}\n```')
assert r == [{"infos": {2: {"number": 1}, 4: {"players": [3, 5], "role": "fortune_teller"}}, "reason": "x"}], r
assert rec.parse("没有 JSON") == [] and rec.parse('{"candidates": "坏"}') == []

# 修复：缺失 / 非法的信息位换成最接近的合法信息并记下座位
slots = [{"seat": 2, "role": "empath", "sober": False}, {"seat": 3, "role": "chef", "sober": True}]
options = {2: [{"number": 0}, {"number": 1}, {"number": 2}], 3: [{"number": 1}]}
out, fixed = rec.repair({2: {"number": 5}, 3: {"number": 1}}, slots, options, random.Random(0))
assert out == {2: {"number": 2}, 3: {"number": 1}} and fixed == [2], (out, fixed)
out, fixed = rec.repair({}, slots, options, random.Random(0))
assert fixed == [2, 3] and out[3] == {"number": 1}
print("全部通过")
