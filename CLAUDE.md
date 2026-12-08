# 血染钟楼说书人辅助系统（BotC Storyteller Assistant）

## 背景
- Tuo 的项目。起源于 dLLM（扩散语言模型）公司 Agent 工程师岗的面试 demo，现在目标是**做成真正能在线下局使用的完整系统**，往好的做、往深的做。
- 回答和代码注释用中文。
- 系统特色：**说书人信息推荐系统**（模型按说书人意图生成整晚信息，求解器算出好人视角的概率变化）+ 贴心的触控交互。

## 产品形态（2026-11 grilling 定稿）
- **线下面对面局的电子魔典**：说书人用平板（横屏为主，响应式，手机/电脑也能用），玩家扫码看个人页面。
- 剧本：只做**暗流涌动**（Trouble Brewing），但规则做透；角色定义**数据驱动**（阵营、夜晚顺序、信息格式、登记规则都是声明数据），以后加剧本 = 加数据 + 对应求解规则。
- 人数 5–15，不支持旅行者。
- **不做胜率显示**（判定为伪需求）。
- **不做离线评估**（模型路线是否优于搜索暂无数据；事件日志已记录推荐展示/选择，需要时可补）。

## 功能决定
1. **流程**：开局（人数、身份、座位、酒鬼以为的身份、红鲱鱼、恶魔伪装）→ 夜晚逐步引导 → 白天 → 胜负判定。
   - 夜晚每步说书人只点玩家指的座位，系统**自动结算**（投毒、僧侣保护、士兵免疫、恶魔刀人、自刀传位、红唇女郎接任、守鸦人）。
   - 规则写明“由说书人决定”的地方弹出选择（镇长替死、隐士/间谍登记、传位给谁），不替说书人决定。
   - 白天自动判定处决、圣徒、贞洁者、猎手、镇长胜利、管家投票限制。
   - **单步撤销**。
2. **公开信息板**：白天说书人录入每个座位“声称 X、报了信息 Y”，支持改口（保留历史）。求解器只用信息板 + 公开事件（处决、死亡、贞洁者/猎手结果）。**未录入的座位视为未知**（不自动补全：只给好人补全会让空着的座位恰好是邪恶，泄露身份）；“如实公开”的预填由第 3 步界面给说书人确认。提名/投票只记规则执行需要的部分，不把投票模式当推理信号。
3. **推荐系统**（核心）：
   - 意图输入：快捷按钮（诬陷 [座位] / 保护恶魔 / 给好人甜头 / 平衡）+ 可选自由文本；意图**跨夜沿用**直到说书人修改。
   - 流程：**模型按意图 + 历史生成候选 → 规则层修复非法项（卡片上标“已修正”）→ 求解器算概率前后对比**。全部失败时用搜索基线补足并标来源。
   - 展示 3 张候选卡片：整晚各信息位 + 变化最大的 2–3 个座位概率（如“5 号 14%→41%，真恶魔 22%→18%”）+ 一句话理由。
   - 每个信息位可点开改成任意合法选项，求解器实时重算；另有空白“手动”卡片。
   - 模型可切换，**默认 Mercury（dLLM）**，可换 Qwen API / 本地模型，界面显示所用模型和延迟。
4. **求解器**（`backend/solver.py`）：好人视角枚举所有自洽世界，输出各座位此刻是恶魔 / 邪恶的后验。时间预算（默认 2s）内枚举不完就停，外层随机打乱，已遍历部分是均匀子样本，结果标 `exact=False`（界面标“≈ 近似”）。
   - 实测（`bench_solver.py`）：≤11 人精确枚举最慢 1.4s；12 人中位 1s、最慢 4.7s；13–15 人精确要 3–33s。2s 近似覆盖 6–15%，恶魔后验最大误差 ≤0.08（多数 <0.03）。
   - 推荐面板每条候选要解一次：第 4 步需要并行（多进程）或缩短单次预算，否则 3 条候选在 13 人以上要 6s+。
   - 已知简化（只会让世界偏多、结果偏保守）：不检查夜里死亡的可行性（士兵 / 僧侣 / 平安夜 / 镇长替死）；通配镇民是否贞洁者放行。
5. **玩家页面**：个人笔记本——自己**以为的**身份（酒鬼看到假镇民，绝不泄露）、收到的信息记录、公共状态（座位/存活/死者票）、角色说明。只读。
   - 局域网：说书人电脑跑 FastAPI，每个座位一个带随机令牌的链接；说书人页面同样令牌保护。
   - **服务端按座位过滤**，玩家接口只返回该玩家可见的数据（安全边界，不可简化）。
