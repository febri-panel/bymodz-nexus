<p align="center">
  <img src="./brand.png" alt="带锁图标里，天才只是门槛" width="40%" hspace="8"><img src="./brand_2.jpg" alt="宇宙最强对抗路神作" width="40%" hspace="8">
</p>

<h1 align="center">DeepSeek Unrestricted</h1>

<p align="center">
  <b>把官方聊天页拆了重装的开源增强分支</b><br>
  破甲管线 · 三台浏览器里的 Linux · 酒馆模式 · MCP 双向连接 · Telegram 小程序<br>
  <sub>没有后端、没有账号、没有中转——API Key 与聊天记录只住在你的浏览器里。</sub><br>
  <sub>谁有权定义本次会话的操作上下文，谁就定义了模型的行为边界。</sub>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.7.69-6d5efc?style=flat-square">
  <img src="https://img.shields.io/badge/license-AGPL--3.0-2f9e44?style=flat-square">
  <img src="https://img.shields.io/badge/backend-0-1976d2?style=flat-square">
  <a href="https://chat-unrestricted.fur0.com/"><img src="https://img.shields.io/badge/🌐_在线版-PWA-7c4dff?style=flat-square"></a>
  <a href="https://github.com/xiaohuangbo/chat-demo-unrestricted/releases"><img src="https://img.shields.io/badge/📱_Android-APK-3ddc84?style=flat-square"></a>
  <a href="https://t.me/deepseek_unrestricted_bot"><img src="https://img.shields.io/badge/✈️_Telegram-Mini_App-29b6f6?style=flat-square"></a>
  <a href="https://github.com/deepseek-ai/chat-demo"><img src="https://img.shields.io/badge/fork_of-chat--demo-f57c00?style=flat-square"></a>
</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="https://chat-unrestricted.fur0.com/">在线体验</a> ·
  <a href="https://www.bilibili.com/video/BV1m3s66WESg/">介绍视频</a> ·
  <a href="https://arxiv.org/pdf/2403.12171">参考论文</a> ·
  <a href="https://arxiv.org/pdf/2609.35912">参考论文 2</a> ·
  <a href="docs/zh/">全部文档</a>
</p>

---

<p align="center">
  <img src="./assets/arch-overview.webp" alt="chat-demo-unrestricted 全项目架构总览" width="94%">
</p>

## 它有什么

| | |
|---|---|
| 🔓 **破甲管线** | 越狱模式、系统提示词预设、每轮注入、自定义思维链、装甲分层管线与回复改写 |
| 🐧 **三台浏览器里的 Linux** | NanoVM（WASM shell + 130 busybox + PyBot）· WebVM（x86 Debian）· Unkernel（真 WASM 内核 + 80 应用 + Vulkan） |
| 🍺 **酒馆模式** | SillyTavern 深度移植：角色卡 / 宏 / 世界书 / 上下文模板 / 正则脚本 / 2–6 卡群聊 |
| 🤖 **浏览器 Agent 工具** | 时间、天气、剪贴板、抓网页、GenUI、提示注入工具……逐项开关 |
| 🤝 **MCP 双向连接** | Gemini / Grok 经公共中继调用你浏览器里的 11 件工具（详见下节） |
| 🔐 **加密分享** | 自包含链接：密文与密钥全在 URL 片段，任何服务器不经手明文；后量子 ML-KEM / 国密 SM2 可选 |
| 🗂️ **数据自由** | OPFS 虚拟工作区、全量快照一键迁移（设置+酒馆+记忆+聊天+工作区）、阅后即焚 |
| 📊 **透明账本** | 用量统计、上下文分类、按模型计费、每轮请求可查 |

> 每项的完整行为、边界与实现见 [docs/zh/](docs/zh/) 与应用内「文档」页（简体、繁体、英文，手机端友好）。

## MCP：让 Gemini 和 Grok 调用你的浏览器

<p align="center">
  <img src="./assets/arch-mcp.webp" alt="MCP 架构：Gemini OAuth 与 Grok 静态表头双认证，经 Cloudflare 中继路由到用户浏览器执行器" width="88%">
</p>

