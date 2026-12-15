# 血染钟楼说书人辅助系统（BotC Storyteller Assistant · V1）

## 定位与现状（2026-12 已上线 `https://tatabotc.site`）
- **产品形态**：公网免注册 Web 应用，**纯说书人线下电子魔典（无玩家端）**；本地 `localStorage` 支持多房间管理（`#/room/<6位ID>`），随时新建房间不覆盖旧局。
- **视觉风格**：风格 A 维多利亚哥特古籍——高精美术贴图（夜晚雕花新月钟盘 `dial.jpg` ↔ 白天雕花太阳钟盘 `dial_day.jpg` 丝滑过渡、蓝/红做旧黄铜开片釉面令牌、真透明 PNG 四角鎏金卷草）+ 双动态旋转指针（鎏金主针指行动者、绯红副针指目标）+ 22 角色鎏金浮雕纹章。
- **线下交互**：全屏大字亮屏展示卡（`ShowCard.jsx`）支持逐个发身份（酒鬼自动显示假镇民）、互认/伪装、间谍转盘魔典与夜晚信息；切后台自动遮罩 + 顶部一键遮罩；操作记录标注投票人与`（死者票）`；结束复盘显示原始身份与变身记录；开局支持官方剧本卡片选择（暗流涌动已开放，黯月初升/梦殒春宵敬请期待）。
- **AI 信息推荐**：单方案模式，默认 **DeepSeek-V3**（`deepseek-chat` 非思考模式），通过 `LLM_THINKING` 环境变量开关思考模式；规则层自动修复非法项；支持「换一套」与手动微调；失败/断网/熔断降级本地规则兜底。
- **数据沉淀（JSONL 数据湖）**：无关系型数据库，服务端按类型与 UTC 日期追加写 `{LAKE_DIR}/{type}/{YYYY-MM-DD}.jsonl`（统一信封 `{schema_version, type, ts, client_id, game_id, payload}`），记录 `rec` / `rec_outcome` / `game`。
- **线上部署**：阿里云 ECS（`8.137.20.219`，`/opt/botc`），全容器化 `botc`（仅内网 8000）+ `nginx:1.27-alpine`（80→443 HTTPS，腾讯云 SSL 证书）。
- **历史归档**：瘦身前的完整联机+求解器+实验版本完整保留在 Git 初始提交 `1df5e16`。完整交接文档见 `Workspace/handoff_context.md`，部署文档见 `Workspace/deploy_guide.md`。

## 架构
- `backend/`：`roles.py`、`game.py`、`recommend.py`、`lake.py`、`app.py`（4 个锁定依赖：`fastapi==0.143.2`, `uvicorn==0.54.0`, `openai==3.31.0`, `python-dotenv==1.2.4`）。
- `frontend/src/`：`main.jsx`、`api.js`、`Home.jsx`、`Storyteller.jsx`、`Setup.jsx`、`Ring.jsx`、`Astrolabe.jsx`、`Filigree.jsx`、`Companion.jsx`、`NightStep.jsx`、`DayPanel.jsx`、`Recommend.jsx`、`SeatSheet.jsx`、`ShowCard.jsx`、`InfoInput.jsx`、`Icon.jsx`、`ui.jsx`、`util.js`、`style.css` + `assets/art/`。
- `nginx/tatabotc.conf`、`docker-compose.yml`、`Dockerfile`、`start.bat`。

## 后续路线
- **独立软硬件子项目**：环形麦阵列（ReSpeaker）+ ODAS 360° 声源定位与多声源分离，按统一数据湖协议沉淀发言语料。
- **新剧本与玩家端**：待暗流涌动线下实战稳定后按需扩展。
