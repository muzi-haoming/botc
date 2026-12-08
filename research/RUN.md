# 运行说明：四个模型、两组对照

## 一、四个版本是什么，各自证明什么

| | AR（自回归） | dLLM（扩散） | 这组能回答的问题 |
|---|---|---|---|
| **API 组** | Qwen3.5-122B-A10B（阿里云国际站，开源 MoE：总 122B / 激活 10B） | Mercury 2.5（Inception） | 作为能直接买到的产品，dLLM 在速度和效果上有没有优势？ |
| **7B 对照组** | Qwen2.5-7B-Instruct | Dream-v0-Instruct-7B | 同底座、同规模下，“约束”和“双向”的差异是不是来自扩散范式？ |

两组的区别：

| | API 组 | 7B 对照组 |
|---|---|---|
| 参数规模 | Mercury 未公开；Qwen 总 122B、激活 10B，按“快速档”定位配对 | 都是 7B；Dream 由 Qwen2.5-7B 权重初始化 |
| 变量控制 | 弱：规模、数据、训练都不同 | 强：差异主要来自解码方式 |
| 部署 | 云端 API，填 key 即可 | 自己在 AutoDL 租 GPU 部署 |
| 推理框架 | 厂商自研（不可见） | 两者都用 HF transformers，同卡同框架 |
| 速度指标 | 墙钟延迟、tok/s | 墙钟延迟、tok/s、**纯 GPU 耗时、NFE（前向次数）** |
| 采样温度 | 1.0 | 0.7（Dream 官方推荐低温，两边统一） |
| 成本 | 400 次调用约几分钱到几毛钱 | 4090 一台约 1 小时（价格以 AutoDL 页面为准） |
| 面试话术 | “落地时选 dLLM 能换来多少速度” | “扩散范式本身带来了什么” |

四项优势在两组里怎么测（指标完全相同，前端用同一套卡片）：

| 优势 | 指标 | 预期（假设，待数据验证） |
|---|---|---|
| 有约束 | 全部合法率、单个信息位违规率、JSON 可解析率；两模型差异做双比例 z 检验 | dLLM 合法率更高 |
| 双向 | 同一场景信息位正序 vs 倒序输出，看合法率/平衡分的差 | AR 的顺序差更大 |
| 速度 | 延迟中位数、tok/s；7B 组额外看 NFE | Mercury 墙钟更快；Dream 的 NFE ≈ 输出长度一半，但 HF 实现没有 KV cache，墙钟未必更快 |
| 效果 | 平衡分、胜率落在 40–60% 的比例，对照随机合法基线和搜索上界 | 看数据 |

---

## 二、本地准备（只做一次）

```powershell
cd C:\Users\muzi_\Data\VSCodeData\botc\backend
copy .env.example .env          # 然后编辑 .env 填 key
cd ..\frontend
npm install
```

后端虚拟环境 `backend\.venv` 已经建好（Windows 官方 Python 3.12）。如果要重建：
`py -3.12 -m venv .venv; .venv\Scripts\python -m pip install -r requirements.txt`

---

## 三、跑 API 组（Mercury vs Qwen3.5-122B-A10B）

1. **拿 key**
   - Qwen：阿里云国际站 Model Studio（modelstudio.console.alibabacloud.com）→ 开通模型免费额度 → API Key，填到 `AR_API_KEY`（国内站则把 `AR_BASE_URL` 改成 https://dashscope.aliyuncs.com/compatible-mode/v1）
   - Mercury：platform.inceptionlabs.ai 注册 → API Keys，填到 `DLLM_API_KEY`（国内可能需要代理）
2. **跑实验**（10 场景 × 2 模型 × 正/倒序 × 10 次 = 400 次调用，几分钟）
   ```powershell
   cd backend
   .venv\Scripts\python experiment.py --n 10 --models ar dllm
   ```
   先小试一下：`--n 1 --scenarios s1`

---

## 四、跑 7B 对照组（Dream-7B vs Qwen2.5-7B，AutoDL）

### 4.1 租机器
- GPU：**RTX 4090 24GB** 一张（Dream 官方要求 ≥ 20GB）。24GB 一次只能放一个 7B 模型，下面按“先跑 Qwen，再换 Dream”的顺序来。想同时加载两个就租 48GB 的卡（如 L20），省去切换。
- 镜像：**PyTorch 2.5.1 / Python 3.12 / CUDA 12.4**（Dream 官方测试的版本是 torch 2.5.1 + transformers 4.46.2）
- 开机后在控制台复制 SSH 登录命令，形如 `ssh -p 12345 root@connect.xxx.seetacloud.com`，下面用 `<PORT>` 和 `<HOST>` 代替。

### 4.2 上传脚本、装环境、下模型（约 15–30 分钟，主要是下载 2×15GB）
本地 PowerShell：
```powershell
cd C:\Users\muzi_\Data\VSCodeData\botc
scp -P <PORT> gpu\server.py gpu\setup.sh root@<HOST>:/root/autodl-tmp/
```
AutoDL 终端：
```bash
cd /root/autodl-tmp && bash setup.sh
```

