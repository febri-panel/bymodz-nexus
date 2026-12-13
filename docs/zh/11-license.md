## 11. 许可与致谢

- 本项目是 [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo) 的非官方修改版（fork）。上游核心原为 MIT 许可，Copyright (c) deepseek-ai；原 MIT 文本的义务通过保留上游版权声明满足，见 [NOTICE](../../NOTICE)。
- 自 **2.7.45** 起整体作品遵循 [GNU AGPL-3.0-only](../../LICENSE) 许可，由本 fork 维护者 xiaohuangbo 决定。Copyright (c) 2026 xiaohuangbo 与 DeepSeek。构建会把 `LICENSE` 与 `NOTICE` 复制到 `dist/`，分发时请一并保留。组合作品还包含 [NOTICE](../../NOTICE) 列出的其它 AGPL-3.0 / GPL-2.0 与专有组件。
- 头图 `brand.png` 与 `brand_2.jpg` 为仓库作者提供的素材，版权归其作者；项目与 DeepSeek 官方无关联。
- 本仓库是个人修改版，不是 DeepSeek 官方项目；使用前请自行确认所用 API 服务的规则与费用。
- 感谢 [Linux DO 社区](https://linux.do/)：为本项目提供交流、反馈与测试支持。
- 感谢 [EasyJailbreak 项目](https://github.com/EasyJailbreak/EasyJailbreak) 的理论支持。自 2.7.24 起 Android APK 不再内嵌该源码树；可选的 MCP 实验台仍通过 `EASYJAILBREAK_PATH` 使用本机检出。
- 感谢 [DeepSeek-Agent](https://github.com/Aoan2011/DeepSeek-Agent)：思考强度轨道、上下文占用圆环与会话统计的参考实现。
- 感谢 [dsh-unrestricted](https://github.com/yexi-by/dsh-unrestricted)：越狱提示词与实验设置的参考。
- 感谢 [L1B3RT4S](https://github.com/elder-plinius/L1B3RT4S)：GODMODE、Hall of Fame 组合与越狱提示词的上游来源。
- 感谢 [Operit](https://github.com/AAswordman/Operit)：网状记忆库、向量维度、检索权重与搜索调试的参考实现。
- 感谢 [DeepChat](https://github.com/YanJiuWeiYuanHui/DeepChat)：长期记忆与每日 Token / 费用提醒的参考实现。
- 感谢 [Remember（记得）](https://github.com/luomiluomi/Remember)：角色卡、我的资料、压缩触发阈值与账户用量概览的参考实现，遵循 MIT 许可；本仓库按其交互重写，未复制其美术资源与应用图标。
- 感谢 [mlc-ai/web-llm-chat](https://github.com/mlc-ai/web-llm-chat)：浏览器本地模型的目录、WebLLM 推理与 MLC-LLM API 客户端，Apache-2.0 许可。
- 感谢 [huggingface/pybot](https://github.com/huggingface/pybot)：PyBot 规则聊天机器人源码，Apache-2.0 许可；`public/pybot.zip` 为其提交 `24cbc04` 的离线快照，未修改源码。
- 附件超限图片缩放逻辑合并自上游 [deepseek-ai/chat-demo v0.1.3](https://github.com/deepseek-ai/chat-demo)（MIT）。
- **WebVM / CheerpX**：x86 虚拟化运行时与默认 Debian 镜像来自 [Leaning Technologies](https://cheerpx.io)，是专有软件，个人与开源项目可免费使用，商业使用需要商业许可；本仓库只调用其 CDN 上的公开运行时，不重新分发引擎文件。
- **xterm.js**：终端组件，MIT 许可，见 [@xterm/xterm](https://github.com/xtermjs/xterm.js)。
- **unkernel**：把真正的 Linux 编译成 WebAssembly，作者 Pooya Parsa 与贡献者，MIT / GPL-2.0-only；完整上游页面、内核与 Alpine / Debian 镜像打包在 `public/unkernel/`，页面代码为 MIT、内核与 guest 为 GPL-2.0，上游及其依赖（含页面带的 80+ 应用）的完整许可文本见 `public/unkernel/licenses.md`。
- **go-deepseek / DSH go**：纯 Go 嵌入 DeepSeek Harness 的 SDK 与终端客户端，Copyright (c) 2026 Robomotion，MIT；24 MiB 的 aarch64 二进制在 `public/unkernel/demos/dsh-go/`，随附 `LICENSE` 与 `NOTICE`（内嵌的 DeepSeek Harness 也是 MIT）。
- **dsh-ai-voice**：以 AI 口吻预设下一轮助手回复，MIT 许可；本作的「预设回答」按同一思路在本地写入普通 assistant 消息，不调用提供商。[仓库](https://github.com/xcm1145/dsh-ai-voice)。
- 感谢 [enclosed](https://github.com/CorentinTh/enclosed)：加密分享与阅后即焚的参考实现，MIT 许可；本仓库借鉴其「密文留在服务端、密钥只放在链接片段、读取后销毁」的思路，改用第三方粘贴服务与纯 JS 后量子实现。
- 感谢 [hmjz100/deepseek-chat-demo](https://github.com/hmjz100/deepseek-chat-demo)：会话搜索（本地全文检索 + 命中片段）与侧栏响应式断点的参考实现。
- **dsh-genui**：DeepSeek Harness 的内联生成式界面组件语法与项目图标，MIT 许可；本作的「生成 GenUI 界面」工具按其声明式组件树重新实现白名单子集，未复制其运行时。
- `src/services/unrestricted/` 下的引擎代码（输入扰动、AutoTune、STM、赛跑打分、GODMODE 提示词）移植自 [G0DM0D3](https://github.com/elder-plinius/G0DM0D3)，遵循 [AGPL-3.0](../../src/services/unrestricted/COPYING-AGPL-3.0)；该目录保留原始许可证，与仓库其余 AGPL-3.0-only 代码分别适用。
- 感谢 [MMSkillRisk](https://github.com/kaill-jlq/MMSkillRisk)（Lingqi Jiang 等，*MMSkillRisk: Can Agents Stay Safe When Multimodal Skills Become Traps?*，[arXiv:2609.35912](https://arxiv.org/abs/2609.35912)）：实验台「MMSkill」页的 36 个 NCVA 攻击包目录、判分协议（attack-behavior-llm-v3）与技能文档引导语来自该基准的公开数据；本仓库按其判据在浏览器里重新渲染教学图，不复制其图片字节。其数据集中源自 MMSkills 的部分为 Apache-2.0，其余为该基准作者发布，使用时请同时遵守其 NOTICE.md。
- **SillyTavern（酒馆）**：`src/services/tavern/` 与 `src/components/tavern/` 下的酒馆模式（角色卡、世界书、聊天格式）移植/参考自 [SillyTavern](https://github.com/SillyTavern/SillyTavern)，Copyright (c) SillyTavern contributors，AGPL-3.0；其数据格式对齐 Character Card Spec V2 / V3 与 SillyTavern 的 chat JSONL 格式。

---

[← 返回 README](../../README.md) · [全部文档](README.md)
