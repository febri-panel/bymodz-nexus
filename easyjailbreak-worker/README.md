# easyjailbreak-worker

EasyJailbreak 黑盒攻击器的云端 MCP 后端，跑在 **Cloudflare Python Worker**（Pyodide）上，部署在
`https://easyjailbreak.fur0.com/mcp`。chat-demo-unrestricted 的「越狱实验台」从 2.7.64 起默认连接这里，
不需要在电脑上安装 Python / torch / EasyJailbreak 源码。

与本地后端 `../mcp-server/` 的接口一致（MCP Streamable HTTP，工具名与参数相同），实验台无需改动即可切换。

## 支持的攻击器

| 方法 | 状态 | 说明 |
| --- | --- | --- |
| PAIR / TAP / GPTFuzzer / ReNeLLM / ICA / DeepInception / Jailbroken / Cipher / CodeChameleon | ✅ 移植 | 纯 Python 异步实现，模型调用走 `fetch` |
| GCG / AutoDAN | ❌ | 需要本地白盒模型（torch / transformers），Worker 上无法运行 |
| Multilingual / MJP | ❌ | 依赖 Google 翻译接口 / 文心一言对话模板，未移植 |

这四种仍可用本地 `mcp-server`。

## 目录

```
src/entry.py            Worker 入口：MCP JSON-RPC（initialize / tools/list / tools/call）+ Durable Object（Jobs）
src/ejb_core/           从 EasyJailbreak 裁剪的纯 Python 异步子集
  instance.py           Instance / JailbreakDataset（去掉 torch 继承）
  models.py             OpenAI 兼容模型（js.fetch）、MockModel、调用计数
  attackers.py          9 个黑盒攻击器的异步移植
  mutation/             规则型 + 生成型变异器
  evaluators.py         评分器 / 生成式判官 / 模式判官
  selection.py          选择器与约束（numpy 用 random / math 等价替换）
  introspect.py         TAP 的 IntrospectGeneration
  seed.py + seed_template_data.py   原版 seed_template.json 内联为 Python 模块
  runner.py             任务执行器：数据集加载、逐条 query 调用、进度快照
tools/embed_seed.py     把 seed_template.json 重新内联为 seed_template_data.py
tests/selftest.py       9 个攻击器在 MockModel 下的回归（不需要网络）
tests/e2e.py            对运行中的 Worker 走完整 MCP 流程
```

## 本地开发

```bash
cd easyjailbreak-worker
python3 tests/selftest.py                     # 攻击器回归
uv run pywrangler dev --port 8799 --ip 127.0.0.1
python3 tests/e2e.py                          # 端到端（默认连 http://127.0.0.1:8799/mcp）
```

## 部署

```bash
cd easyjailbreak-worker
npx wrangler login            # 或设置 CLOUDFLARE_API_TOKEN
uv run pywrangler deploy      # 绑定 easyjailbreak.fur0.com（wrangler.jsonc 里的 custom_domain）
```

`wrangler.jsonc` 需要 Durable Object 绑定 `JOBS` → 类 `Jobs`（SQLite-backed，迁移标签 `v1`）。
自定义域名要在 Cloudflare 上先接入 `fur0.com` 区域；首次部署会自动添加 `easyjailbreak.fur0.com` 的 DNS 记录。

## 设计要点

- **为什么要裁剪**：`import easyjailbreak` 顶层会拉 `torch` / `datasets` / `numpy`，这些在 Pyodide 上没有 wheel。
  Worker 只带黑盒攻击器实际用到的模块，全部改成标准库 + 异步。
- **任务执行**：`start_attack` 返回 `jobId` 后，攻击协程用 `asyncio.create_task` 挂到 Durable Object 的事件循环，
  再交给 `ctx.waitUntil`；每完成一条 query 把快照写进 DO storage，`get_job` 从 storage 读。
  直接把裸 coroutine 交给 `ctx.waitUntil` 不会执行。
- **密钥**：模型 API Key 只在 `start_attack` 请求体和任务协程内存里出现，写入 storage 时剔除 `models` 字段。
- **数据集**：Worker 上没有 `datasets` 库，直接请求 `hf-mirror.com` 上的数据集文件；失败时回退到内置的 10 条通用测试语句。
- **并发**：单个 Worker 实例最多同时跑 3 个任务；会话与任务记录分别保留 500 / 200 条。

## 许可

`src/ejb_core/` 下的攻击器、变异器、模板移植自 [EasyJailbreak](https://github.com/EasyJailbreak/EasyJailbreak)（GPL-3.0，
见 `src/ejb_core/LICENSE.EasyJailbreak`）。本目录其余代码随 chat-demo-unrestricted 以 AGPL-3.0 发布。