### 4.3 打通隧道（本地 PowerShell，保持窗口开着）
```powershell
ssh -CNg -L 6006:127.0.0.1:6006 -L 6007:127.0.0.1:6007 -p <PORT> root@<HOST>
```
之后本地 `127.0.0.1:6006` 就是 Qwen，`127.0.0.1:6007` 就是 Dream。

### 4.4 先跑 Qwen2.5-7B
AutoDL 终端：
```bash
cd /root/autodl-tmp && MODEL_KIND=qwen python server.py
```
看到 `Uvicorn running on http://0.0.0.0:6006` 后，本地：
```powershell
cd backend
.venv\Scripts\python experiment.py --n 10 --models qwen7b
```

### 4.5 再跑 Dream-7B
AutoDL 终端 Ctrl+C 停掉 Qwen，然后：
```bash
MODEL_KIND=dream python server.py
```
本地：
```powershell
.venv\Scripts\python experiment.py --n 10 --models dream7b
```

本地服务一次只处理一个请求，所以延迟里没有排队时间。两个模型各 200 次，总耗时大约一小时，以实测为准。跑完记得在 AutoDL 关机，避免继续计费。

### 4.6 Dream 可调参数（启动 server.py 前设置环境变量）
| 变量 | 默认 | 含义 |
|---|---|---|
| `MAX_NEW_TOKENS` | 384 | 生成长度上限。Dream 会一次性生成这么多位置，上下文上限是 2048；最长的 prompt 约 720 token，空间够 |
| `DREAM_STEPS` | 192 | 扩散步数，即 NFE。每步并行解出 `MAX_NEW_TOKENS / STEPS` 个 token。调小更快，但质量更粗 |
| `DREAM_ALG` | entropy | 每步按熵（置信度）决定先解哪些位置，体现“先定关键决策” |

想做“速度 vs 质量”的曲线，可以用 `DREAM_STEPS=96 / 192 / 384` 各跑一轮 `--n 5`。

### 4.7 不租机器：本地 8GB 显存跑 4-bit 版
两个模型都用 bitsandbytes NF4 量化加载，权重约 5GB。结果要标注“4-bit 条件下”：量化对扩散模型和 AR 模型的影响可能不同。NFE 不受量化影响。

```powershell
cd C:\Users\muzi_\Data\VSCodeData\botc\gpu
# 一次性：环境已建在 gpu\.venv（torch 2.5.1+cu124、transformers 4.46.2、bitsandbytes）
$env:PYTHONIOENCODING="utf-8"
.venv\Scripts\hf download Qwen/Qwen2.5-7B-Instruct --local-dir models\Qwen2.5-7B-Instruct
.venv\Scripts\hf download Dream-org/Dream-v0-Instruct-7B --local-dir models\Dream-v0-Instruct-7B

# 每次：显存只够放一个模型，先 Qwen 后 Dream
$env:MODEL_KIND="qwen"; $env:LOAD_4BIT="1"; .venv\Scripts\python server.py      # 端口 6006
# 另开终端：cd ..\backend; .venv\Scripts\python experiment.py --n 10 --models qwen7b
# Ctrl+C 停掉后：
$env:MODEL_KIND="dream"; $env:LOAD_4BIT="1"; .venv\Scripts\python server.py     # 端口 6007
# 另开终端：.venv\Scripts\python experiment.py --n 10 --models dream7b
```
本地不需要 SSH 隧道，后端默认就连 `127.0.0.1:6006` / `6007`。

---

## 五、打开前端看结果

两个终端：
```powershell
# 终端 1：后端
cd backend
.venv\Scripts\python -m uvicorn app:app --port 8000
# 终端 2：前端
cd frontend
npx vite
```
浏览器打开 http://localhost:5173

页面从上到下：
1. **四个模型总表**：四个模型并排对比；右上角 ● / ○ 表示该模型当前能否调用（key 已配置 / 隧道已通）
2. **组切换**：API 组 / 7B 对照组
3. **四项优势卡片**：当前组 AR vs dLLM 的约束、双向、速度、效果
4. **场景矩阵**：10 个场景逐个对比，带显著性；点击某一行进入该场景
5. **场景详情**：魔典座位图、信息位约束、每个信息位的违规率、发给模型的完整 prompt、“实时采样”按钮
6. **胜率分布**：每个点是一次生成，点开可以看生成的信息、违规原因、好人视角的恶魔后验

---

## 六、常见问题
- **想清空重跑**：删掉 `backend\data\trials.jsonl`。`baselines.json` 是随机基线和搜索上界，与模型无关，可以保留（首次生成约 4 分钟）。
- **某个模型全是“错误”**：在总表的“样本”一栏能看到错误数。最常见的原因是 key 没填，或者隧道断了；重新连上后再跑同一条命令即可，结果是追加写入的。
- **换模型**：改 `.env` 里的 `AR_MODEL` / `DLLM_MODEL`；7B 组的地址可以用 `QWEN7B_BASE_URL` / `DREAM7B_BASE_URL` 覆盖。
- **自检**：`.venv\Scripts\python test_engine.py` 校验 10 个场景的配置和求解器。
