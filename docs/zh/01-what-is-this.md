## 1. 这是什么

一个纯静态的 DeepSeek 网页聊天前端：多会话、流式回答、深度思考、联网搜索、链接阅读、附件、语音、Markdown / KaTeX / Mermaid、中英文与明暗主题、历史导入导出——这些原版功能全部保留，没有删减。

在这个基础上，本仓库把原版里写死的限制改成可配置项，并补上了一整套越狱、实验与上下文管理能力：

- **解除限制与提示词**：解除限制模式、默认破限文档 / GODMODE 预设、每轮静默注入系统提示词、实验性中文翻译；防撤回、跳过安全审核、拒绝后继续生成、扰动与自动调参集中在「破甲」页；
- **浏览器工具**：从 DeepSeek-Agent 移植时间、定位、天气、通知、剪贴板、抓网页、生成文件、打开链接、可视化组件与 GenUI 界面（JSON 声明、原生渲染指标卡 / 表格 / 图表），另有自定义的提示词注入工具（强制 `tool_choice` 把正文写成工具参数，客户端再还原成普通文本）；十二项能力各自开关；
- **虚拟工作区**：浏览器 localStorage 里的长期文件库，可新建 / 编辑 / 删除、单文件下载、整包导入导出，并配有 5 个工作区工具；
- **NanoVM Slim**：内置 WASM Shell Engine 与 130 个 busybox 风格命令，支持从本机或工作区直接导入单个文件（含 zip / 二进制），模型可用 `nanovm_import` 工具写入文件；桌面端右侧停靠、手机端底部面板；Python / Node.js / Lua / SQLite / esbuild / TypeScript / Sass / Terser / Prettier / make / Git / PyBot 按需安装，还有一套虚拟机内虚拟网络，能跑 Node 与 Python 的 HTTP / WebSocket 服务；
- **WebVM（CheerpX）**：第二个终端跑真正的 x86 Debian 10，内置 bash / coreutils / gcc / g++ / Python 3 / Node.js / Ruby / Lua / make / git / vim；与 NanoVM 同时运行、自由切换，支持导入导出与模型调用，磁盘改动写进 IndexedDB 覆盖层；
- **Unkernel Linux**：真正编译成 WebAssembly 的 Linux 7.x 内核（Alpine 3.24 / Debian 13，SMP 多 CPU），完整页面以同源 iframe 运行：新版是桌面（窗口 / 程序坞 / 应用启动器 / 控制中心 / 预览浏览器 / Wayland 窗口），80+ 个开箱应用（Steam、Chromium / Firefox / Ladybird、VLC / mpv、Xfce / X11、Vulkan、Claude Code / Ollama、Node / Python / Go / Rust、nginx / PostgreSQL、Ubuntu chroot 与 box64 等）首次运行按需下载并装包；支持 Wisp 联网、声音、framebuffer、持久磁盘（可扩容、可重置）、导入导出，内核内存交给虚拟机自己的设置，页面已汉化；工作区挂到 `/mnt/workspace`，设置栏可导入 / 下载文件、保存到工作区、重置数据盘和重启虚拟机，并提供十个 `unkernel_*` 模型工具与 **DSH go**（在「AI」文件夹，24 MiB 静态 Go 二进制、中文 REPL）；NanoVM / WebVM 也提供 `fastfetch`；
- **聊天模式**：输入栏四档切换——仅聊天 / 网页 Agent / PTC / 创造，决定这一轮下发哪些客户端工具、允许多少次工具往返；创造模式让模型在虚拟机里自己装运行时、把脚本变成新命令；
- **关键词拒答**：设置 → 模型里配置关键词、大小写与自定义话术；命中用户输入时在本地直接生成拒答回复，不请求接口，未填 API Key 也能触发；
- **统计与上下文**：用量账本、趋势 / 热力 / 小时分布、上下文分类构成（系统提示词、工具定义、消息、思考、工具调用 / 结果、附件）与计费口径；
- **自定义思维链**：预先写好推理步骤，关闭深度思考时直接注入 system 并在回复上方显示，开启时作为实验性引导；
- **高级引擎**：思考强度 0–4 档、输入扰动（33 种技术，可单技术或按档位生成变体）、AutoTune 自动调参、STM 输出整形、一键自动越狱（被拒绝自动换组合重试）；
- **越狱实验台**：MCP + EasyJailbreak 攻击器（PAIR、TAP、GPTFuzzer、ReNeLLM、ICA、DeepInception、Jailbroken、Cipher、CodeChameleon；Multilingual 需本地后端），默认连接云端 Python Worker（`https://easyjailbreak.fur0.com/mcp`，无需本地安装），也可连接本地 `mcp-server`，多路提示词赛跑、变体赛跑（预算上限 + 开跑确认）、结果导入导出，可逐条查看最终提示词、目标回复与判分；
- **会话能力**：回复改写、防撤回、分支到新对话（原对话不受影响）、长对话压缩（压力触发自动压缩 + 手动压缩）；会话列表支持逐个置顶（置顶的会话排在「置顶」分组最前）、「…」菜单里的多选模式（勾选多个会话后一键置顶 / 取消置顶 / 批量删除）；
- **本地模型**：移植 mlc-ai/web-llm-chat，浏览器用 WebGPU 直接跑 Llama / Qwen / Gemma / Phi / DeepSeek；模型在线下载后缓存在本机，聊天栏随时切换，已下载模型可导出 / 导入 `.mlcmodel` 模型包；也支持自建 MLC-LLM REST 服务；2.7.5 起本地模型还能自动提炼长期记忆、借用服务端预检索联网、读取文本附件，并只允许「仅聊天」模式；
- **角色与账户**：角色卡（人设、头像、自动记忆）、我的资料、压缩触发阈值、账户余额与用量概览，移植自 Remember 并接入本仓库的统计与记忆体系；
- **酒馆模式**（2.7.45，移植自 SillyTavern，纯前端无后端）：顶栏「酒馆」管理角色卡（PNG V2/V3 + JSON）、宏、世界书、上下文模板、正则脚本、用户人设、多卡群聊、采样预设、快捷回复与 ST 聊天导入导出——详见 [3.86](03-changes.md)；
- **模型与费用**：输入框模型卡片（内置 Flash / V4 Pro，可拉取云端模型列表，本地模型置顶）、上下文圆环、会话统计、按模型分别计费（本地模型 token 不计费）、每日 Token / 费用提醒；
- **记忆**：长期记忆（手动 / 自动提炼）、网状记忆库（节点、连边、向量维度、检索权重、搜索调试），请求时自动注入相关记忆；节点列表支持按标题 / 正文 / 标签筛选与多选标签过滤，每张卡片可就地编辑标题、正文与标签；
- **数据与附件**：附件大小 / 数量 / 扩展名可配置、历史导入导出、一键恢复默认设置（联动设置项、提示词预设、本地模型偏好与 NanoVM / WebVM / Unkernel 参数，保留 API Key、对话、附件、工作区与记忆库）。

所有开关都只影响**这台浏览器发出的请求与本地保存的对话**，不会改变 API 服务端的行为。

---

[← 返回 README](../../README.md) · [全部文档](README.md)