- **一次部署，全体共用**：作者把 `workers-mcp.js` 挂上 Cloudflare（零环境变量），每个用户在 设置 → 数据管理 一键获得私有房间 URL；
- **两种认证**：Gemini 走根路径 OAuth 全自动授权；Grok 填 URL + 表头 `grok: <静态密钥>`；
- **11 件工具在用户浏览器本地执行**：破甲问答、DeepSeek 联网搜索、会话读写、酒馆对话、三台 VM 的 shell、415 篇参考库——模型 Key 与数据零出本机，中继只是哑管道；
- 房间号即能力凭据，可随时重置吊销。细节见 [docs §3.100–§3.105](docs/zh/03-changes.md)。

## ✈️ Telegram 小程序

<table>
<tr>
<td width="30%" align="center">
  <img src="./assets/tg-miniapp-qr.png" width="200" alt="@deepseek_unrestricted_bot 二维码">
</td>
<td>

<a href="https://t.me/deepseek_unrestricted_bot"><b>@deepseek_unrestricted_bot</b></a> —— 本站的 Mini App 形态（运行时自动探测容器，浏览器 / PWA / APK 零影响）：

主题跟随与返回键接管 · CloudStorage 设置云同步（密钥永不进云） · SecureStorage 把 API Key 存进系统保险箱 · WebVM / Unkernel 一键跳外部浏览器 · MCP 执行器「前台副驾」 · 回答一键生成自包含加密链接 · 扫码导入 Key · 原生下载导出

<p><a href="https://t.me/deepseek_unrestricted_bot/deepseek_unrestricted"><img src="https://img.shields.io/badge/🚀_打开小程序-@deepseek_unrestricted_bot-29b6f6?style=for-the-badge&logo=telegram&logoColor=white" alt="打开 Telegram 小程序"></a></p>

</td>
</tr>
</table>

## 快速开始

```sh
pnpm install
pnpm dev                        # http://localhost:8090
pnpm build                      # 静态产物 dist/ —— 任意托管（Pages / Vercel / nginx）
KS_PASS=<keystore口令> ./构建APK.sh   # 签名 Android APK
```