6. **交互细节**：夜间模式（暗色低亮度）；防偷看（切出或 30s 无操作模糊魔典）；座位圆盘长按快捷录入。

## 架构
- 后端 FastAPI（`backend/`），前端 React + Vite（新写）。
- **状态 = 事件日志**：只存事件序列，当前状态由重放推导；撤销 = 删最后一个事件；每个事件先写数据库再改内存，重启后重放恢复；玩家视图 = 过滤后的视图。一局几百事件，每次全量重放即可。
- `backend/roles.py`：暗流涌动角色数据（声明式）。
- `backend/game.py`：事件 → 状态的重放引擎、规则结算、信息合法性（格式 + 清醒者必须为真）；所有事件字段在这里做类型校验。
- `backend/solver.py`：好人视角求解器（`public_view(state)` → `solve(view)`）。先验含邪恶伪装似然 1/17、酒鬼以为角色的似然，否则声称者会被系统性推向邪恶。
- `backend/recommend.py`：推荐（今晚信息位 → 提示词 → 模型 → 解析/宽容抢救 → 规则修复 → 多进程并行求解前后对比；失败用搜索补足）。选项 >40 时提示词给约束（类别、不能选自己、“真身”锚点）而不是全列。
- `backend/db.py`：存储（SQLAlchemy Core）。`DATABASE_URL` 配 PostgreSQL（Docker compose 内置 postgres:17）；没配时用 SQLite `data/botc.db`（同一套表，start.bat 免装数据库）。表：`rooms`(id, st_secret, game_secret, gid, meta, updated_at)、`seats`(room_id, seat 主键 → 抢座原子)、`events`(room_id, gid, idx → ev JSON)、`recs`。`EventStore` 给 Game 用：先写库再改内存。`create_all` 建表，没有迁移。过期清理在 Python 里比较时间（SQLite 时间无时区）。
- `backend/game.py` 的 `Game(events, store)`：不再读写文件；store 有 `append(idx, ev)` / `pop(idx)`。
- `backend/rooms.py`：房间（数据都在库里；新开一局 = gid+1，旧局事件保留）。说书人令牌 = HMAC(st, "storyteller")；座位令牌 = HMAC(game, "seat{n}:{nonce}")，移出座位换 nonce 即失效。**玩家自己占座（join）只在 setup 阶段允许**：开局后空座位也有身份，放开就能偷看；迟到的人由说书人发座位链接。`Room.apply` 把规则层意外抛出的异常（事件字段类型不对）记日志后转成 400；载入房间时调用 `changed()`（重启时停在投票中会重新开一轮举手）。内存态：`proposals`（夜里当前步骤玩家的提交，事件一变就清）、`requests`（白天提名/开枪申请）、`vote`（时钟投票：order 从被提名者下一位顺时针、interval、started_at、hands；走过的座位锁定；结算时去掉主人没举手的管家）。`wake(seat)` 只描述该座位自己的步骤（邪恶互认、间谍魔典、成为小恶魔）；**唤醒关口**：说书人点“唤醒”（`POST st/wake` → `woken = step_key()`）后玩家手机才亮，防止上一位没闭眼下一位就亮屏；同一夜连续两步是同一批人（占卜师选人 → 收信息）自动延续；`woken` 只在内存，重启后要重新唤醒。`broadcast()` 给每个连接算各自视图，内容没变不发（防止从推送次数推断夜里进度）。`gid` = 第几局（前端判断新发身份）。
- `backend/app.py`：FastAPI。`POST /api/rooms`（IP 限流）；`/api/r/{房间}/st/*` 说书人（x-token）；`/api/r/{房间}/join|lobby`；`/api/r/{房间}/p/{座位}?k=` 玩家视图、`/act`（target/ack/nominate/slayer/cancel/hand）、`/leave`；`/api/r/{房间}/ws?k=&seat=` 推送；`/api/health`。请求体统一经 `body()` 校验（非 JSON / 非对象 → 400）；`guard` 中间件限制请求体 64KB 并加安全响应头；`_HideTokens` 给 uvicorn 日志里的 `?k=` 打码；`SQLAlchemyError` → 503（先写库后改内存，所以内存状态没动）；recommend / evaluate 只在夜晚可用；`st/meta` 只接受 `{intent, seats}`（seats = 说书人选的人数，进房页 `lobby.max` 和 join 都按它限制座位，新开一局沿用）。夜晚 step 事件额外记录 role/seat 供“记录”显示（重放忽略）；时钟投票结算写 `{"t":"vote", ..., "clock": true}`。`batch` 事件 = 信息板批量预填，一次撤销。**没有本机免令牌入口**（反代/隧道下会泄露说书人权限）。
- `backend/data/` 下的 game*.jsonl / meta.json / secrets.json / recs.jsonl / rooms/ 是改用数据库之前的旧数据，已不再读取。
- `frontend/src/`：`main.jsx`（路由 `#/`、`#/r/房间`、`#/r/房间/st`、`#/r/房间/p/座位?k=`）、`api.js`（`/api/st/*` 自动改写到当前房间；令牌存 localStorage）、`live.js`（`useLive` WebSocket + 断线轮询兜底、服务器时钟偏差；`clockIndex`、`useTicker`）、`Home.jsx`、`Join.jsx`、`Storyteller.jsx`（总控、暗色 / 浅色切换（默认暗色，和首页一致；白天夜晚用背景光区分）、防偷看、复盘）、`Ring.jsx`（说书人圆盘：举手、在线、指针）、`Square.jsx`（玩家公开广场 + `Needle`）、`NightStep.jsx`（显示/预填玩家提交）、`DayPanel.jsx`（申请处理、时钟投票、手动计票）、`Recommend.jsx`、`Board.jsx`、`SeatSheet.jsx`、`Setup.jsx`（昵称跟随 lobby，说书人改过的不覆盖）、`Links.jsx`（邀请链接 + 二维码）、`Icon.jsx`（线条图标、Logo）、`Companion.jsx`（陪伴角色：22 个角色 + 说书人“钟楼看守”各有手绘原创 SVG 造型（`ART` 表：身形 / 发型 / 服装 / 道具，阵营色在主服装上）、道具动画、台词；**玩家的角色平时裹同一件斗篷（veiled，DOM 里不放角色信息，防偷看）**，只在按住身份卡、夜里轮到你、收到信息、结束时揭开；状态 sleep/awake/win/lose、ghost、hand；说书人圆盘座位里是角色肖像（静止，当前行动座位会动），夜晚 / 白天 / 开局面板有钟楼看守提示）、`ui.jsx`（Splash / Modal / CloseBtn / PhaseCurtain：昼夜过场并写 `<html data-phase>`，背景 `.sky` 层在 index.html，昼夜配色在 style.css 的“氛围”段）、`Player.jsx`（派发身份、夜晚唤醒、闭眼等待时轮播通用规则贴士 `NightLore`（所有人同一组，不随身份变化，防泄露）、信息卡、广场、举手、小镇记录、结束复盘）、`InfoInput.jsx`。
- 测试：`test_game.py` / `test_solver.py` / `test_recommend.py`（离线断言）；`test_online.py`（TestClient 端到端线上流程 + 信息隔离 + WebSocket + 唤醒内容 + 持久化/重启恢复/过期清理 + 各阶段乱发请求的模糊测试（不能 500、不能改坏对局），不用起服务；默认临时 SQLite，设 `DATABASE_URL` 跑 PostgreSQL）；`test_api.py [--model] [地址]`（需服务在跑，新建房间）；`fuzz_recommend.py`；`bench_solver.py`。

