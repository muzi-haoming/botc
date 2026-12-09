# 钟楼魔典 · 血染钟楼线下说书人辅助系统

面向**线下《血染钟楼·暗流涌动》（Trouble Brewing，5–15 人）**的电子魔典与 AI 说书人助手。免注册打开即用，说书人手持一台平板或手机即可主持整局，面对面用**全屏亮屏展示卡**向玩家发放身份、展示夜晚信息和恶魔伪装。

> 非官方粉丝工具，《血染钟楼》版权归 The Pandemonium Institute 所有。

---

## 核心功能

- **纯说书人单机魔典（无玩家端门槛）**：打开网页直接发牌开局，对局状态实时保存在浏览器本地（刷新、锁屏不丢），无需玩家扫码或建房。
- **全屏大字亮屏展示卡**：
  - 支持「逐个发身份」（1→N 号顺序全屏展示，酒鬼自动显示假镇民，绝不暴露真相）；
  - 首夜爪牙/恶魔互认、恶魔伪装、间谍看魔典、夜晚信息位均支持一键全屏大字亮给玩家看，纯黑背景彻底遮住背后魔典。
- **完整规则自动结算 + 单步撤销**：
  - 自动处理投毒、僧侣保护、士兵免疫、恶魔刀人/自刀传位、红唇女郎接任、守鸦人、贞洁者、猎手、圣徒、镇长替死/胜利、管家投票限制与死者票；
  - 规则写明“由说书人决定”的节点弹出选择；每一步均支持单步撤销。
- **AI 单方案信息推荐（默认 DeepSeek-V3）**：
  - 快捷意图（平衡 / 诬陷 / 保护恶魔 / 给好人甜头）+ 自由文本场上局势备注（跨夜沿用）；
  - 模型直接生成 1 套最佳整晚信息方案 + 一句话理由，经规则层自动修复非法项；支持「换一套」与任意信息位微调；
  - 支持通过 `.env` 一键切换思考模式（`LLM_THINKING=true/false`）；未配密钥、断网或触达每日熔断上限时自动切换为本地规则兜底，绝不卡局。
- **防偷看保护**：切出页面自动遮罩 + 顶部一键「遮住魔典」。
- **JSONL 数据湖沉淀**：对局结束/重开与推荐采纳结果异步匿名追加写入按天分区的 JSONL 文件（`data/lake/`），零数据库运维，便于未来做模型训练与数据清洗。

---

## 快速开始

### 方式一：本地一键启动（Windows）

需要 Python 3.12（带 `py` 启动器）和 Node.js 18+：

```bat
copy backend\.env.example backend\.env   # 填入你的 DeepSeek API Key（不填也能用本地兜底）
start.bat
```

启动后打开 `http://127.0.0.1:8000/` 即可使用。

### 方式二：公网 Docker + Nginx 部署（全容器化 HTTPS）

一台公网服务器（宿主机只需安装 Docker），开放 80 / 443 端口：

```bash
git clone https://github.com/muzi-haoming/botc.git /opt/botc
cd /opt/botc
cp backend/.env.example backend/.env   # 填写 LLM_API_KEY
# 将域名 SSL 证书 tatabotc.site_bundle.crt 与 tatabotc.site.key 放入 /opt/botc/nginx/ssl/
docker compose up -d --build
```

- 后端 `botc` 容器仅在 Docker 内网暴露 8000 端口，所有公网流量强制经由 `nginx:1.27-alpine` 容器 80→443 HTTPS 转发，防止伪造 IP 绕过限流。
- 原始数据湖持久化在 Docker 卷 `lake_data`（`/app/backend/data/lake`），无需数据库。
- 健康检查：`GET /api/health`。

### 方式三：开发模式

```bash
# 后端
cd backend
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app:app --host 0.0.0.0 --port 8000 --reload

# 前端（另开终端，热更新）
cd frontend
npm install
npm run dev
```

---

## 配置说明（`backend/.env`）

| 变量 | 说明 | 默认值 |
|---|---|---|
| `LLM_BASE_URL` | OpenAI 兼容接口地址 | `https://api.deepseek.com` |
| `LLM_API_KEY` | 模型 API Key（不填则自动使用本地规则兜底） | — |
| `LLM_MODEL` | 默认非思考模型 | `deepseek-chat` |
| `LLM_THINKING` | 思考模式开关（`true` / `false`） | `false` |
| `LLM_THINKING_MODEL` | 开启思考模式时使用的模型（留空时 `deepseek-chat` 自动切 `deepseek-reasoner`） | — |
| `REC_RATE_PER_IP` | 单 IP 每小时推荐次数上限 | `40` |
| `DAILY_LLM_LIMIT` | 全局每日外部 LLM 调用熔断上限（超限自动降级本地兜底） | `1000` |
| `TELEMETRY_RATE_PER_IP` | 单 IP 每小时遥测写入上限 | `120` |
| `LAKE_DIR` | JSONL 数据湖落盘目录 | `backend/data/lake` |

---

## 测试

```bash
cd backend
python test_game.py       # 规则引擎整局流程 + 死亡能力边界回归
python test_recommend.py  # 单方案解析、思考开关配置、规则修复与兜底
python test_v1.py         # 无状态 API 端到端、参数校验、限流与 JSONL 数据湖验证
```
