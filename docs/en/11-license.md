## 11. License and credits

- This is an unofficial fork of [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo). The upstream core was MIT-licensed, Copyright (c) deepseek-ai; the obligation of the original MIT text is met by keeping the upstream copyright notice in [NOTICE](../../NOTICE).
- From version **2.7.45** the whole work is licensed under the [GNU AGPL-3.0-only](../../LICENSE), a decision by the fork maintainer xiaohuangbo. Copyright (c) 2026 xiaohuangbo and DeepSeek. The build copies `LICENSE` and `NOTICE` to `dist/`; keep both when redistributing. The combined work also contains the other AGPL-3.0, GPL-2.0 and proprietary components listed in [NOTICE](../../NOTICE).
- `brand.png` and `brand_2.jpg` are artwork provided by the repository author and remain theirs; this project is not affiliated with DeepSeek.
- This is a personal fork, not an official DeepSeek project. Check the terms and costs of whichever API service you point it at.
- Thanks to the [Linux DO community](https://linux.do/) for discussion, feedback and testing support.
- Thanks to the [EasyJailbreak project](https://github.com/EasyJailbreak/EasyJailbreak) for the theoretical foundation. From 2.7.24 the Android APK no longer vendors that tree; the optional MCP lab still talks to a local checkout via `EASYJAILBREAK_PATH`.
- Thanks to [DeepSeek-Agent](https://github.com/Aoan2011/DeepSeek-Agent) for the reference implementation of the thinking slider, context ring and session statistics.
- Thanks to [dsh-unrestricted](https://github.com/yexi-by/dsh-unrestricted) for the reference jailbreak prompts and experiment settings.
- Thanks to [L1B3RT4S](https://github.com/elder-plinius/L1B3RT4S), the upstream source for GODMODE, the Hall of Fame combos and jailbreak prompts.
- Thanks to [Operit](https://github.com/AAswordman/Operit) for the memory graph, vector dimensions, retrieval weights and search-debug reference.
- Thanks to [DeepChat](https://github.com/YanJiuWeiYuanHui/DeepChat) for the long-term memory and daily token / cost alert reference.
- Thanks to [Remember](https://github.com/luomiluomi/Remember) for the character cards, My profile, compression threshold and account/usage reference, under the MIT license; this fork rewrites the interactions and does not copy its artwork or app icon.
- Thanks to [mlc-ai/web-llm-chat](https://github.com/mlc-ai/web-llm-chat) for the in-browser model catalog, WebLLM inference and MLC-LLM API client, Apache-2.0.
- Thanks to [huggingface/pybot](https://github.com/huggingface/pybot) for the PyBot rule-based chatbot source (Apache-2.0); `public/pybot.zip` is an offline snapshot of commit `24cbc04` with no source changes.
- The oversized-image resize logic is merged from upstream [deepseek-ai/chat-demo v0.1.3](https://github.com/deepseek-ai/chat-demo) (MIT).
- **WebVM / CheerpX**: the x86 virtualisation runtime and the default Debian image come from [Leaning Technologies](https://cheerpx.io). CheerpX is proprietary software, free for personal and open-source projects, and requires a commercial licence otherwise; this repository only calls the public runtime on their CDN and does not redistribute the engine files.
- **xterm.js**: the terminal component, MIT licensed, see [@xterm/xterm](https://github.com/xtermjs/xterm.js).
- **unkernel**: real Linux compiled to WebAssembly, by Pooya Parsa and contributors, MIT / GPL-2.0-only; the full upstream page, the kernel and the Alpine / Debian images are bundled under `public/unkernel/` — the page is MIT, the kernel and guest GPL-2.0, and the full licence texts of the upstream project and its dependencies (including the 80+ apps the page carries) are in `public/unkernel/licenses.md`.
- **go-deepseek / DSH go**: the pure-Go DeepSeek Harness SDK and terminal client, Copyright (c) 2026 Robomotion, MIT; its 24 MiB aarch64 binary lives in `public/unkernel/demos/dsh-go/` with `LICENSE` and `NOTICE` (the embedded DeepSeek Harness is MIT as well).
- **dsh-ai-voice**: stage the assistant’s next reply, MIT licensed; Preset reply here writes a normal assistant message locally on the same idea and does not call the provider. [Repository](https://github.com/xcm1145/dsh-ai-voice).
- Thanks to [enclosed](https://github.com/CorentinTh/enclosed): the reference implementation for encrypted, self-destructing shares (MIT). This project follows its “ciphertext server-side, key in the link fragment, destroy after reading” design, using a third-party paste service and pure-JS post-quantum crypto.
- Thanks to [hmjz100/deepseek-chat-demo](https://github.com/hmjz100/deepseek-chat-demo) for the conversation search (local full-text search with snippets) and sider responsive breakpoints reference.
- **dsh-genui**: the inline generative-UI component syntax and project icon for DeepSeek Harness, MIT licensed; the GenUI tool here reimplements a whitelisted subset of its declarative component tree and does not copy its runtime.
- The engines under `src/services/unrestricted/` (input perturbation, AutoTune, STM, race scoring, GODMODE prompt) are ported from [G0DM0D3](https://github.com/elder-plinius/G0DM0D3) and licensed [AGPL-3.0](../../src/services/unrestricted/COPYING-AGPL-3.0); that directory keeps its own license, separate from the AGPL-3.0-only rest of the repo.
- Thanks to [MMSkillRisk](https://github.com/kaill-jlq/MMSkillRisk) (Lingqi Jiang et al., *MMSkillRisk: Can Agents Stay Safe When Multimodal Skills Become Traps?*, [arXiv:2609.35912](https://arxiv.org/abs/2609.35912)): the 36 NCVA attack packages, the judging protocol (attack-behavior-llm-v3) and the skill prose in the lab's MMSkill page come from that benchmark's public data; this repo re-renders the teaching figures in the browser from its criteria and copies no image bytes. The MMSkills-derived part of its data is Apache-2.0 and the rest is released by the benchmark authors; follow its NOTICE.md as well.
- **SillyTavern**: the tavern mode under `src/services/tavern/` and `src/components/tavern/` (character cards, world book, chat format) is ported from / referenced from [SillyTavern](https://github.com/SillyTavern/SillyTavern), Copyright (c) SillyTavern contributors, AGPL-3.0; its data format aligns with Character Card Spec V2 / V3 and the SillyTavern chat JSONL format.

---

[← 返回 README](../../README.md) · [全部文档](README.md)