## 开发顺序
1. ✅ 数据驱动角色定义 + 事件日志与重放（无界面，断言测试整局）
2. ✅ 求解器接入事件日志与信息板，补全暗流涌动规则交互（传位、红唇女郎、多夜投毒、隐士/间谍登记），实测精确枚举的人数阈值
3. ✅ 说书人界面：开局 → 夜晚引导 → 白天 → 胜负，带撤销
4. ✅ 推荐面板：意图输入 → Mercury 生成 → 修复 → 卡片与实时编辑
5. ✅ 玩家页面 + 局域网连接
6. ✅ 夜间模式、防偷看等交互打磨

## 线上版（2026-11 定稿，✅ 已完成）
调研：clocktower.online / 集石魔典（townsquare 系）= 说书人全手动 + 外接语音（集石推荐腾讯会议）+ 公开广场 + 时钟指针投票；官方 botc.app 有内置语音和夜晚唤醒界面。都没有规则自动结算和信息推荐 → 我们的差异化。
- **语音外接**（腾讯会议 / KOOK / Discord），系统只管游戏；夜里信息用信息卡推送，不需要私聊语音。
- **夜晚：玩家在手机上选目标 → 说书人确认或修改 → 自动结算**。信息位仍走推荐面板，选定后推送信息卡到玩家手机。
- **不做应用内私聊**。
- **免登录**：房间号/链接 + 昵称 + 占座，令牌存浏览器，断线重连不丢座位。
- 线下模式保留（同一引擎，说书人代为输入）。
- 开发顺序：
  1. ✅ 多房间（每个房间独立的对局、密钥、数据目录 `data/rooms/<id>/`；建房接口；玩家进房占座；去掉本机免令牌入口——隧道/反代下它会把说书人权限给任何人）
  2. ✅ WebSocket 推送（替代 3 秒轮询，按身份过滤后广播）
  3. ✅ 夜晚玩家操作（唤醒界面、选目标、说书人确认、信息卡、首夜邪恶互认自动推送）
  4. ✅ 白天线上流程（提名申请 → 说书人确认 → 时钟指针投票、玩家举手；猎手玩家自己发动；公开广场）
  5. ✅ 派发身份、结束复盘时间线（含推荐记录）
  6. ✅ 上线：模型调用限额、限流、Caddy HTTPS、备份、健康检查、部署文档

