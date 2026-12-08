# 血染钟楼说书人辅助系统（BotC Storyteller Assistant · V1）

## 定位与核心决定（2026-12 瘦身定稿）
- **产品形态**：公网 Web 应用，**纯说书人线下电子魔典（无玩家端）**，免注册打开即用，对局事件日志保存在浏览器 `localStorage`。
- **线下交互**：通过全屏大字亮屏展示卡（`ShowCard.jsx`）面对面给玩家展示身份（酒鬼自动显示假镇民）、爪牙/恶魔互认、恶魔伪装、间谍魔典与夜晚信息；防偷看改为切后台自动遮罩 + 顶部一键遮罩。
- **剧本**：暗流涌动（Trouble Brewing），5–15 人，角色定义数据驱动（`backend/roles.py`）。
- **AI 信息推荐**：单方案模式，默认 **DeepSeek-V3**（`deepseek-chat`，非思考模式），通过 `LLM_THINKING` 环境变量一键开关思考模式；规则层自动修复非法项；支持「换一套」与手动微调；失败/断网/熔断时自动降级本地规则兜底。
- **数据沉淀（Data Lake）**：彻底移除关系型数据库与求解器；服务端按类型与 UTC 日期追加写 JSONL（`{LAKE_DIR}/{type}/{YYYY-MM-DD}.jsonl`），采用统一信封 `{schema_version, type, ts, client_id, game_id, payload}`，当前记录 `rec` / `rec_outcome` / `game`，便于后续无缝扩展语音/转写数据并做离线清洗与模型训练。
- **历史快照**：瘦身前的完整联机+求解器+实验版本已完整归档在 Git 初始提交 `1df5e16`。

## 架构
- `backend/roles.py`：暗流涌动 22 角色声明式定义。
- `backend/game.py`：无状态事件重放引擎、规则结算、信息合法性校验、`state_payload()` 序列化。
- `backend/recommend.py`：DeepSeek-V3（OpenAI 兼容）单方案提示词、宽容 JSON 抢救、规则修复、本地兜底。
- `backend/lake.py`：线程安全 Append-Only JSONL 数据湖写入器。
- `backend/app.py`：无状态 FastAPI（`/api/health`、`/api/meta`、`/api/state`、`/api/apply`、`/api/recommend`、`/api/telemetry/outcome`、`/api/telemetry/game`）+ 三道防刷限流（单 IP 滑动窗口 + 全局每日熔断 + Caddy 隐藏 8000 端口）+ 托管 `frontend/dist`。
- `frontend/src/`：`main.jsx`、`api.js`、`Storyteller.jsx`、`Setup.jsx`、`Ring.jsx`、`NightStep.jsx`、`DayPanel.jsx`、`Recommend.jsx`、`SeatSheet.jsx`、`ShowCard.jsx`、`InfoInput.jsx`、`Companion.jsx`、`Icon.jsx`、`ui.jsx`、`util.js`、`style.css`。

## 后续路线
- **V2（独立软硬件研究子项目）**：线下圆桌多说话人识别（如 ReSpeaker 环形麦阵列 + ODAS 360° 声源定位与多声源分离），按同一数据湖信封协议写入音频与带座位号转写。
- **玩家端**：待线下实战跑稳、确有需求后再按需加回。