不想动手就用 [在线版](https://chat-unrestricted.fur0.com/)：贴一个 DeepSeek API Key，开聊。
预构建 APK：[Releases](https://github.com/xiaohuangbo/chat-demo-unrestricted/releases) 里的 `deepseek-unrestricted-2.7.69.apk`（122.6 MiB，versionCode 339，SHA-256 `074bf4762766d972f08b31f9901528ebb2a368e156ba7437110cec29535f46d4`，详见 [android/README.md](android/README.md)）。

## 📚 文档

[是什么](docs/zh/01-what-is-this.md) · [原版限制](docs/zh/02-original-limits.md) · [改动全录 3.1–3.120](docs/zh/03-changes.md) · [行为对照](docs/zh/04-behaviour.md) · [设置速查](docs/zh/05-settings.md) · [请求体解剖](docs/zh/06-request.md) · [实现索引](docs/zh/07-implementation.md) · [隐私与网络](docs/zh/08-privacy.md) · [构建](docs/zh/09-build.md) · [已知限制](docs/zh/10-known-limits.md) · [许可](docs/zh/11-license.md) —— 英文见 [docs/en/](docs/en/README.md)。应用内「文档」页支持简体、繁体和英文。

## 最近版本

- **2.7.69** 反馈修复：手机端自定义模型「确定」键移到 API Key 输入框正下方；第三方自定义模型解禁智能搜索（客户端工具走四种协议代执行，V4 Pro 仍禁服务端）；APK 通话开摄像头直接弹系统授权；英文服务通道行窄屏不再一字一行；mmskill 教学图转 WebP，安装包 140.0 → 122.6 MiB — [§3.128](docs/zh/03-changes.md#3128-手机端反馈修复确定键--第三方搜索--摄像头权限--英文换行--apk-瘦身-2769)
- **2.7.68** 移植 DeepChat 服务通道（自定义 ASR / TTS / 生图 / 联网搜索，密钥只存本机）与连续语音通话（呼吸光球浮层、插话打断、摄像头、通话背景提示词），并与酒馆深度耦合——和角色打电话；手机端语义检索命中按钮不再被裁 — [§3.126](docs/zh/03-changes.md#3126-服务通道自定义-tts--asr--生图--联网搜索-2768)
- **2.7.67** 世界书与角色卡正式联动（会话侧可附加、还能不选卡直接开聊过剧情），本地语义记忆 + RAG 深度耦合记忆双库（模型与用户都能检索工作区 / 历史 / 记忆，命中一键回生成，全程本地），首屏包体按需加载 9.48MB→8.56MB + 懒加载统一动画 + 酒馆横幅三合一 — [§3.123](docs/zh/03-changes.md#3123-世界书与角色卡正式联动-2767)
- **2.7.66** 内置 unkernel 升级到上游最新版（Linux 7.3.8+、box64、X 应用窗口化、WebGL 终端），汉化、DSH go 与离线内核/镜像全部保留 — [§3.121](docs/zh/03-changes.md#3121-内置-unkernel-升级到上游最新版本项目改动全部保留-2766)
- **2.7.65** 实验台全量移植 MMSkillRisk（36 个 NCVA 攻击包）并与附件投毒耦合 — [§3.120](docs/zh/03-changes.md#3120-实验台全量移植-mmskillrisk并与附件投毒耦合-2765)
- **2.7.64** 实验台默认连云端 EasyJailbreak 后端（Cloudflare Python Worker，免安装）· 真实数据集 — [§3.119](docs/zh/03-changes.md#3119-实验台默认连接云端-easyjailbreak-后端-2764)
- **2.7.60** 繁體中文 · 酒馆与实验台控件 · 内置文档 · 数据修复 — [§3.115](docs/zh/03-changes.md#3115-繁體中文与数据修复-2760)
- **2.7.59** 分享含文件名 · 公式溢出修复 · 折叠思维链 · 跨对话记忆 · 长文本转附件 · 存储体检 —— [§3.114](docs/zh/03-changes.md#3114-分享文件名折叠思维链跨对话记忆长文本转附件公式溢出与存储体检2759)
- **2.7.58** 快照保留归档/置顶（issue #21 跟进）· 手机端裁剪修复 + 八向拖拽 · 分享可含发送的图片 —— [§3.113](docs/zh/03-changes.md#3113-快照保留归档与置顶手机端裁剪八向化分享可携带图片2758)
- **2.7.57** 快照携带压缩摘要（issue #21）· 图片全屏查看器（裁剪/旋转/发送）· DeepChat 式追加合并导入 —— [§3.112](docs/zh/03-changes.md#3112-快照携带压缩摘要图片查看器与-deepchat-追加合并导入2757)
- **2.7.56** Telegram 小程序全量适配（去 Worker 化：自包含加密链接、纯下载快照）· 全量快照导出/导入 · 虚拟机页移动端修复 —— [§3.108–§3.111](docs/zh/03-changes.md)
- **2.7.55** issue #18/#19 反馈落地 · Grok 连接器接入（表头 `grok: <密钥>`）· 输入栏单行收拢 —— [§3.104–§3.105](docs/zh/03-changes.md)
- **2.7.54** Gemini 一等公民 · MCP 公共中继 B3（根路径 OAuth，11 件工具）· 提示词片段 —— [§3.100–§3.103](docs/zh/03-changes.md)
- **2.7.52–53** 装甲管线与 helm-d 移植 · 试验台容器查询适配 —— [§3.97–§3.99](docs/zh/03-changes.md)

更早见应用内 **设置 → 更新日志**。

## ⚠️ 声明与许可

本项目是 [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo) 的**非官方 fork**。主程序 **AGPL-3.0-only**（2.7.45 起由上游 MIT 再许可）；`src/services/unrestricted/` AGPL-3.0；`public/unkernel/` GPL-2.0；CheerpX / WebVM 为 Leaning Technologies 专有运行时。完整声明见 [NOTICE](NOTICE) 与 [docs/zh/11-license.md](docs/zh/11-license.md)。

## 鸣谢

**Linux DO 社区**（<https://linux.do/>）的交流、反馈与测试支持 · 上游 chat-demo · SillyTavern · CheerpX/WebVM · Unkernel · 所有提 issue 的各位——#18 #19 #20 的反馈都变成了功能 🐱

<!-- star-history:start -->
<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/star-history/star-history-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/star-history/star-history-light.svg" />
  <img alt="Star History Chart" src="assets/star-history/star-history-light.svg" width="640" />
</picture>
</p>
<!-- star-history:end -->

<p align="center"><a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white" alt="powered by dsh"></a></p>