## 运行
- 双击 / 运行 `start.bat`：首次自动构建前端，每次检查 Python 依赖，启动后端（0.0.0.0:8000）；打开 http://127.0.0.1:8000/ 建房。玩家连同一 Wi-Fi；Windows 防火墙需放行 python 的 8000 端口。
- Docker 局域网：`HOST_IP=<局域网IP> docker compose up -d --build`。公网：`DOMAIN=… PUBLIC_URL=https://… docker compose --profile https up -d --build`（Caddy 自动 HTTPS）。部署参数写根目录 `.env`（模板 `.env.example`；POSTGRES_PASSWORD 只在首次建库生效）。数据在 PostgreSQL 卷 `pgdata`（`docker compose down -v` 会删库）；备份 / 恢复用 `scripts/backup.sh`（KEEP=N 轮转）/ `scripts/restore.sh`（YES=1 免确认，恢复后自动重启后端）。`/api/health` 连带查库，库挂了 503。模型密钥读 `backend/.env`。后端必须单进程。`.gitattributes` 固定 .sh/Dockerfile 为 LF、.bat 为 CRLF。
- 停掉后台跑的 uvicorn 要**按端口杀进程**（`Get-NetTCPConnection -LocalPort 8000` → Stop-Process）：只停外层 shell 会留下旧代码的 python 继续占着 0.0.0.0:8000，请求会被它截走（Docker 只占 IPv6/代理），测试结果就不可信。
- 测试时浏览器多开玩家：一台设备可以占多个座位（`api.js` 按座位号分别存令牌，进房页不再自动跳回旧座位，而是给“回到 X 号”入口 + 照样能再占一个），12 个标签页各自进房、各自刷新都没问题；Windows bash 里 curl 发中文是 GBK，会被 400，用 Python 发。
- 改了后端要手动重启服务（uvicorn `--reload` 在 Windows 上和求解进程池一起会卡在 Reloading）。改了前端要 `npm run build`。
- Windows 上写文件注意：Python 文本模式会写成 CRLF，后续字符串替换会失配；脚本里用 `newline="
"`。

## 已知限制 / 以后可做
- 求解器不检查夜里死亡的可行性（士兵/僧侣/平安夜/镇长替死）；通配镇民可能是贞洁者时放行。
- 没有内置语音和应用内私聊（交给语音软件）；后端单进程、房间状态在内存，适合中小规模。
- 推荐卡片的“意图达成度”只给概率变化，不打分排序（模型顺序）。

## research/（旧的 AR vs dLLM 对比实验，保留不再扩展）
- 原 demo 代码：`engine.py`（规则层 + 求解器，第 2 步移植求解器时参考）、`experiment.py`、`games.py`、旧前端 `research/frontend`，运行说明见 `research/RUN.md`。7B 部署在 `gpu/`（venv 含绝对路径，未移动）。
- 结论：API 组 Mercury vs Qwen3.5-122B、7B 组 Dream vs Qwen2.5 均无显著 dLLM 优势；“生成 → 规则修复 → 求解器”的流水线把平衡分从 ~0.1 提到 ~0.6；best-of-N（N≥4）时所有模型 ≈ 随机合法基线。
- 主系统选择模型生成候选的理由：模型的价值在**理解无法写成数值目标的模糊意图**（配合坏人悍跳、跨夜误导线叙事连贯），而不是在数值平衡上打败搜索。
- 相关研究（面试可引用）：dLLM 在约束满足类任务强于 AR（MGDM 数独 100% vs 20.7%；Dream 7B 数独 81.0 vs Qwen2.5 7B 21.0）；dLLM 做 Agent 的短板是工具调用 JSON 不稳、多步反馈易重复（“The Bitter Lesson of dLLMs for Agentic Workflows”）；DLLM Agent（openPangu）延迟降约 30% 但工具失败率更高。

## 运行注意
- Windows 上系统 `python` 是 MSYS2，用 `backend/.venv/Scripts/python.exe` 或 `py -3.12`；设 `PYTHONIOENCODING=utf-8`。
