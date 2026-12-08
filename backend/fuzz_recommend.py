"""随机整局 × 每个信息位都请求一次推荐（模型用不可达的本地地址 → 走搜索补足），检查不抛异常、候选全部合法。
用法：python fuzz_recommend.py [局数=20]"""
import asyncio
import os
import random
import sys

os.environ["LOCAL_BASE_URL"] = "http://127.0.0.1:9/v1"  # 不可达：强制模型失败
import bench_solver as b  # noqa: E402
import recommend as rec  # noqa: E402
from game import Game  # noqa: E402


async def one(seed):
    rng = random.Random(seed)
    n = rng.choice(range(5, 13))
    g = Game()
    g.apply(b.deal(rng, n))
    calls = 0
    while g.state.phase != "over" and g.state.day <= 4:
        st = g.state
        if st.phase == "night":
            if st.pending()["kind"] == "info" and rng.random() < 0.5:
                intent = rng.choice([{"kind": "balance"}, {"kind": "protect"}, {"kind": "help"},
                                     {"kind": "frame", "seat": rng.choice([s for s in st.seats if st.roles[s] != "imp"])}])
                r = await rec.recommend(st, intent, "local", seed=seed)
                calls += 1
                assert r["slots"] and 1 <= len(r["candidates"]) <= 3, r
                for c in r["candidates"]:
                    for sl in r["slots"]:
                        st.check_info(sl["role"], sl["seat"], c["infos"][sl["seat"]])  # 非法会抛 RuleError
                    assert "result" in c
            b.night_step(rng, g)
            continue
        b.fill_board(rng, g, {s: rng.choice(b.TF) for s in st.seats if b.is_evil(st.roles[s])}) if st.day == 1 and rng.random() < 0.5 else None
        b.day_actions(rng, g)
        if g.state.phase == "day":
            g.apply({"t": "end_day"})
    return calls


async def main(games):
    total = 0
    for seed in range(games):
        total += await one(seed)
    print(f"{games} 局，{total} 次推荐，全部合法")


if __name__ == "__main__":
    asyncio.run(main(int(sys.argv[1]) if len(sys.argv) > 1 else 20))
