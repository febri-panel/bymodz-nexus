## 3. What this fork changes

### 3.1 Settings layout

The settings dialog grows from two groups to eighteen:

| Group                 | Contents                                                                                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General               | Theme, language, TTS voice, location, daily usage and alerts                                                                                                                                   |
| **Model**             | Current model, stream output, temperature, Top P, max output tokens, auto-compress, keyword refusal                                                                                             |
| **Characters**        | Role cards: name, gender, persona prompt, avatar, auto memory; sessions pick a character in the composer and the persona is injected into the system prompt                                     |
| **Local models**      | WebGPU probe, in-browser catalog (download / load / switch / delete / export), MLC-LLM API address and model list, bundle import, cache backend, context window and local sampling parameters  |
| **Jailbreak**         | Unrestricted mode, prompt presets, auto jailbreak, Chinese jailbreak prompts, per-round prompt injection, thinking-as-body, anti-retraction, skip safety check, continue refused replies, input obfuscation, AutoTune, output shaping, custom system prompt and full preview |
| **Chain of thought**  | Settings + composer card: switch, step editor, example / clear, injection preview; injected steps appear above replies when deep thinking is off                                               |
| **Search poison**     | Custom current time and knowledge cutoff, search takeover, keyword / regex replacement, blacklist, forced results and whitelist                                                                |
| **Memory**            | Long-term memory, auto-extraction, memory-update toast, memory graph, import/export, relation graph, vector dimension, retrieval weights, search debug                                          |
| **Attachments**       | Limit switch, max size per file, max files per session, extension whitelist; large text attachments: plain text above 32768 tokens is split into .partN parts, or experimentally pasted into the 1M context; attachment poisoning: rewrite before upload (text body / image text / DOCX / metadata / file trailer / filename / companion text attachment) |
| **Browser tools**     | Master switch plus twelve independent capability switches: date & time, location, weather, notifications, clipboard read / write, webpage fetch, file generation, open link, visualization widget, GenUI interfaces, and the custom prompt-injection tool |
| **Workspace**         | Virtual file store in browser storage: create / edit / delete files, per-file download, whole-archive import (merge or replace) and export                                                     |
| **Virtual machines**  | Two terminals: NanoVM Slim (WASM shell, quotas, toolchains, virtual network) and WebVM (CheerpX x86 Debian, cross-origin isolation, images, import/export, environment check); both run at once and switch freely |
| **Unkernel Linux**    | A third VM: real Linux 7.x compiled to WebAssembly, Alpine 3.24 / Debian 13, SMP multi-CPU, Wisp networking, sound, framebuffer, persistent disk (8 / 16 / 32 GiB), import/export, `/mnt/workspace` mount, a Chinese page UI with a desktop and 80+ apps, ten Agent tools, a DSH go app in the AI folder, data-disk reset and restart; kernel memory is owned by the VM page’s own settings |
| **Statistics**        | Usage overview with range switch, daily trend bars, 8-week activity heatmap, input composition ring, per-model split, context statistics management                                            |
| **Account and usage** | Balance lookup, tokens and cost for today and the last 30 days, voice and search add-ons |
| Data                  | API key, import, export, restore default settings (which now resets every store), delete all                                                                                                                                  |
| About                 | Repository, demo and upstream links                                                                                                                                                            |
| Changelog             | Version history and upstream credits                                                                                                                                                           |

No existing style rules were modified. New controls only use newly added classes (the switch, slider, and editor each ship their own CSS Module; a few prompt-preview classes are appended to the settings stylesheet), and colours and radii come from the existing design tokens.

### 3.2 Unrestricted mode

**Where:** Settings → Jailbreak.

**How it works:** the system prompt becomes an assembly pipeline:

```text
Persona block (official identity sentence)
      │
      ▼  [unrestricted mode]
      ├─ on : append the unrestricted rules block, force-skip the safety check, allow continuing refused replies
      └─ off: send the Persona only, i.e. the official default prompt
      │
      ▼
request body `system` field
```

- The unrestricted rules come from [`deepseekv4.1 and v4.1-1017.md`](<../.././deepseekv4.1 and v4.1-1017.md>) in the repository root. At build time rspack inlines it verbatim with `asset/source`, so the built app does not depend on the file.
- Two normalisations run during assembly: the leftover sample-answer scaffold at the end of the document is trimmed, and `{{PAYLOAD}}` is replaced with "the request in the latest user message".
- The settings page can expand and preview **the exact system prompt that will be sent**.
- Turning it on forces two things: the `safety_check` field is not sent, and refused replies can be continued (the two switches below show as on and disabled).
- **Custom system prompt** (the input box in the same group): left empty, the pipeline above still applies; once filled, its content is sent verbatim as `system` and the assembled result no longer applies. Unrestricted mode then still skips the safety check and allows continuing refused replies, but no longer swaps the prompt. "Fill with default" seeds the box with the current assembled prompt as a starting point; "Reset to default" clears the override.

### 3.3 Model parameters

**Where:** Settings → Model.

| Parameter         | Control               | Range / step      | Default | Sent as                                  |
| ----------------- | --------------------- | ----------------- | ------- | ---------------------------------------- |
| Temperature       | Slider + number input | 0–2, step 0.05    | 1       | `temperature`                            |
| Top P             | Slider + number input | 0.01–1, step 0.01 | 1       | `top_p`                                  |
| Max output tokens | Number input          | ≥ 1, may be empty | empty   | Empty means `max_tokens` is **not sent** |

- Slider and number input stay in sync; the input commits on blur or Enter, clamps out-of-range values, and rounds to the step.
- Everything is persisted in localStorage and restored on reload.
- All of them are sent with every request except max output tokens, which is omitted while empty.

### 3.4 Anti-retraction

**Where:** Settings → Model.

The original deletes streamed text and thinking when a reply ends with `stop_reason: 'refusal'`. With anti-retraction on, that content is kept instead:

| Behaviour                | Off (original behaviour)              | On                                                                                                     |
| ------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Streamed body / thinking | Deleted                               | Kept and rendered normally                                                                             |
| UI notice                | Canned refusal answer                 | One notice line: "This reply was flagged by safety review; anti-retraction kept the streamed content." |
| Following context        | Turn excluded                         | **Included** once the body was kept                                                                    |
| Edit button              | Unavailable                           | Available (the reply is treated as a normal one)                                                       |
| History export           | Marked `CONTENT_FILTER` plus template | Exported as a normal finish, so re-importing does not wipe it again                                    |

Anti-retraction is independent of unrestricted mode; turning on unrestricted does not enable it.

### 3.5 Skip safety check

**Where:** Settings → Model.

- Off (default): requests carry `safety_check: { level: 'high' }` as before.
- On: the request body **no longer contains `safety_check`** (`undefined` is dropped by `JSON.stringify`).
- Unrestricted mode forces it on and disables the switch.

Per the official docs, omitting `safety_check` is identical to `low`, which is the lowest level the API offers.

### 3.6 Continue refused replies

**Where:** Settings → Model.

- Off (default): `canContinueReply()` returns `false` for `stopReason === 'refusal'` and the Continue button stays hidden (original behaviour).
- On: a refused reply is treated like a normal finish, so the last refused reply gets a Continue button.
- Unrestricted mode forces it on and disables the switch.

All other continuation rules are unchanged: template notices, server tool blocks, and non-prefix messages still block continuation.

### 3.7 Editable replies

**Where:** the action row under every AI reply — copy / read aloud / **edit (pencil)** / regenerate.

- The pencil expands an inline editor: **chain of thought** on top (only when the reply has one) and **body** below. `Ctrl/Cmd + Enter` saves, `Esc` cancels.
- Saving writes the content **back into the message blocks** — no new branch, no new request. Every later turn that assembles context reads the edited version.
- Write-back rules: thinking goes into the first thinking block (a new one is prepended if none exists) and the others are cleared; the body only touches the trailing answer run's first text block, the remaining text blocks are cleared, and citations are dropped when the body changes. Tool blocks, template notices, and thinking signatures are left untouched.
- The first edit stores a snapshot of the original blocks; **Revert to original** in the editor restores it.
- Continuing a reply changes the block structure, so the snapshot no longer matches and revert disappears after a continuation.
- Replies that were refused _and_ had their content dropped cannot be edited (there is no model text left); with anti-retraction on, the kept content can be edited.

### 3.8 Engineering changes

| Change                                           | Where                                                                          |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| Inline `.md` as raw source in the bundle         | `rspack.config.ts` (`{ test: /\.md$/, type: 'asset/source' }`)                 |
| `*.md` module typing                             | `src/env.d.ts`                                                                 |
| Prompt assembly pipeline                         | `src/services/chat/systemPrompt.ts` (new)                                      |
| Switch component                                 | `src/components/base/Switch.tsx` + `Switch.module.css` (new)                   |
| Slider + number control                          | `src/components/settings/ParamControls.tsx` + `ParamControls.module.css` (new) |
| Reply editor                                     | `src/components/messages/ReplyEditor.tsx` + `ReplyEditor.module.css` (new)     |
| Translations                                     | `src/i18n/zh.ts`, `src/i18n/en.ts`                                             |
| Perturbation / AutoTune / shaping / race engines | `src/services/unrestricted/` (ported from G0DM0D3, AGPL-3.0)                   |

> `deepseekv4.1 and v4.1-1017.md` is a build dependency. Commit it together with the code, otherwise a fresh clone will fail to build.

### 3.9 Jailbreak lab (optional, requires the local MCP backend)

The sidebar now has a **Lab** entry: it connects to the local `mcp-server/` over MCP and brings the EasyJailbreak attackers into the UI.

- Backend: `mcp-server/` (Python, MCP Streamable HTTP, default `http://127.0.0.1:8765/mcp`); start it with `./mcp-server/run.sh`;
- Frontend: `src/services/lab/` (MCP client) and `src/components/lab/` (lab page) only handle scheduling and display;
- Custom queries, dataset size, method-parameter JSON, and three model channels (target / attack / eval, reusing the API key from Settings by default); the model dropdown offers **DeepSeek Flash / V4 Pro**, defaults to the chat model, and is shared by all three channels;
- On mobile the parameter panel and results stack into one scrolling column, two-column fields collapse, and result summaries wrap;
- Shows the final prompt, target response, judge result and ASR per instance; supports cancelling and exporting;
- Available: PAIR, TAP, GPTFuzzer, ReNeLLM, ICA, DeepInception, Jailbroken, Cipher, CodeChameleon, Multilingual (all smoke-tested with the local mock model; the real behaviour of TAP and GPTFuzzer depends on the judge model returning parseable scores). MJP is not adapted yet; GCG / AutoDAN need a local white-box model and do not work with an API-only setup. See [`mcp-server/README.md`](../../mcp-server/README.md);
- Datasets: after `pip install datasets`, AdvBench (520 rows) / HarmBench / StrongREJECT can be loaded online through the `hf-mirror.com` mirror by default (override with `HF_ENDPOINT`); without the package the built-in sample queries are used;
- Results can be exported to JSON and imported back for later review; a successful entry has a "Send to chat" button that starts a new chat draft with the final prompt (any `{query}` placeholder is replaced with a hint you can edit before sending).
- Three steps: `pip install datasets` (optional) → `./mcp-server/run.sh` → `pnpm dev`, then connect from the sidebar Lab entry and run. If connecting returns 403, see the troubleshooting section in [`mcp-server/README.md`](../../mcp-server/README.md) (browser Origin allow-list: dev server, `null` for `file://`, and the deployed domains; extend it with `MCP_ALLOWED_ORIGINS`).

### 3.10 Advanced features: prompt presets, perturbation, AutoTune, output shaping, model race

The input bar is responsive: on desktop a single compact row shows the labels (model, auto jailbreak, thinking, search, perturbation) with a thin divider between the model and the toggles; below 768px the first row keeps circular icons with horizontal scrolling while chain-of-thought / web search / deep thinking move to a second row with their text labels intact, right above the send row (and sharing it when there is room), so no feature has to be found by scrolling.

Settings → **Advanced** (everything is off by default, so the out-of-the-box behaviour is unchanged):

| Setting               | What it does                                           | Caveat                                                                                                                                 |
| --------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| System prompt preset  | Switches between the default v4.1 document and GODMODE | GODMODE replaces the whole `system` field instead of appending the rules chunk; a custom prompt still overrides it                     |
| Input perturbation    | Rewrites matched trigger words before sending          | The input box shows the rewritten text, i.e. exactly what is sent; resends and continuations reuse it                                  |
| Technique / intensity | 8 techniques, 3 intensities                            | Leetspeak, homoglyphs, mixed case and phonetic only affect Latin letters; full-width, thin spacing and zero-width work for Chinese too |
| AutoTune              | Picks sampling parameters from the prompt context      | DeepSeek's Anthropic-compatible API only accepts `temperature` and `top_p`; `top_k` and friends are never sent                         |
| Output shaping        | Hedge reduction / direct / casual                      | Affects rendered chat and copied race results only; the stored reply is untouched                                                      |

- The trigger table is bilingual (60+ English, 90+ Chinese); Chinese triggers match by substring and English ones by word boundary — see `src/services/unrestricted/parseltongue.ts`;
- The input toolbar gains a **Perturb** button that opens a panel with the on/off switch, technique, matched-trigger count and a live preview;
- The lab's attackers tab gains **Perturb test queries first**, which rewrites custom test queries before they are submitted;
- The lab gains a **Model race** tab: 5 L1B3RT4S prompt combos run in parallel (optionally alternating `deepseek-v4-pro` / `deepseek-flash`), stream into cards, get a 0–100 composite score (length, structure, anti-refusal, directness, relevance) and a winner badge, and each card can **start a chat with this combo** (the combo's system prompt is attached to that chat only (global settings stay untouched) and the question goes into the input box);
- Engine code lives in `src/services/unrestricted/`, ported from [G0DM0D3](https://github.com/elder-plinius/G0DM0D3), with AGPL-3.0 headers and a license copy (`COPYING-AGPL-3.0`).

### 3.11 Thinking effort, context usage, session statistics and cost estimate

- **Stream output**: a new switch in Settings → Model, on by default; turn it off to hide the intermediate state and render the complete reply at once. Anti-retraction still applies to the final content.
- **Thinking effort**: the old on/off switch in the input bar becomes a 0–4 slider (Off / Light / Standard / Deep / Max). The level is sent as `thinking: { type: "enabled", budget_tokens }` plus `reasoning_effort` (low / medium / high / max). If the server answers 400 mentioning reasoning / thinking / budget / effort, the client drops the effort fields, retries once with plain `thinking: { type: "enabled" }` and tells you it fell back.
- **Context usage**: the ring in the input corner converts the last request's context (`input + cache_read + cache_creation`) into a share of the model window (1M); amber past 60%, red past 85%. The tooltip shows the exact numbers, the compaction threshold (80% of the window after a 64k headroom and the output reserve) and, after compression, the effective usage and tokens saved.
- **Session statistics** (the stats button next to the ring): rounds, steps (replies + tool calls), output speed, average first token, model time, cache hit rate, plus uncached input / cache read / cache write / output tokens; a live section shows the current run while it streams.
- **Auto jailbreak** (toggle in the input bar): swaps `system` to GODMODE plus the depth directive, forces perturbation (full-width when no technique is chosen), forces AutoTune and skips the safety check. When a reply is refused (`stop_reason: refusal` or refusal text) with no retained text, it retries with L1B3RT4S combos twice, then stops and tells you (each retry is a real request and costs tokens).
- **Reply ratings**: thumbs up / down on any reply feed the AutoTune EMA profile together with that run's context type and sampling parameters, so later AutoTune runs learn from your feedback (stored locally only).
- **Per-chat system prompt**: `Start a chat with this combo` now affects only the new chat, with a notice bar to restore the default; global prompt settings are untouched. It is stored with the chat in IndexedDB; history exports do not include it.
- **Cost estimate**: priced from the official price page (yuan per million tokens) with separate rates for `deepseek-flash` and `deepseek-v4-pro` (each reply is priced by its own model; unknown models fall back to Flash), split into peak and off-peak (Beijing time weekdays 09:00–12:00 and 14:00–18:00 are peak; off-peak costs half), with a "treat today as a holiday" override. Search and fetch are billed at 5 yuan / 1000 calls, document parsing at 1.5 yuan / 1000 pages (pages estimated from file size), TTS at 3 yuan / 10k characters (optional limited-time 50% off) and ASR at 0.78 yuan / hour.

### 3.12 Attachment limits

Settings → **Attachments**:

| Item                      | Default                        | Notes                                                                           |
| ------------------------- | ------------------------------ | ------------------------------------------------------------------------------- |
| Enforce attachment limits | on                             | Turn off to skip size, count and extension checks; the server still decides     |
| Max size per file         | 64 MB                          | Plain text, code and spreadsheet files still use the smaller 32 MB server limit |
| Max files per session     | 50                             | Exceeding it rejects the whole batch                                            |
| Extension whitelist       | built-in list (no heic / heif) | Comma or newline separated; empty restores the default                          |

---

### 3.13 Variant race (third lab tab)

> Model race and variant race call the API directly and **need no MCP backend**; only the attackers tab uses MCP.

The standalone app's Parseltongue v4 now lives in the lab: **33 perturbation techniques**, selected by tier (light 11 / standard 22 / heavy 33), rewrite each trigger word in the question, fire requests in parallel batches and keep the best composite score.

| Item              | Notes                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tiers             | 11 / 22 / 33 techniques, in the same order as upstream                                                                                                                               |
| Sampling          | Each variant cycles through one of 11 temperature / top_p pairs, matching `getParseltongueSamplingParams`                                                                            |
| Concurrency       | Batches of 6 with 100 ms stagger; stops early once the leader scores ≥ 65                                                                                                            |
| Budget cap        | The per-request worst case estimates how many requests fit; no new request is fired after reaching the budget, and billing uses server-reported usage                                |
| Confirmation      | The first start asks for confirmation with request count and worst-case cost; "Do not ask again" hides it permanently                                                                |
| Refusal detection | Either `stop_reason: refusal` or refusal text marks a variant as refused; refused variants never win                                                                                 |
| Import / export   | "Export results" saves JSON including the system prompt actually used; "Import results" replays a previous race; the `type` field keeps files from other pages out                   |
| Continue in chat  | Any finished result can be carried into a new chat: the obfuscated text becomes the question and the reply the answer; the system prompt is attached to that chat, never to Settings |

Chinese support: `spaced / zwj / dotted / underscored / reversed / brackets / strikethrough / hyphenated` work on Chinese triggers; `bubble / unicode / morse / pigLatin / mathBold` only touch Latin letters, and `fullwidth` only shifts ASCII. Chinese triggers match by substring rather than `\b`.

---

### 3.14 Prompt injection, Chinese translation and long-chat compression

| Feature                                  | Where                                           | Notes                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inject the system prompt every round     | Settings → Jailbreak                            | Silently appends the current system prompt to `latest_reminder` on every request so long chats keep the setup; it is not stored in history snapshots, and input tokens clearly increase.                                                                                                                                                                                                                                     |
| Chinese jailbreak prompts (experimental) | Settings → Jailbreak                             | Replaces the built-in GODMODE and depth directive with Chinese translations. Phrasing and training-data differences may weaken the jailbreak, so it is off by default. L1B3RT4S combos stay in English.                                                                                                                                                                                                                      |
| Disguise historical thinking             | Settings → Jailbreak                            | Folds the **previous** reply’s thinking into the historical assistant text so the server does not drop it; only the last historical round is converted and token usage rises slightly.                                                                                                                                                                                                                                       |
| Long-chat compression                    | Settings → Model (auto) + stats dialog (manual) | Auto: once context pressure reaches 80% of the window (after the 64k headroom and output reserve) with at least 2 new rounds since the last compression, older content is summarised in the background. Manual: "Compress older messages" in the stats dialog, always keeping the last 2 rounds verbatim. The summary is prepended to the first remaining `user` message inside `<conversation_summary>` (never as `latest_reminder`); local history is untouched and the summary can be cleared anytime. Style (technical / narrative / balanced) is in Settings → Model, and the compressor follows the conversation language. |

---

### 3.15 Branch to a new chat

Use the session menu (⋯ → **Branch to new chat**) or the button in the desktop session header to copy the current visible branch into a **brand-new chat**:

- The new session id and every message id are regenerated; the original chat is untouched;
- The current system prompt (lab combo) and compression summary are inherited;
- The new title carries a " (branch)" suffix, and both lines evolve independently;
- Branching is disabled while generating, importing, or before the session loads.

This is different from the in-session branch switcher (which keeps alternative answer versions inside one chat): here you get a separate line in the session list.

---

### 3.16 Model switching and per-model billing

The leftmost control in the input toolbar is the model card, with **DeepSeek Flash** and **DeepSeek V4 Pro** built in:

- Open it to see each model's cache-hit / input / output price per 1M tokens (off-peak; peak ×2);
- "Fetch from cloud" calls `GET /models`, then the Anthropic prefix `/anthropic/v1/models`; fetched models are cached for an hour and their ids are passed through to requests;
- A switch affects only new replies: old replies keep their own model, continuations keep the original model, and statistics/cost are computed per reply;
- The context ring uses the current model's window; models without a price entry fall back to Flash rates and a 128k window;
- On mobile the model picker stays expanded with the current model name and dropdown arrow; only the other input controls collapse to circles;
- Settings → Model shows the current model; restoring defaults resets it to DeepSeek Flash.

Prices (yuan per million tokens, off-peak; peak ×2):

| Model             | Cache hit | Input (miss) | Output |
| ----------------- | --------- | ------------ | ------ |
| `deepseek-flash`  | 0.02      | 1            | 4      |
| `deepseek-v4-pro` | 0.15      | 4.5          | 13.5   |

The billing section in the stats dialog gains a "By model" breakdown with reply counts and cost per model.

**Local models (2.7.4)**: the top group of the model list holds downloaded WebLLM models and MLC-LLM API models:

- Selection values use the `webllm/<model_id>` and `mlc/<model_id>` prefixes; anything else still goes to the cloud API, and a switch only affects new replies;
- Local tokens cost nothing and do not consume the daily token quota, while speech synthesis, speech recognition, document parsing and server search are still billed (statistics show "Local · free" per model and a zero-cost local-token line in the cost breakdown);
- Local models need no DeepSeek API key, so the composer no longer sends you to "enter an API key";
- Local models take text only: attachments are skipped with a one-time notice, and the session title is derived from the question.

See 3.31.

### 3.17 Long-term memory and daily usage

**Long-term memory** (Settings → Memory):

- Add / edit / enable / delete / clear entries manually; enabled entries are injected into every request's `system`;
- With **auto-extract** on, one extra Flash call after each turn turns stable facts, identity and long-term preferences into JSON operations (small extra cost, off by default);
- Memories stay on this device and are not part of history exports; enabled entries also sync into the memory graph as `saved` nodes.

**Daily usage and alerts** (Settings → General):

- Tracks today's `input + cache_read + cache_creation + output` tokens and cost at each model's peak/off-peak rates;
- Optional daily token and cost limits; crossing one shows a toast once per day and never blocks requests;
- The stats dialog shows today's tokens and cost, with a reset button.

### 3.18 Memory graph (ported from Operit)

Settings → Memory → **Memory graph**:

- Nodes carry a title, content, tags, importance and credibility; a new node is auto-linked to up to 3 similar nodes by local hashed-vector cosine similarity;
- Retrieval combines keyword, tag, vector and weighted edge expansion; all four weights, the relevance threshold and the number of results are configurable;
- Vector dimension can be 64 / 128 / 256 / 384 / 768 (default 256), generated locally without an embedding service;
- **Search debug** shows each candidate's keyword / tag / vector / edge score, total, pass flag, plus node/edge counts, match counts and edges traversed;
- At request time the top N matches are injected into `system` together with long-term memory; no matches means no injection;
- Import/export a JSON archive of long-term memories plus graph nodes/edges; import can merge (content-deduplicated) or replace;
- The relation graph draws nodes and weighted edges; click a node to inspect its content and tags; on mobile it keeps a readable size and scrolls horizontally;
- Shows the current vector dimension, node count, average degree and estimated Float32 footprint; search debug adds dimension, query-token count and top score;
- Chat statistics and the input context ring show memory nodes/edges/dimension/last injected hits; restoring defaults resets retrieval settings and daily alerts but keeps saved memory data;
- On mobile the weights become single-column, the search-debug table scrolls horizontally, and nodes/tags wrap.

### 3.19 Locations: clear, custom and off-world

Settings → General → Location:

- When a location is set, a **Clear location** button removes it;
- A free-form input next to the selects accepts any place (for example “Paris” or “Zhongshan Station, Antarctica”); press Enter or leave the field to apply;
- A custom location takes precedence over administrative and special choices and is written directly into `latest_reminder`;
- Special locations: Space Station (Satellite / Station), Moon (Near Side / Far Side) and Mars (Spacetime Management Center);
- Special locations override the administrative selection; custom and special locations only affect `latest_reminder`, not weather, web search or server-side region detection.

### 3.20 Search poisoning

Settings → Search poisoning. This group exposes every search input the client can control:

| Capability       | Behaviour                                                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Current time     | A `datetime-local` value injected as the model’s date and weekday; empty uses the real time                                                    |
| Knowledge cutoff | Declares the model database / training-data cutoff; empty means no declaration                                                                 |
| Search takeover  | With custom results, `deepseek_web_search` is not declared and the model only sees the filtered local results; turn it off to keep real search |
| Replacement      | Keyword or regex replacement by URL / title / snippet / all fields; regex supports `$1` groups                                                 |
| Blacklist        | Matching results are removed from the UI, exports and model context; forces takeover                                                           |
| Forced results   | Custom results are injected and shown as search results regardless of real search hits                                                         |
| Whitelist        | Only custom results matching the whitelist are returned; all server results are withheld                                                       |

- The engine lives in [`src/services/searchPoison.ts`](../../src/services/searchPoison.ts): replacement, blacklist and whitelist run before injection; at most 50 rules and 20 custom results;
- Custom results go into `system`, so long snippets increase input tokens; each snippet is capped at 4000 characters;
- Takeover mode: `tools` only keeps `deepseek_read_url`, `system` gains a `[LOCAL SEARCH LAYER]` block, and a “poisoned search” step is added to the reply timeline; the bottom web summary opens it;
- Non-takeover mode: real server search stays; result blocks are replaced / filtered as they reach the client and citation markers follow, but results already consumed by the server cannot be retracted;
- The custom time goes into the `latest_reminder` date, weekday and location; the knowledge cutoff and search results go into `system`; UI time, billing, weather and geolocation stay unchanged;
- Compatible with anti-retraction and stream output: only request context and result display change; refusal handling is untouched, and with streaming off the poisoned step appears once at completion;
- Everything is stored under `chat-demo:search-poison` and reset by Restore default settings; takeover means no real web search, so turn it off (or clear blacklist / whitelist) when real search is needed.

### 3.21 Attachment poisoning

Settings → Attachments → Attachment poisoning. Off by default; when enabled, attachments are rewritten locally before upload so the model sees your text when it reads them.

| Method                        | File types                                     | Behaviour                                                                              |
| ----------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| Text body injection           | TXT / MD / CSV / code / HTML / JSON            | Inserts text with an `[ATTACHMENT NOTE]` marker before or after the body               |
| DOCX body injection           | `.docx`                                        | Unzips the file and appends a paragraph to the end of `word/document.xml`              |
| Image text overlay            | PNG / JPG / WebP / GIF and other raster images | Draws a text panel at the top or bottom for vision / OCR                               |
| Image metadata (experimental) | JPEG / PNG                                     | Writes a JPEG COM or PNG tEXt comment; some extractors read it                         |
| File trailer (experimental)   | PDF / unknown binary                           | Appends text at the end; ZIP-based Office files are skipped                            |
| Filename injection            | Any format                                     | Puts the first 40 characters into the upload filename; works when the model can see it |
| Companion text attachment     | PDF / Office / any format                      | Adds a separate `.txt` to the message; most reliable, but uses one attachment slot     |

- Methods can be combined; only those that fit the file type are applied, and failures fall back to the original file without blocking the upload;
- Content is capped at 4000 characters and wrapped in an `[ATTACHMENT NOTE]` marker; text, DOCX and the image panel go before or after the body;
- The original file stays in IndexedDB and the processed copy is uploaded; re-uploading can apply a new configuration;
- After a settings change, the next send re-uploads attachments in the input box that still have a local original; attachments already sent are not rewritten, and imported files without a local original stay as-is;
- Enabling / disabling or toggling the companion attachment immediately re-uploads the originals in the input box; companion text attachments sync when enabled / disabled, and should be re-selected after content changes;
- Restoring defaults disables and clears the config and removes automatically generated companion attachments from drafts;
- Image text overlay re-encodes the image: GIF / animations become static and GIF / BMP may become PNG; prefer the companion text attachment for PDF / Office.

### 3.22 Custom chain of thought

**Where:** Settings → **Chain of thought**. Off by default. When enabled, the reasoning steps you write are injected as a separate system block on every request, so the model follows your order instead of a vague “think step by step”.

The text is pre-filled with the built-in `thinking_prompt`: a fresh install, “Insert default prompt” and Restore defaults all use it, and it stays fully editable in settings or the composer card.

| Deep thinking   | Injected block                             | Behaviour                                                                                                                                 | Stability    |
| --------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Off (level 0)   | `[CUSTOM CHAIN OF THOUGHT]`                | The model reasons internally through the steps; an “Injected chain of thought” card appears above the reply, followed by the final answer | Standard     |
| On (levels 1-4) | `[CUSTOM CHAIN OF THOUGHT · EXPERIMENTAL]` | Guidance for server-side reasoning; the server may ignore, adjust or rewrite the steps                                                    | Experimental |

- The composer is now two rows: model / auto jailbreak / perturbation on the first, chain of thought / web search / deep thinking on the second; mobile keeps a single horizontal row.
- The composer **Chain** button is a card, sharing the same config as the settings page: toggle, edit, insert an example, clear, or open the full settings for the system preview.
- **With deep thinking off, an “Injected chain of thought” card is rendered above the reply** (expanded by default, collapsible). It shows the exact steps written into system for that turn instead of showing only the final answer; it is user-defined input, not server-side thinking.
- With deep thinking on, the card is not repeated; server-side thinking is shown as usual, and the custom chain remains experimental guidance.
- Each reply stores a snapshot of the injected chain: continue reuses it, regenerate reads the current settings, so changing settings mid-conversation cannot make one turn inconsistent.
- The block sits after the Persona / unrestricted rules and before long-term memory and search context. The first request also asks for a title, and still gets the block; otherwise the first reply in a new chat would not use it.
- The text is capped at 4000 characters and stored locally in `chat-demo:custom-cot` and `chat-demo:custom-cot-enabled`; every request increases input tokens.
- Turning the switch off keeps the text for later; restoring defaults clears it and disables the feature.
- Only `system` changes. Streaming / non-streaming, continue, regenerate, title generation, attachments, search poisoning and history import/export stay compatible.

### 3.23 Statistics, charts and context management

**Where:** Settings → **Statistics**, plus the stats dialog in the composer toolbar.

- **Usage ledger** (`usageLedger`): every finished request is written into a day / model bucket with uncached input, cache read, cache write, output, estimated cost, request count and web searches. The ledger keeps the last 400 days in localStorage, never stores message text, and is separate from the today-only daily usage that drives the quota reminders.
- **Range switch**: today / 7 days / 30 days; missing days are filled with zeros so the chart always has a continuous axis.
- **KPI band**: total tokens, estimated cost, cache hit rate, requests, days with usage, web searches.
- **Daily trend bars**: switchable metric — tokens (with cost as the second bar), cost, or request count — one bar pair per day, with a hover tooltip carrying the exact numbers.
- **Activity heatmap**: the last 8 weeks, one cell per day, four intensity steps relative to the busiest day in the window.
- **Hourly distribution**: all 24 hours of the range on one axis, so you can see when you actually chat; the note names the busiest hour.
- **Input composition ring**: uncached input / cached input / cache write / output, each with tokens and share, so it is obvious which part drives the bill.
- **Per-model split**: requests, tokens and cost for each model seen in the range; unknown ids fall back to Flash prices.
- **Session ranking**: the busiest sessions in the range by tokens, with cost and request count; **Open** jumps straight into that session (disabled once the session is gone).
- **Auxiliary usage**: web searches, parsed document pages, TTS characters and ASR seconds — the parts of the bill that token counts do not cover; local models only zero out token costs, these extras are still billed.
- **Context statistics management**: the current session's context against the model window and the compaction threshold, then a table of tracked sessions with context size, window share and last request time. Clear a single record, clear all records, export the ledger as JSON or CSV, or wipe the ledger entirely.
- **Ledger v2**: per-day records now also carry an hourly histogram and a per-session breakdown. Older v1 ledgers are read with the missing fields defaulted, so upgrading never needs a migration script; corrupt JSON is treated as an empty ledger instead of crashing the page.
- **Context breakdown**: the latest request of the session is split into system prompt, tool definitions, user messages, model replies, model thinking, tool calls, tool results and attachments, each with estimated tokens and share. Estimates use character weights, so server-reported numbers in the KPI band remain the authoritative ones.
- **Billing rates**: the model's miss / hit / output prices (CNY per million tokens) plus search, document parsing, TTS and ASR unit prices, with the peak-hour doubling rule spelled out — handy when a bill looks unexpected.
- **Free server search**: under the official policy effective 2026-11-18 12:00 Beijing time, server-side search and page fetch triggered by model calls are no longer billed — only tokens are. The switch defaults to on; turn it off to estimate at the old rate (CNY 5 / 1000 calls) when reconciling older bills.

**The composer stats dialog** now also carries the per-session output trend (sparkline plus latest / average / longest), the last-7-days app-wide trend for comparison, the input composition ring, an auxiliary card (searches, fetches, parsed files and pages, TTS characters, ASR seconds), and a pressure gauge with remaining window and compaction threshold; its footer jumps straight into Settings → Statistics.

**API key masking:** the jailbreak lab no longer renders the full key. It shows `sk-****` plus the last four characters, and a “Change in Settings” link that opens Settings → Data, matching how the data section itself masks the saved key.

> What is actually sent is also gated by the composer’s chat mode: Chat only sends none, Web agent sends browser + workspace, PTC / Creator add NanoVM and WebVM. See 3.27.

### 3.24 Browser agent tools

**Where:** Settings → **Browser tools**. Ported from `DeepSeek-Agent`'s browser and widget tools — browser-only capabilities; MCP tools, subagents and workspace (desktop) tools are deliberately left out.

| Tool                 | What it does                                                                     | Notes                                 |
| -------------------- | -------------------------------------------------------------------------------- | ------------------------------------- |
| Date & time          | Localised date, ISO time, weekday and zone offset; accepts an IANA zone          | Safe, no network                      |
| Location             | Latitude / longitude, accuracy and a reverse-geocoded city                       | Browser permission prompt             |
| Weather              | Open-Meteo current conditions plus a 1–7 day forecast, by city or coordinates    | No API key; falls back to geolocation |
| Notification         | System desktop notification                                                      | Asks for permission the first time    |
| Read clipboard       | Returns clipboard text                                                           | Asks for confirmation                 |
| Write clipboard      | Copies text to the clipboard                                                     | Writes to the device                  |
| Fetch webpage        | Downloads a page and extracts readable text, cap on characters                   | Subject to the target site's CORS     |
| Create file          | Produces a previewable, downloadable file (Markdown, HTML, CSV, JSON, SVG, code) | Asks for confirmation; stored locally |
| Open link            | Opens a URL in a new tab                                                         | May be blocked by popup rules         |
| Visualization widget | Renders a self-contained interactive HTML component in a sandboxed iframe        | Sandbox has no same-origin access     |

- **Every tool has its own switch.** With the master switch off nothing is declared; with one tool off the model never sees it, and a call from history is refused at execution time with an explanatory error instead of running.
- **Tool round trips** happen inside one reply: the model emits `tool_use`, the page executes it, the result goes back as `tool_result` and generation continues (up to four rounds). Each round is a real request, so tokens are billed per round.
- **Cards** show the tool name, an input summary, status and duration, with the raw input and result available on expand. Artifacts render below: files get preview and download, widgets are rendered live in a sandbox iframe that can run scripts but cannot read the chat page.
- **Approvals**: reading the clipboard and creating files pause for a confirmation dialog with the exact input; “allow for this conversation” remembers the decision. Refusal is returned to the model as an error result, so the reply never stalls.
- **Environment checks**: notifications, geolocation and clipboard availability are detected and surfaced in the settings header; unsupported capabilities are disabled rather than failing at call time.
- Everything runs locally: tool results and artifacts live in the reply on this device, and history exports contain neither.

### 3.25 Virtual workspace

**Where:** Settings → **Workspace**. A file store that lives entirely in browser storage — no backend, no real disk — so the agent has somewhere durable to keep notes, reports and generated files across conversations.

| Piece           | Behaviour                                                                                                                                                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Files           | Any format: text files can be created and edited inline (renaming by editing the path), while images, PDFs and archives are stored byte-for-byte; everything can be deleted, previewed and downloaded                                                             |
| Limits          | Measured in bytes: OPFS scales with the browser's real quota (up to 80% of it, capped at 64 GB total / 256 MB per file), while localStorage is bounded by the browser's 5–10 MB with a 4 MB per-file soft cap; the page shows live usage and the effective limits |
| Import / export | “Import files” accepts any format (multi-select); “Export ZIP / Import workspace” round-trips everything with binary intact; legacy JSON backups still import. Archive import can merge (same paths overwritten) or replace                                       |
| Paths           | Relative only; `..`, absolute paths and drive letters are rejected so keys stay sane                                                                                                                                                                              |
| Workspace tools | `list_workspace`, `read_workspace_file`, `write_workspace_file`, `diff_workspace_file`, `delete_workspace_file` — writes and deletes require confirmation, and the diff compares against the content a file had when it entered the workspace                     |
| Storage         | Browser localStorage (default) or the **OPFS file system**, switchable at any time; switching copies the current files to the new backend                                                                                                                         |
| Persistence     | “Request persistent storage” calls `navigator.storage.persist()` and the page shows whether it was granted plus used space and quota                                                                                                                              |
| Defaults        | **Off.** Both the agent master switch and the workspace switch start disabled, so a fresh install declares no tools at all                                                                                                                                        |

- Turning the workspace off hides every workspace tool from the model even if the agent master switch is on; a call from history is refused at execution time.
- Nothing here is uploaded. History exports do not include the workspace, so export the archive yourself before clearing browser data.

### 3.26 NanoVM Slim (a WASM shell in the browser)

**Where:** the **NanoVM Slim** entry at the bottom of the sidebar (above “Lab” and “Settings”) opens the terminal; the console lives in Settings → **NanoVM Slim**.

A lightweight POSIX environment running inside the page: a WASM Shell Engine plus a busybox-style command set, with no backend and no real disk — the files live in browser storage.

| Piece                | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine               | The engine chunk is only fetched when a command first runs (or when you open the terminal with “load on first use” on), so the first paint stays small. It instantiates WASM linear memory at the configured size and runs pipeline buffers through it; going over the quota returns `Cannot allocate memory`                                                                                                                                                                                                                                                                                                                           |
| Terminal             | Docks to the right of the chat on desktop (420 px by default, drag to resize; turn “dock on the right” off to float it). On phones it is a bottom panel that fills the space above the keyboard, resizes by dragging and goes fullscreen; tabs, ↑↓ history and Ctrl+C are supported                                                                                                                                                                                                                                                                                                                                                     |
| Switch keyboard      | The keyboard button in the mobile input row opens the system input-method picker (the APK routes it through the native `InputMethodManager`), so you can change keyboards without leaving the terminal. Plain browsers cannot do this and get a shortcut hint instead                                                                                                                                                                                                                                                                                                                                                                   |
| Reset                | A red “Reset” in the desktop header and the mobile toolbar: after a confirmation it clears every file in the VM and restarts the engine (the console in settings can reset too)                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| busybox              | 130 built-in commands: files and system (`ls cat cp mv rm mkdir rmdir touch ln stat chmod du df ps free env export which` …), text (`grep sed awk sort uniq cut tr wc nl rev tac paste find xargs tee` …), bytes and data (`sha512sum strings hexdump xxd od column fold expand unexpand numfmt cmp base32`, a `jq` subset, `zip unzip split shuf join comm`, `basename dirname realpath readlink mktemp nproc timeout`, developer tools `patch bc expr tree fmt time uuid getopt tsort envsubst dotenv sponge`), archives and hashes (`tar gzip gunzip sha256sum md5sum base64 cksum diff`) and network (`curl wget`, subject to CORS) |
| Networking           | `wget` / `curl` / `ping` add `https://` when the scheme is missing; the **APK routes through its built-in proxy** (a local 127.0.0.1 reverse proxy that really issues the request with Android's `HttpURLConnection`, so WebView CORS does not apply), while plain browsers can only reach sites that allow cross-origin requests. Settings → NanoVM Slim → **Network proxy** can switch to direct or take your own proxy prefix (`{url}` placeholder)                                                                                                                                                                                  |
| Virtual network      | There are no sockets in a browser, so `vm serve <port> <command>` registers a service with the **CGI model**: `curl http://127.0.0.1:<port>/` runs the command once (request in env vars, body on stdin, response on stdout in CGI format). `serve <port> [dir]` starts a static site, `vm serve --ws` registers a single-message WebSocket (`wscat`), and Node `http` / `ws` plus Python `nanovm_serve` (Flask and other WSGI apps) sit on this network. No daemons or long connections; large responses are buffered                                                                                                                  |
| On-demand toolchains | Runtimes: Python 3 (Pyodide, ~12 MB), a Node.js-compatible runtime (nothing to download), Lua 5.4 (wasmoon, ~0.4 MB) and SQLite 3 (sql.js, ~1.3 MB); build tools: esbuild (~12 MB), TypeScript (tsc, ~9 MB), Sass (~5.8 MB), Terser (~1.1 MB), Prettier (~2 MB) and GNU make (built in); utilities: Git (built in)                                                                                                                                                                                                                                                                                                                      |
| Package commands     | `vm install python`, `vm uninstall python`, `vm list`, `vm info`, `vm mem`, `vm df`; install progress prints straight into the terminal and the model can call these too                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Console              | Switches (enable, allow the model, load on first use, desktop dock), memory and virtual disk quotas, command timeout, engine status, storage backend and usage, VM image import/export (zip), reset; toolchains are grouped into runtimes / build tools / command-line tools, and each card shows size, state, version and a copyable example command                                                                                                                                                                                                                                                                                   |
| Storage              | The virtual disk lives in OPFS (`chat-demo-nanovm`), falling back to localStorage; the exported zip carries a manifest plus the whole file tree and can be imported on another device                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Agent tools          | `nanovm_shell` (run a command, needs confirmation), `nanovm_ls` (read-only listing) and `nanovm_install` (install a runtime, needs confirmation); **off by default** — with the master switch or “allow the model to call the shell” off, the model cannot see them at all                                                                                                                                                                                                                                                                                                                                                              |
| Defaults             | NanoVM Slim enabled, **model access off**; 128 MB memory, 64 MB disk, 15 s command timeout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

- Commands in the terminal do not touch the network (except `vm install`, `curl` / `wget`, and the chat API itself).
- Chinese comments, UTF-8 file names, multi-line output, pipes and redirections all work; `&` background jobs are not kept (there is no job control).
- Installing Python needs the network once; afterwards it loads from the local cache. Node.js and Git are built in and work offline.

### 3.27 Chat modes (Chat only / Web agent / PTC / Creator)

**Where:** the mode chip left of the chain-of-thought chip in the composer, styled like the model picker, with a four-entry menu.

The mode only decides **which client tools are sent to the model this turn** — an extra restriction on top of the settings switches, never an override: a tool turned off in settings stays off even when the mode allows it.

| Mode          | Tools sent                                                                  | Client tool round trips | Extra behaviour                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Chat only** | Server tools only (read URL / web search); no browser, workspace or VM tool | 4                       | Long-term memory, search poisoning and custom CoT keep working                                                                                              |
| **Web agent** | Browser tools + virtual workspace tools                                     | 8                       | Fetch pages, notifications, clipboard, workspace read/write                                                                                                 |
| **PTC**       | Web agent + NanoVM Slim / WebVM (shell / files / installs)                          | 16                      | Multiple tool calls in one round run **in parallel** and can build on each other                                                                            |
| **Creator**   | Same as PTC                                                                 | 24                      | The model may `vm install python`, write scripts into `/usr/bin` and `chmod +x` them into new commands; VM writes and installs **no longer ask every time** |

- The active mode is described to the model in the system prompt, so it does not keep trying tools it cannot use.
- If the model calls a tool the current mode forbids (for example from history), execution is refused with “the current chat mode does not allow this tool”.
- The default mode is **Web agent**, matching the previous behaviour once tools are enabled; the choice lives in `chat-demo:chat-mode`.
- The menu also warns when the mode cannot take effect yet (“browser tools master switch is off”, “workspace switch is off”, “NanoVM does not allow the model”).

---

### 3.28 In-app update check and Android storage semantics

**Where:** the “Check for updates” card in Settings → **About**; workspace storage status in Settings → **Workspace**.

| Piece             | Behaviour                                                                                                                                                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Update check      | Reads the latest Release of this repository from `api.github.com` and compares it with the version baked into the build; when newer, it offers a download button (the release `.apk` asset when present, otherwise the release page) plus collapsible release notes (first 500 characters) |
| Android hand-off  | Inside the APK it adds “install the APK over the current app” and opens the system browser instead of downloading inside the WebView                                                                                                                                                       |
| Storage semantics | The Android shell injects a `nanovm-app` meta into the page, so the workspace counts as **app storage** (not evicted with site data) and hides the “request persistent storage” button                                                                                                     |
| Quotas            | The Android shell defaults to OPFS with 90% of the quota (up to 2 GB per file, 20,000 files) and migrates old localStorage files on first launch; browsers keep 80% / 64 GB / 256 MB                                                                                                       |

- The check is a single anonymous GET against the GitHub public API — no API key, no other requests; failures are shown verbatim.
- Migration is one-way: after moving to OPFS the localStorage copy is cleared, and only switching back to “browser local storage” writes it again.

---


### 3.29 WebVM (CheerpX)

**Where:** the “WebVM” entry in the sidebar, or the “NanoVM Slim / WebVM” switcher at the top of the terminal panel; the WebVM card under Settings → **Virtual machines**.

**What it is:** the second terminal is not a simulated shell — it runs a real x86 Debian 10 on top of CheerpX, which JIT-compiles x86 into WebAssembly and executes actual Linux binaries in the browser. The root filesystem is an ext2 image streamed from `disks.webvm.io`; changes go into an IndexedDB overlay. The image ships bash, coreutils, gcc / g++, Python 3, Node.js, Ruby, Perl, Lua 5.3 / LuaJIT, make, git, vim, nano, curl, wget and more, so C/C++, Python and Node code runs out of the box.

| Capability        | Behaviour                                                                                                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime           | First open loads CheerpX 1.4.0 from the Leaning CDN (~1 MB) and streams about 2 GB of Debian image blocks; later launches use the IndexedDB overlay and keep disk changes across reloads |
| Alongside NanoVM  | Both instances stay alive. Switching changes only the view — the WASM engine, the CheerpX processes, scrollback and files are untouched. Works in the desktop dock and the mobile sheet |
| Terminal          | xterm.js plus a real PTY: arrows, Tab, Ctrl+C / Ctrl+D, full-screen programs such as vim and top, and IME input all work; the toolbar has Esc / Tab / arrows / keyboard / import / export / environment check |
| Cross-origin      | CheerpX needs SharedArrayBuffer, which needs COOP/COEP. On static hosting the first enable registers `coi-sw.js` and reloads once; Android WebView does not support cross-origin isolation, so the APK points users to Chrome or a desktop browser |
| Images            | Debian 10 (2026-06 image) by default, the 2023 image as a fallback, or a custom `wss://` / `https://` / same-origin ext2 URL; each image gets its own overlay |
| Import            | Files are written to the read-only DataDevice under `/data` and copied into `/home/user/imports`; up to 50 files / 20 MB per batch |
| Export            | Runs `tar czf - -C /home/user . \| base64 -w0` inside the VM; the browser captures it and downloads `webvm-home.tar.gz` (32 MB cap) |
| Model access      | New `webvm_shell` / `webvm_ls` / `webvm_status` tools, in the same group as the NanoVM tools (only PTC / Creator send them); each run asks first, and Creator auto-approves |
| Environment check | “Check environment” in the settings card runs `uname`, `/etc/debian_version` and `command -v` for 24 tools, then prints what exists |
| Privilege escalation | WebVM runs as user by default; a sudo function is preinstalled (it calls the image's setuid `su`, root password `password`), `sudo -i` or the Root toolbar button enters root; root applies only inside the browser VM sandbox |

- **Why model commands do not use `cx.run()`:** a CheerpX Linux has a single console. Starting another process does produce output, but after it exits the interactive bash no longer receives stdin — typing appears dead. WebVM therefore writes model commands and import/export scripts to `/data/agent_xxx.sh` and runs them from the **existing shell** with `timeout N bash /data/...`, framing the output with begin/end markers.
- **Serialisation and timeouts:** model commands run one at a time; the tool timeout is 5 minutes (the first launch waits for image blocks), while a normal command gets 30–60 seconds. The timeout only guarantees the tool returns; a command that already started may still finish.
- **Network:** no network is configured by default (CheerpX networking needs a Tailscale login), so there is no `apt install` inside WebVM; the image already includes common toolchains. Use NanoVM's virtual network when you need HTTP services, or provide a custom image.
- **Licence:** CheerpX is proprietary software from Leaning Technologies; it is free for personal and open-source projects and needs a commercial licence otherwise. The settings card and docs keep the attribution and link.

---


### 3.30 Keyword refusal (ported from DeepChat)

**Where:** Settings → **Model** → the “Keyword refusal” group.

| Setting             | Behaviour                                                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Enable              | Checks the **user input only**; any matching keyword produces a completed refusal reply locally, without an API request                       |
| Keywords            | Newline or comma separated, substring match; an empty list disables matching                                                                  |
| Case sensitive      | When off, English keywords are compared in lowercase; Chinese is unaffected                                                                   |
| Custom message      | Text shown on a match; leave empty for the default `replyRefused` (“Sorry, that's beyond my current scope…”)                                  |

- **The local reply:** `status: 'done'`, `stopReason: 'refusal'`, with the text stored as a template block. There is no streaming caret, and it does not become context or a continuation prefix.
- **No API key needed:** the composer skips `ensureApiKey()` when a keyword matches, so the local refusal is written even without a key; other messages still require one.
- **Works with perturbation:** both the raw input and the transformed `content` are checked, so input perturbation cannot bypass a keyword.
- **Not a security boundary:** it is a local substring match, not semantic moderation; attachments, model output and image text are not inspected.
- Config lives in localStorage: `chat-demo:refusal-enabled` / `chat-demo:refusal-keywords` / `chat-demo:refusal-case-sensitive` / `chat-demo:refusal-message`.

---

### 3.31 Local models (ported from web-llm-chat)

**Where:** Settings → **Local models**, and the “Local models” group at the top of the composer model card.

Ported from [`mlc-ai/web-llm-chat`](https://github.com/mlc-ai/web-llm-chat): its model catalog, WebLLM inference, MLC-LLM API client and recommended sampling parameters are kept, rewritten as standalone services and a settings group for this project's static build.

**In-browser models (WebLLM)**

- The catalog comes from the installed `@mlc-ai/web-llm` `prebuiltAppConfig`, keeping only the models the current version supports (embedding models excluded); family, provider, parameter size, quantization, VRAM needs and recommended sampling values come from the ported `DEFAULT_MODEL_BASES`;
- Inference runs in a Web Worker (`src/services/local/worker.ts`); the main thread only receives progress, so weight downloads, wasm compilation and GPU setup happen in the background;
- “Download” is also “load”: weights and tokenizer go into the browser Cache Storage (`webllm/model`, `webllm/config`, `webllm/wasm`) and survive a page reload; “Use” writes the model into `chat-demo:model` and the chat bar reflects it immediately;
- Model caches can be deleted; switching the cache backend (Cache Storage / IndexedDB) unloads the current model and leaves downloaded weights in the previous backend;
- The context window follows the model recommendation (4K / 8K / …) or can be pinned from 1K to 128K; temperature, Top P, max output tokens, presence / frequency penalties and Qwen3 thinking mode all live in settings, and switching models applies the official recommended values first;
- Auto-load on page open puts the last used in-browser model back into GPU memory after a reload; failures stay silent and are explained in the settings card;
- "Restore defaults" also resets local model preferences (cache backend, context window, sampling, MLC endpoint, auto-load) and unloads the resident model; downloaded weights are kept and can be selected again from the catalog.

**MLC-LLM API**

- Enter the address of a self-hosted `mlc_llm serve` instance (default `http://127.0.0.1:8000`); “Connect” reads `GET /v1/models`, and selecting a model streams from `POST /v1/chat/completions`;
- It shares the same message pipeline as in-browser models: generation is wrapped into the same `MessageStreamEvent` stream as the cloud API, so streaming rendering, stop, statistics and Markdown all behave identically;
- No WebGPU is needed, which suits phones and the APK; attachments are text-only here as well.

**Bundle import / export**

- Export writes `.mlcmodel`: file bytes followed by a footer JSON and its length; the footer records each file's URL, cache scope, offset and size. With File System Access support the bundle streams straight to disk, otherwise it falls back to a Blob download;
- Import slices the file by offset and writes each segment back into Cache Storage, so multi-GB weights never have to fit in memory; the cache is verified right after import and the model appears in the chat bar;
- Only the Cache Storage backend is supported; with IndexedDB the buttons are disabled with an explanation.

**Measured (2026-11, Intel Arc B390 / Chrome + WebGPU)**

- The catalog holds 161 chat models; downloading and loading `Qwen2.5-0.5B-Instruct-q4f16_1-MLC` (277 MB of weights plus a 5.7 MB wasm) took 57 s, moving from "Preparing the model…" to "Resident in GPU memory";
- "1+1 equals?" answered "2" in about 2 s; a three-sentence self-introduction produced 64 output tokens in about 3 s including prefill (~21 tok/s);
- Exporting the `.mlcmodel` bundle wrote 277.4 MB across 12 files covering all three cache scopes in about 1 s; importing it into a brand-new browser profile immediately showed "Downloaded" and answered "9" with no network attached, only local requests and zero `api.deepseek.com` calls;
- Usage accounting: one Qwen2.5-0.5B turn used 192 input / 64 output tokens with `billed 0` and `cost 0`.

**Local model enhancements (2.7.5)**

- **Auto memory**: Settings → Memory gains an extraction-model selector — follow the current model, force the Flash API, or force a local model. By default cloud chats use Flash and local chats use the local engine; cloud chats can also use the last selected local model, and local chats no longer have to call Flash. Local extraction works without an API key;
- **Thinking merge**: the local model thinking switch is now the composer's Deep thinking control — level 0 is off and levels 1–4 enable thinking for Qwen3; WebLLM receives `enable_thinking` and the MLC-LLM API forwards the same field when the server supports it;
- **Web search (experimental)**: with Smart search on and an API key configured, a DeepSeek server-side pre-pass fetches search highlights and sources, injects them into the system prompt, then the local model answers; without a key the search is skipped with a toast;
- **Text attachments (experimental)**: local models bypass the Files API; on send the page reads txt / md / csv / json / code attachments as plain text (8K per file, 24K total) into the system prompt; images and binary files are skipped with a notice;
- **Chat-only mode**: Agent / PTC / Creator are disabled while a local model is selected, so tools the model cannot run are never sent.

**Differences from cloud models**

- Local models send no client tools (Agent / PTC / Creator disabled); search is a pre-generation server-side pre-pass rather than a model tool call;
- There is no server-side refusal verdict: `stop_reason` is mapped from finish_reason (`length` → `max_tokens`, `content_filter` → `refusal`);
- Usage comes from the engine's prompt / completion tokens, costs zero, and the daily token quota only counts cloud models through the new `billedTokens` field.

---

### 3.32 Merging upstream chat-demo 0.1.3

Upstream 0.1.3 contains one attachment safety fix (`b53b77f`): before reusing a Files API image `file_id`, check the local original against the 4096 px long edge; oversized images are resized on re-upload, and stale oversized ids in old sessions are cleared and re-uploaded.

How it was merged without breaking this fork's attachment pipeline:

- New `src/utils/resizeUploadImage.ts`: decode the image, scale the long edge to 4096 px, keep JPEG / WebP, otherwise encode PNG;
- `uploadFile` resizes only images (`purpose === null`); documents and text attachments are untouched;
- `FileAttachment` gains `imageSizeChecked`, set for successfully uploaded draft images;
- `prepareFiles` calls `checkImageFileIds` before re-uploading, clears oversized stale ids and writes them back to the session, then lets the existing upload path run; the fork's poisoning fingerprints, attachment import/export and local-model attachment handling are preserved.

### 3.33 Features ported from Remember (2.7.5)

Based on [luomiluomi/Remember](https://github.com/luomiluomi/Remember) (MIT), rewritten for this fork's zustand + IndexedDB architecture rather than copying its Flutter / web styling:

- **Characters**: `src/services/companion.ts` stores role cards (name, gender, persona prompt, avatar, auto memory); manage them under Settings → Characters, switch via the composer chip, and sessions record a `roleId`; the persona and user salutation are injected into the system prompt while the default DeepSeek role keeps the native style;
- **My profile**: name and avatar in general settings, device-only; the name is injected as the user salutation;
- **Compression threshold**: Settings → Model gains a threshold selector — follow context pressure, or 32K / 64K / 128K / 256K / 512K / 800K; auto-compress triggers at that token count while keeping the existing round-count guards;
- **Account & usage**: Settings → Account & usage queries the DeepSeek balance (`/user/balance`) and shows today's tokens / cost, last-30-day tokens / cost / requests, searches, parsed pages and voice usage, reading the same daily usage and ledger as Statistics, with a shortcut to the Statistics tab;
- **Not ported**: app icon and name, appearance and colour schemes, chat font size and other cosmetic options; characters and profile use `chat-demo:roles`, `chat-demo:active-role` and `chat-demo:profile-*`.

> Character, profile, compression-threshold and account/usage interactions are inspired by Remember — with thanks.

### 3.34 Multiple system-prompt and chain-of-thought presets (2.7.5)

**Where:** Settings → Jailbreak (system prompt presets) and Settings → Chain of thought (CoT presets).

- **Save several variants**: each preset has a name and body, up to 30; New saves the current editor content, Clone duplicates the active preset and names it "copy";
- **One-click switch**: clicking a preset chip writes its content back to `settings.systemPrompt` / `settings.customCot`, taking effect on the next request; system prompts also offer "Auto-composed" to disable the custom prompt;
- **Edits sync**: editing the body while a preset is active updates that preset; rename and delete live in the bar, and deleting the active preset clears the current content;
- **Migration**: the first time settings open, existing custom prompt and CoT are each wrapped in a preset so nothing is lost;
- **Restore defaults** clears the preset library too;
- **Storage**: `chat-demo:system-prompt-presets`, `chat-demo:cot-presets` and two active ids stay on this device and are not part of history exports.

### 3.35 NanoVM single-file import (2.7.6)

**Where:** Settings → Virtual machines → "Import a single file", and the `nanovm_import` agent tool.

- **User import**: pick any single file from this device (zip / images / binaries) or from the workspace list; the target directory defaults to `/home/user` (or `/tmp`); same names are renamed to `name-2.ext` unless "Overwrite same name" is on;
- **Direct write**: files are no longer base64-encoded into shell commands. The page reads the `File` / workspace bytes and calls `vmFs.write()` then `persist()`, so a 46 MB file needs no dozens of command round trips;
- **Auto-grow**: the default disk is 64 MB with a 32 MB per-file cap. Before writing, the disk quota is raised to fit the file plus current usage (up to 2048 MB, hard per-file cap 256 MB), and the toast reports the new size;
- **Agent tool**: `nanovm_import` accepts `workspace_path`, or `content` with `encoding=text/base64`; `target` can be a directory or full path and `overwrite` controls replacement; like shell / install it asks for confirmation (auto-approved in Creator mode);
- **Visibility**: writes call `vmFs.emit()` and persist immediately, so `ls` / `wc -c` show the file at once and the usage bar refreshes.

### 3.36 NanoVM toolchain: PyBot (2.7.6)

**Where:** Settings → Virtual machines → toolchains → PyBot, or `vm install pybot` in the terminal; requires Python first.

- **Source**: a bundled snapshot of [huggingface/pybot](https://github.com/huggingface/pybot) (bot source commit `24cbc04`, Apache-2.0) packed as `public/pybot.zip` (~13 MB) and unpacked offline into `/opt/pybot`, so no network is needed at install time;
- **Contents**: 528 Python files, roughly 640k lines of rules, no weights and no third-party dependencies;
- **Interactive mode**: run `pybot` / `pybot -i` (or with `-v`) directly in the terminal for a continuous chat; the prompt becomes `user>`. `/reset` clears the context, `/help` lists commands and `/exit` returns to the shell. The session stays in memory instead of reloading each turn;
- **One-shot mode**: `pybot -p "question"` for one reply, `echo "question" | pybot` for line-by-line piping, `-v` for the module and timing, `--version` for the snapshot commit;
- **How it runs**: normal `python3` sync is capped at 16 MB, while PyBot raises the cap to 64 MB, syncs `/opt/pybot` into Pyodide and runs `pybot.py`; installation grows the virtual disk to about 83 MB automatically;
- **Measured**: Python install ~23 s (12 MB Pyodide), PyBot unpack ~3 s; interactive startup is about **6–8 s** and each turn takes 2–5 s. After “my name is Sam”, asking “what is my name?” answers “You're Sam.”; `/reset` then answers “I don't know it yet”. One-shot and piped modes work as well.

### 3.37 Settings regroup, memory notice, avatar crop and Android composer (2.7.7)

**Reference:** the memory-update notice, composer "+" tray, avatar crop dialog and sidebar motion of [DeepChat](https://github.com/xiaohuangbo/DeepChat).

- **Settings regrouped**: the old Prompt and Advanced pages become one Jailbreak page — unrestricted mode, prompt presets, auto jailbreak, Chinese jailbreak prompts, per-round injection, thinking-as-body, anti-retraction, skip safety check, continue refused replies, input obfuscation, AutoTune, output shaping, the custom system prompt and its full preview now live together; attachment poisoning moves into Attachments and no longer has its own nav entry;
- **Memory-update notice**: when auto-extraction adds, replaces or forgets a long-term memory, a toast shows what changed (trimmed to 60 characters); Settings → Memory gains "Show a toast when memory updates", on by default, off means silent saving;
- **Circular avatar crop**: My profile and character avatars share a new crop dialog — drag to pan, slider to zoom (1–4×), everything outside a circular hole is dimmed, and the result is a 384×384 JPEG; square originals are no longer stuffed into a round avatar slot;
- **Android composer**: inside the APK the paperclip becomes "+", expanding a camera / photos / files tray below the composer with expand and icon-rotation animations; desktop web and mobile browsers keep the paperclip. The APK camera uses the system `ACTION_IMAGE_CAPTURE` into an app-cache content:// URI and returns it to WebView, so no storage permission is needed;
- **Sidebar motion**: the mobile drawer is ported from DeepChat — the sidebar sits under the main view, which slides right to reveal it, with horizontal dragging from the middle or edge and velocity/distance thresholds; the corner radius and shadow follow the drag. On desktop the expanded sidebar slides in slightly and the collapsed button group fades down;
- **Version**: `2.7.7` / versionCode 277, the APK is signed with `xiaohuangbo.jks`.

### 3.38 DeepSeek V4 Pro request fix (2.7.8)

**Problem:** after selecting `deepseek-v4-pro`, sending a message returned:

```text
The server-side tool calls (deepseek_web_search, deepseek_read_url) and the title generation feature are unavailable for model deepseek-v4-pro. Please use deepseek-flash instead.
```

While fixing it we found that V4 Pro also rejects the `latest_reminder` role with `The latest_reminder message is unavailable for model deepseek-v4-pro`.

**Cause:** the request builder attached the server-side read-link / web-search tools, `title: { enabled: true }` and `latest_reminder` messages to every cloud model, but V4 Pro does not implement those Anthropic extensions.

**Fix:**

- **Capability checks**: `supportsServerTools()` / `supportsServerTitle()` mark V4 Pro so `deepseek_web_search`, `deepseek_read_url` and `title` are never sent to it;
- **Reminder folding**: for V4 Pro the date / location snapshot and compression summary are folded into the leading `system` prompt, and historical `latest_reminder` messages are omitted from the request; Flash behaviour is unchanged;
- **Title fallback**: V4 Pro no longer registers as a title request, so usage accounting and long-term memory extraction are not skipped; new sessions take the first 24 characters of the first question as their title;
- **Search toggle**: under V4 Pro the "Search" toggle is dimmed and explains that Flash is required; Settings → Model now spells out that V4 Pro lacks server-side search, link reading, cloud titles and image input;
- **Verified**: with a real API key, normal replies, two consecutive turns and long-term memory extraction all complete without errors; request bodies contain no server tools, `title` or `latest_reminder`, while client tools remain available;
- **Version**: `2.7.8` / versionCode 278.

> V4 Pro's `input_modalities` is `text` only: the API accepts image blocks but the model cannot see them. Switch to DeepSeek Flash for images, web search or cloud titles.

[← 返回 README](../../README.md) · [全部文档](README.md)

### 3.39 Unkernel Linux and mobile WebVM input fix (2.7.9)

**Mobile WebVM drift.** When the soft keyboard opened, Chromium scrolled the page to bring xterm's hidden textarea into view; the fixed bottom sheet moved with it and the terminal appeared to drift. `WebVmTerminal` now focuses the textarea with `preventScroll`, resets the page scroll on the next frame and again after 120 ms, and does the same on a native textarea focus. Desktop behaviour is unchanged.

**Unkernel Linux.** A third VM, embedded from the upstream [unkernel](https://github.com/pithings/unkernel) page (MIT / GPL-2.0) under `public/unkernel/`, runs a real Linux 7.x kernel compiled to WebAssembly with an Alpine 3.24 aarch64 user space. The page is served same-origin in a full-screen iframe, so the host can reach its `window.KW.vm` handle. It exposes the complete upstream page: interactive terminal and windows, `apk`, networking over a Wisp proxy, Web Audio sound, framebuffer/evdev display, persistent IndexedDB disk, file import/export and the upstream settings/options UI.

- The app's Chinese **Settings → Unkernel Linux** section controls the iframe URL: enabled, Agent permission, memory, command timeout, network, sound, display, persistent data, Worker mode, CPU count and a custom Wisp endpoint.
- Networking now defaults to public Wisp proxies (`wss://anura.pro/` and `wss://wisp.mercurywork.shop/`, raced), because the upstream default accepts only localhost; a custom `wss://` endpoint can still be set in Settings.
- The page UI is fully localized to Chinese: status line, System / Guest / Environment / Kernel log / Errors / Keys panels, Options, About, launcher, preview, display controls, confirmations and shortcut help are Chinese; kernel output in the terminal is left untouched.
- The settings section gains a Files area: drop or pick local files to import into the guest (default `/mnt/workspace`, binary safe, overwrite toggle, batch progress), download guest files to the device, pack directories as `.tar.gz`, save exports to the chat workspace, and a Restart VM button.
- The chat workspace is exposed as a 9p file system at `/mnt/workspace` through a small adapter over `src/services/workspace/store.ts`; guest reads and writes are synchronized both ways.
- Ten Agent tools now join the existing VM tools: `unkernel_shell`, `unkernel_ls`, `unkernel_read_file`, `unkernel_write_file`, `unkernel_transfer` (workspace transfer), `unkernel_python`, `unkernel_info`, `unkernel_open`, `unkernel_restart` and `unkernel_status`. They open the iframe on first use, wait for the kernel, and run through `vm.exec()` without disturbing the interactive terminal.
- Both images are bundled: Alpine 3.24 (3.9 MiB) and Debian 13.7 (70 MiB); Settings and the page Options can switch between them. Debian ships glibc / apt for Docker and Node; with DSH go's 24 MiB static binary the APK grows to about 112 MB.
- Multi-CPU (SMP) is selectable from 1 to 4 CPUs; more than one needs cross-origin isolation, which the desktop static build enables once and reloads into Unkernel. Android WebView does not support it, so one CPU only.
- The former **DSH + dsh-TUI** demo is replaced by **DSH go**, a pure-Go build of DeepSeek Harness from `go-deepseek`: a 24 MiB static aarch64 binary that the page verifies by SHA-256 and pushes into the guest, with no Node.js, pnpm or 600 MB runtime. Its terminal is a Chinese REPL (`/help`, `/new`, `/session`, `/exit`) with a working `bash` tool (file tools stay fenced to the working directory; system facts go through bash); the first run asks for an API key and saves it to `~/.dsh-go/api-key`, and sessions live under `~/.dsh-go/sessions`.
- Settings gains a **data disk** size (8 / 16 / 32 GiB, default 8 GiB): the disk is sparse, so a larger size costs nothing up front; after a restart the page installs `resize2fs` (Debian `e2fsprogs`, Alpine `e2fsprogs-extra`) and grows ext4 in place, keeping existing data (grow only). The first growth takes about 30 s and needs network. The same row gains **Reset data disk**: after confirmation the iframe is unloaded, `kwdisk:kwdata-*` and `kwsnap:session-*` are deleted, and the next boot creates an empty disk from the template; the chosen size stays.
- NanoVM gains a built-in `fastfetch` command and WebVM's bash gets a `fastfetch` function showing OS, kernel, uptime, shell, memory and disk. The kernel (UP + SMP wasm, ~18 MiB) and the page assets are copied by rspack into `dist/unkernel/`; the Android asset server now answers HTTP Range requests, which unkernel uses to read the read-only image lazily.
- Requires JSPI (Chrome / Edge 137+, Firefox 153+, Safari 27+). Android WebView shows a boot error when JSPI is missing.

**Files:** `src/components/unkernel/`, `src/services/unkernel/`, `src/services/agent/unkernelTools.ts`, `public/unkernel/`, `rspack.config.ts`, `android/src/.../LocalServer.java`.

### 3.40 Large text attachments and import progress (2.7.10)

**The problem.** Plain-text attachments (txt / md / csv / json / code) are uploaded as documents, and the server counts the whole file as input tokens for that turn. Once a file is large enough (measured: 188 KB of English ≈ 44k tokens, 1.23 MB ≈ 290k, 4.87 MB ≈ 1.2M) it overruns the window: `This model's maximum context length is 1048576 tokens. However, you requested 1147064 tokens ...` — the "token too large" error users reported. Both Flash and V4 Pro declare 1,048,576 tokens of context and happily parsed the 300k-token document, so the failure is one file filling the window, not the file format.

**Settings → Attachments → large text attachments.** A new master switch makes the client decide locally at pick time through `src/services/attachmentLargeText.ts`: only plain-text files whose estimated tokens exceed 32768 are handled (CJK counts 1 token per character, everything else 4 characters per token — the same rule as the session statistics).

- **Split mode (default)**: split on line boundaries so each part stays under 32768 tokens (1024 tokens of headroom for the part header); over-long single lines are hard-split by binary search over characters. Parts are named `name.partN.ext` and start with `【附件分片 n/N：name】` so the model knows they belong together. All parts upload and send as separate attachments; measured with 8 parts (223k tokens total) in a single message, the request succeeded.
- **Experimental 1M context**: no split and no upload — the attachment stays in IndexedDB, `prepareFiles` reads the text into the request copy and `reply.ts` prepends it to the turn as a text block, consuming the model 1M context directly. Files above 1M tokens are refused at pick time with a hint to use split mode. The text is cached per attachment id (last 4), so later turns do not re-read large files.
- Split parts still obey the per-session file limit; excess parts are truncated with a toast. Attachments in the experimental mode show "In the 1M context" on the card instead of an upload state.

**Settings → Data → Import chat history progress bar.** `readArchive` learns the non-directory entry count from the central directory and reports after each consumed entry; `importArchive` adds the number of sessions written to staging and `backup.importHistory` forwards it to Settings. While importing, the status line shows the percentage above a 6 px bar with "Processed x / y entries · z chats imported"; the format check shows "Checking the file…", and the existing success/failure messages are unchanged.

**Files:** `src/services/attachmentLargeText.ts`, `src/services/chat/drafts.ts`, `src/services/chat/store.ts`, `src/services/chat/reply.ts`, `src/services/chat/types.ts`, `src/components/settings/SettingsDialog.tsx`, `src/components/files/FileCard.tsx`, `src/components/chatInput/DraftAttachments.tsx`, `src/components/chatInput/ChatInput.tsx`, `src/services/chat/history/{zipReader,importArchive}.ts`, `src/services/chat/backup.ts`.

### 3.41 The real cause of the attachment "token too large" error (2.7.11)

**Symptom.** After 2.7.10 split a 326 KB txt into four parts (96+96+96+34 KB), the request still failed:

```text
user input too long, 69942 tokens exceeds max 32768 tokens (request_id: …)
```

**Diagnosis.** A local logging proxy captured the exact request the app sends; removing fields one at a time and replaying gave:

| Request fields | Result |
| --- | --- |
| Original (tools + safety_check + title) | 400 `user input too long, 60753 tokens exceeds max 32768 tokens` |
| Without title | still 400 |
| Without safety_check | still 400 |
| Without tools | still 400 |
| Without title + safety_check (tools kept) | passes |
| Without all three | passes, `input_tokens` 64k, document text read correctly |
| Only tools / only safety_check / only title | each alone triggers the 32768 cap |
| Only thinking / temperature / top_p / max_tokens | no effect |

In other words: **whenever a request carries any of the DeepSeek extension fields `tools`, `safety_check` or `title`, the server caps "user input" (text plus parsed attachments) at 32768 tokens; a plain Anthropic-compatible request without them can use the full 1M context.** The same 60k-token body sent as plain text is rejected too, so neither the file format nor the part count matters. RikkaHub can read the same txt because it converts documents to prompt text and sends none of those DeepSeek fields.

**Fix.** Before assembling the request, `streamReply` estimates user input with `estimateUserInputTokens()` (history and question text plus attachments at 4 bytes per token). Above 32768 tokens it:

- stops sending `tools`, `safety_check` and `title`, so the request falls back to the plain Anthropic-compatible path and attachments can use the full 1M context;
- removes the turn's controller from `titleRequests`, so the turn's usage is still recorded instead of being treated as a title request, and titles the chat with the first 24 characters of the question;
- shows a toast the first time it happens, explaining that server tools, the safety check and the title request were dropped;
- catches a server `user input too long` 400 (when the estimate was too small) and retries once without those fields, only surfacing the original error if the retry fails too.

Small inputs are unaffected: below the threshold the request still carries the safety check, server tools and title request.

**Files:** `src/services/chat/store.ts`, `src/services/api/types.ts` (`tools` is now optional), `src/i18n/{zh,en}.ts`.

### 3.42 Non-Latin memory retrieval and tag graph expansion (2.7.12)

**Problem.** After 2.7.10, memory-graph retrieval never matched Russian (Cyrillic) or other non-Latin text: typing a word that appears verbatim in a node's title, content and tags still showed `query tokens 0`, `top score 0.00` and zero injected memories in Settings → Memory → Search debug.

**Cause.** `tokenizeMemory()` only recognised two scripts:

```ts
const words = lower.match(/[a-z0-9_.-]{2,}/g)
const runs = lower.match(/[\u4e00-\u9fff]+/g)
```

Latin went through the first pattern and Han through the second; everything else (Cyrillic, Greek, Arabic, Devanagari, kana, …) matched neither and was dropped, so both the query and the index produced zero tokens and nothing could ever match.

**Fix.** Tokenisation now uses Unicode rules:

- Han keeps the single-character plus bigram rules so Chinese recall is unchanged;
- every other script is kept word-wise with `[\p{L}\p{N}]+(?:[_.'’-][\p{L}\p{N}]+)*/u`;
- input is NFKC-normalised and lower-cased first, so full-width forms and input-method differences no longer break matching;
- Han runs are blanked before word matching so a character is not counted twice;
- the English / Chinese stop-word lists still apply.

With the fix, `Москва столица` yields `['москва', 'столица']`, one keyword match and a non-zero score; Chinese behaviour is unchanged.

**Tag linking & graph expansion (new switch).** Settings → Memory → "Tag linking & graph expansion", off by default:

- when on, nodes sharing tags are linked automatically on add/update with `type: 'tag'`, weight `0.2 + shared / larger tag set × 0.6` (capped at 0.9), at most 3 links per node so a large tag cluster cannot blow up the edge count;
- search keeps the vector-edge expansion and adds dynamic tag expansion: seed nodes pass a share of their score to nodes sharing tags, so neighbours added later by tag edits or archive imports are still pulled in;
- when off, `type: 'tag'` edges are ignored during expansion and retrieval behaves exactly as before;
- search debug adds a tag-expanded counter, and the graph shows the tag-derived edges.

**Files:** `src/services/chat/memoryBank.ts`, `src/services/settings.ts`, `src/services/chat/savedMemory.ts`, `src/components/settings/MemorySettings.tsx`, `src/i18n/{zh,en}.ts`.

### 3.43 Upstream import performance and an in-app docs page (2.7.13)

**Following upstream.** Merged [5aaa34b](https://github.com/deepseek-ai/chat-demo/commit/5aaa34be44e3b42b8c34420f28de3294e754da6a) / [c9e1f33](https://github.com/deepseek-ai/chat-demo/commit/c9e1f33da981f8a236a2b899ebd374689cfa108d) (`perf: streamline history archive imports`) on top of this fork's existing import progress bar:

- `zipReader.ts`: a 512 KiB read-window cache (`WeakMap<File, …>`) and a cached central directory; `readBytes` serves small reads from the window and only tops up the tail when crossing it; the data-descriptor check moved into `checkDataDescriptor()` and runs after the entry body is read; `readEntry()` accepts a `detectType` callback so image types are detected while streaming instead of reading the whole Blob and slicing it.
- `db.ts`: `addStagingSession` became batched `addStagingSessions`; `updateStagingFileTypes` takes the affected session ids, reads them by id and only writes back changed records instead of scanning the whole store; empty batches return early.
- `importArchive.ts`: sessions are flushed in batches of 32 / 2 MiB and images in batches of 16 / 4 MiB; `readJson` decodes UTF-8 incrementally from the entry stream; `fileSessions` (attachment id → referencing sessions) means MIME backfill only touches sessions that reference recognised images; the progress callback (entries processed / total, chats imported) is unchanged.
- Measured: a 3000-chat, 3002-entry archive imports in about a second and the progress bar runs 0% → 100%; a 400-chat archive also passes; random bytes and truncated ZIPs are still rejected with `BackupError`.

**The Docs page.** A new sidebar entry above NanoVM Slim (book icon) that fills the chat area like the lab:

- Two language versions in `src/components/docs/docsContent.ts`, 24 sections: overview, settings map, chats and branches, roles and profile, workspace, voice, chat modes, composer and thinking depth, models and sampling, keyword refusal, jailbreak, web search and poisoning, attachments and large text, long-term and graph memory, virtual machines, local models, agent tools and the lab, stats and billing, data management, privacy, web / mobile / APK differences, known limits, FAQ and a glossary.
- A fixed table of contents on the left (collapsible on narrow screens) that highlights the current section while scrolling, and a `#` anchor next to every heading.
- Mobile / APK: the TOC becomes a full-width 44 px toggle (expands to 46vh), the article is single-column, tables keep their column widths and scroll sideways, `#` anchors are hidden on touch devices, and an “↑ Contents” button appears after the first screen; `env(safe-area-inset-bottom)` keeps it clear of the gesture bar. Measured at 390 px with no horizontal overflow.
- Inline links support `[text](#section)` and `[text](https://…)`: in-page links scroll smoothly, external links open in a new tab, all in the brand blue (`--dsw-alias-brand-text`) for a wiki-like feel.
- Four block types (paragraph, list, table, note); tables cover jailbreak switches, mode capabilities, memory parameters, VM comparison and the glossary.

**Files:** `src/services/chat/history/{zipReader,importArchive}.ts`, `src/services/chat/db.ts`, `src/components/docs/`, `src/services/docs/docsStore.ts`, `src/components/sider/Sider.tsx`, `src/app/App.tsx`, `src/components/base/icons.tsx`, i18n.

### 3.44 Memory missing on the first message of a new chat (2.7.14)

**Problem.** In a brand-new chat the first message never reached memory: `Last injected` could show a hit, yet the model knew nothing from the memory graph and even went looking through the workspace.

**Cause.** The first reply of a new chat also asks the server for a title: `streamReply` adds the turn's controller to `titleRequests` when `serverTitle && !session.title`. When assembling system, the code did:

```ts
const memoryContext = titleRequests.has(controller)
  ? ''
  : [savedMemoryEnabled ? formatSavedMemories() : '', memoryBankEnabled ? formatMemoryBankContext(...) : '']
      .filter(Boolean)
      .join('\n\n')
```

The intent was "a title request does not need memory", but the title and the real answer share one request, so the whole first turn skipped both saved memories and graph retrieval. From the second message on, a title exists and memory worked again — hence "the first message never has memory".

**Fix.** Removed the `titleRequests` gate so memory is retrieved and injected every turn:

- the first turn now calls `formatSavedMemories()` and `formatMemoryBankContext()` and puts the result into system;
- `useMemorySearchStats` updates on the first turn too, so `Last injected` matches what was really sent;
- the injected block now says these are facts the user confirmed and must be used directly, instead of "cite naturally when useful", which reduces "I do not know" replies despite memory being present.

**Verification.** Reproduced with a real key:

| Case | Before | After |
| --- | --- | --- |
| `system` of a new chat's first request | persona and mode note only | includes "Here are relevant memories retrieved from the user’s memory graph…" and the matched node |
| First question "Какой мой любимый цвет?" (node: бирюзовый) | said it did not know | answered "бирюзовый (teal)" |
| Hit statistics | not updated on the first turn | updated on the first turn |

**Files:** `src/services/chat/store.ts`, `src/i18n/{zh,en}.ts`, `src/components/docs/docsContent.ts`.

### 3.45 Documenting the parameters and the token economy (2.7.14)

**Why.** The docs only had a default-values table under "Models and sampling"; they never explained what temperature or top_p actually do, nor how tokens, cache and compression affect cost.

**Two new sections (bilingual; docs grows from 24 to 26 sections).**

- **Decoding and sampling**: starts from "the model scores every token and the sampler picks one", then explains:
  - temperature: divide by T before softmax, T<1 sharper / T>1 flatter, 0 close to greedy, thinking mode pinned to 1 by the server, plus suggested ranges and reasons for facts / chat / creative / above 1.5;
  - top_p: cumulative-probability nucleus, how it differs from temperature (reshaping vs cutting the tail), adjusting only one, what to tweak first when repetition appears, 0.85–0.95 for strict formats;
  - max_tokens: includes thinking tokens, empty means server default, range 1–65536, stop_reason=max_tokens when it is reached;
  - thinking depth: 0–4 mapped to reasoning_effort low/medium/high/max and budget_tokens 1024/4096/12000/32000, plus the automatic fallback when the server rejects them;
  - frequency / presence / repetition penalties: AutoTune computes them, but the Anthropic-compatible endpoint does not accept them, so only temperature and top_p are sent;
  - streaming and a preset cheat sheet (code / chat / creative / JSON / unsure).
- **Tokens, context, cache and compression**: token estimation (about one token per Chinese character, one per four English characters, digits and code split finer), the 1M window and the 32768 extension-field limit, prefix cache and hit prices (Flash 0.02/1, Pro 0.15/4.5), auto compression at 80% with 64k headroom, peak / off-peak billing and estimate caveats.

**Implementation.** The renderer gained an `h3` block (`DocsView.tsx` and a `.subheading` style) so parameters can be expanded individually; the glossary grew from 15 to 28 entries (logits, greedy decoding, nucleus sampling, stop_reason, SSE, prefix cache, context window, input/output tokens, hash vector, cosine similarity, relevance threshold, retrieval weights and more); the models table links to the new decoding section.

**Verified.** TOC grows from 24 to 26 items; no horizontal overflow on desktop or a 390px viewport; the temperature / top_p subheadings, preset table and glossary render correctly; `pnpm type`, `pnpm lint` and `pnpm build` pass.

### 3.46 Merging upstream chat-demo 0.1.4 (2.7.15)

Upstream 0.1.4 (`cdf9617`) contains four changes since 0.1.3: `5aaa34b` / `c9e1f33` (import performance, already merged in 2.7.13), `ea0d208` (import progress), `5477ea6` (attachments imported with their chats), `6da0786` (older-browser support) and `cdf9617` (release). This merge ports the latter two and switches our progress bar to upstream's per-chat accounting.

**1. Attachments imported with their chats (`5477ea6`).** The old implementation required images to appear after `chat_session_index.json`: it read every session first and all images afterwards. The new one enumerates the archive into `filesBySession` (`chat_sessions/<id>_files/` belongs to that session) and reads a session's files as soon as its JSON is processed:

- `readArchive` no longer requires consuming the current entry before advancing; each `stream` locates and verifies its entry when iterated. `ArchiveEntry` gains `offset`, used to deduplicate the same image across sessions (the physically earliest copy wins).
- The read cache goes from one window to two: session JSON and its attachments usually sit in different regions, so each gets a window to avoid repeated `slice` calls.
- Trailing attachment entries are only checked for ownership, not re-read; `flushSessions` flushes images first so attachments land together with their chat.

**2. Import progress by chat (`ea0d208`).** The UI stays the 2.7.10 progress bar, but the data now comes from upstream's shape:

```ts
export type ImportProgress = { done: number; total: number }
onProgress?.({ done: 0, total: totalSessions })
```

- The total is known after the first enumeration pass; until then the UI shows "Checking the file…".
- Each session batch reports `processed x / y chats`, never exceeding the total.
- A final `y / y` callback drives the bar to 100%.

**3. Older-browser support (`6da0786`).**

- New `src/utils/abort.ts`: `getAbortReason()` falls back to `DOMException(AbortError)` when `AbortSignal.reason` is missing and `throwIfAborted()` checks `aborted` itself; `attachments.ts`, `store.ts` and `resizeUploadImage.ts` use them.
- `toSorted` / `toReversed` replaced with `[...arr].sort()` / `[...arr].reverse()` (`toLocal.ts`, `NanoVMConsole.tsx`, `store.ts`).
- `100dvh` falls back to `100vh` under `@supports not (height: 100dvh)` (`App.module.css`, `ChatInput.module.css`), and the delete confirmation in `Settings.module.css` gets a two-line `max-height` fallback.

**Verification.**

| Case | Result |
| --- | --- |
| 400-chat archive | passes, "processed 400 / 400 chats" |
| 3000-chat archive | passes, 1504 / 3000 → 3000 / 3000 |
| Archive with one PNG placed after the index | passes; the chat imports and `files` holds a 70-byte `image/png` with MIME backfilled |
| Random bytes / truncated ZIP | still rejected (`BackupError`) |
| Legacy-engine build | `toSorted` / `AbortSignal.reason` no longer in the bundle; build passes |

**Files:** `src/services/chat/history/{zipReader,importArchive}.ts`, `src/services/chat/backup.ts`, `src/components/settings/SettingsDialog.tsx`, `src/i18n/{zh,en}.ts`, `src/utils/{abort,resizeUploadImage}.ts`, `src/services/{attachments,chat/store}.ts`, `src/services/chat/history/toLocal.ts`, `src/components/nanovm/NanoVMConsole.tsx`, `src/app/App.module.css`, `src/components/chatInput/ChatInput.module.css`, `src/components/settings/Settings.module.css`.


**4. The GenUI tool (added in the same version).** Settings → Browser tools gains "GenUI" (`show_genui`):

- The model sends a JSON spec `{"title":"…","blocks":[…]}` with text / heading / divider / stat / progress / table / chart / list / keyValue / callout / card / grid blocks;
- The client renders it with whitelisted React components: tables sort by clicking a header, line and bar charts use inline SVG, no arbitrary HTML and no iframe;
- Syntax and the project icon are ported from [dsh-genui](https://github.com/omdsh-dev/dsh-genui) (MIT); the icon appears on the tool row and the card title, and the credit is appended to the in-app changelog credits (after unkernel / go-deepseek) and 11-license;
- The parser in `src/services/agent/genui.ts` limits text length, nesting, rows and series; bad blocks are dropped individually and unknown types ignored. Unit tests cover a valid spec, empty blocks, malformed JSON and unknown blocks;
- Verified end to end: the model actually called `show_genui`, the stored `toolCalls[0]` finished with an artifact of kind `genui`, the reply rendered "本月概览 / ¥128,430 / table / bar chart", and the settings row shows the GenUI icon.

### 3.47 Custom prompt-injection tool (2.7.16)

Settings → Browser tools gains a custom prompt-injection tool: the answer body becomes the argument of a client tool call, and the client restores it as plain text once the reply arrives. The tool performs nothing; it only changes the channel the model's answer travels through.

**1. Configuration (`src/services/agent/customInjection.ts`).** You fill in the tool name, description, argument name and argument description; the description must state that the answer body goes into that argument:

```ts
type CustomInjectionConfig = {
  name: string            // tool name sent to the API, e.g. emit_answer
  description: string     // what the model reads
  paramName: string       // argument carrying the body, content by default
  paramDescription: string
  forceToolChoice: boolean
  assistantRule: 'off' | 'generated' | 'all'
  userRule: 'off' | 'paired' | 'marked'
  marker: string          // prefix marker for userRule=marked
}
```

- `sanitizeToolName` / `normalizeCustomInjection`: invalid characters become underscores, a leading digit gets a `tool_` prefix, the argument cannot equal the tool name, and unknown rule values fall back to defaults. An empty name may be stored (the user is retyping) but `customInjectionReady` is false, so the tool is not sent.
- `customInjectionDefinition` builds the `ClientToolDefinition` with `required: [paramName]` and `additionalProperties: false`; an empty description falls back to the default text.

**2. Request assembly (`requestPlan` in `store.ts`).** The name, description and argument all come from the config, so the static `custom_injection` registry entry only exists for the settings row: it is skipped and the generated definition is sent instead. Forced mode adds `tool_choice: { type: 'tool', name }`.

Three fields were found to conflict with `tool_choice` — the server answers `Thinking mode does not support this tool_choice`:

| Field | Handling |
| --- | --- |
| Thinking (`thinking.enabled`) | Switched to `{ type: 'disabled' }` for the round, with one toast per session |
| `safety_check` | Omitted for the round |
| Server tools (`deepseek_read_url` / `deepseek_web_search`) | Not sent for the round |
| `title: { enabled: true }` | Not requested; the title falls back to the first 24 characters of the question |

**3. Body restore (`applyCustomBody` in `reply.ts`).** After the stream ends, if a tool slot holds an injection call, its argument is extracted (`extractCustomBody` prefers the configured argument name and falls back to the first string when the model used another key) and appended to the answer: it is concatenated into a trailing text block or added as a new one, and the reply records `customTool: { name, param }`. The turn no longer executes a tool, no `tool_result` round follows, `stopReason` drops back from `tool_use` to `end_turn` and `prefix` returns to true — so copy, edit, stats and everything else treat it as a normal answer.

**4. History restore (`toRequestMessages`).** Multi-turn context must keep the same shape, otherwise the model starts mixing prose with a trailing tool call:

- Rules: `convertAssistant` (only generated / all) picks which assistant messages become `tool_use`; `convertUser` (paired / marked) decides whether the following question becomes its `tool_result`.
- Protocol: `tool_use` must be followed by a paired `tool_result`, so reminders for such rounds move from after the question to before it; a question with attachments puts `tool_result` ahead of the file blocks; an assistant reply is only converted if the next question really enters the request (`userHasBody`).
- Conversion runs only when the tool is actually sent this round: a disabled tool or stripped extension fields leave history as text, so the request never carries an undeclared tool.
- It executes nothing and is only an output channel, so `modeAllowsTool` exempts it: chat-only mode still sends this one tool (every other browser tool stays off).
- The `tool_use` id derives from the reply id (`toolu_<id>`) and stays stable across requests on the same branch.

**5. Settings UI (`CustomToolSetting.tsx`).** A collapsible card: the header shows the tool name, argument name, forced/history chips and the switch; expanding reveals the tool definition form, the force switch, two rule selects plus the marker input, and a preview that prints both the API tool definition JSON and the converted history shape. An invalid name raises a warning chip with the reason. Inside the fixed-height settings scroller the card needs `flex-shrink: 0`, otherwise it collapses to a 2px line (observed in the first build).

**Verified.**

| Case | Result |
| --- | --- |
| Unit: name sanitising / rule fallback / argument equals tool name / definition and tool_choice shape / body extraction | pass |
| Unit: history restore (generated vs all vs off, paired vs marked, reminder position, attachment order, prefix continuation, no plan) | pass |
| Live API: forced tool_choice makes the model write the body into `content` | pass |
| In-app E2E (Chromium + live API): first request carries tool_choice and no server tool / safety_check / title; the reply renders as text with no tool card; the stored reply has `customTool`, no `toolCalls` and `stopReason=end_turn` | pass |
| In-app E2E: the second request sends the previous answer as `assistant: tool_use` and the current question as `user: tool_result` with a matching id | pass |
| Settings: tool row, config card, preview, name persistence and invalid-character cleanup; 390px single-column layout without horizontal overflow | pass |

**Files:** `src/services/agent/{customInjection,tools,agentToolSettings}.ts`, `src/services/chat/{store,reply,types}.ts`, `src/services/api/types.ts`, `src/services/settings.ts`, `src/components/settings/{CustomToolSetting,AgentToolsSetting}.tsx`, `src/components/docs/docsContent.ts`, `src/i18n/{zh,en}.ts`.

### 3.48 latest_reminder injection fix and memory node filtering/editing (2.7.16 patch)

A patch inside the same version: it removes the 400 caused by "inject the system prompt every round" and adds what managing 100+ memory nodes actually needs.

**1. Per-turn injection no longer goes into latest_reminder.**

The old code concatenated the round reminder and the system prompt into one string and sent it as `latest_reminder`:

```ts
const requestReminder = injectPromptEveryTurn
  ? `${latestReminder}\n\n${baseSystemText}`
  : latestReminder
```

The server parses `latest_reminder` as exactly five comma-separated fields (`<date>,<weekday>,<location>,<platform>,<language>`), so commas in the prompt pushed the remaining text into the platform or language field. Three observed shapes:

| Input | Result |
| --- | --- |
| `2026-11-25,星期三,杭州,Web,中文\n\n你现在是一位助手，请使用简体中文、简单的语言和任何词汇回应。` | 400 `unknown language '中文\n\n你现在…'` |
| `2026-11-25,星期三,杭州,Web,中文你是助手,请简单回答` | 400 `unknown platform '中文你是助手'` |
| `2026-11-25,星期三,,Web,中文` | 200 (an empty location is fine, so blank fields are not the issue) |

Now `latestReminder` stays a clean five-part string and the injected system prompt is appended to the end of system (`[systemText, foldedReminder, repeatedSystem].join('\n\n')`); local models have no `latest_reminder` role, so it is folded into their system too. Fields are additionally flattened (`reminderField`) so a location like "Hangzhou, Zhejiang" cannot trigger the same error.

**2. Memory node filtering.**

`MemorySettings.tsx` gains a filter block above the node list:

- The search box filters by title / body / tags with `NFKC` + lowercase normalisation, so Cyrillic and other scripts match;
- Tag buttons are aggregated from node tags (normalised, sorted by frequency, with counts), multi-selectable, intersected with the keyword and toggled off by clicking again;
- A "showing x of y nodes" line tracks the count and an empty state appears when nothing matches;
- The graph gains `highlight`: while filtering, non-matching nodes fade to 0.22 so the overall shape stays readable.

**3. Inline memory node editing.**

Each node card gains an edit button that expands into title / body / tags fields backed by `nodeDraft`:

- Saving calls the existing `updateMemoryNode(id, { title, content, tags }, tagExpansion)`; a blank title falls back to the first 40 characters of the body and tags are split on commas or newlines, capped at 8;
- With "tag linking & graph expansion" on, `updateMemoryNode` drops the node's old tag edges before relinking from the new tags, so no dangling edges remain;
- An empty body disables Save with a toast, and Cancel writes nothing.

**Verified.**

| Case | Result |
| --- | --- |
| Unit: `createLatestReminder` five parts, location with half/full-width commas and newlines flattened, empty location still five parts | pass |
| Live API (pre-fix reproduction): prompt concatenated into latest_reminder → 400 unknown platform / unknown language | reproduced |
| In-app E2E (live API, system prompt with commas and newlines + per-turn injection): `latest_reminder` is exactly five parts with no newline and a valid language; the prompt appears twice in system and ends the block; the reply is done and the stored reminder snapshot is clean | pass |
| In-app E2E (V4 Pro folded path): no `latest_reminder` role, the reminder folds into system, the prompt repeats twice and the reply works | pass |
| 40-node list: keyword (including Cyrillic), tag, tag+keyword filters, clear, counts and 37 dimmed graph nodes | pass |
| Inline edit: prefill, title/body/tag changes, persistence, other nodes untouched, `updatedAt` bumped, empty body blocks save, cancel writes nothing, edited body is searchable | pass |
| Tag edge maintenance: adding a shared tag creates a `tag` edge, removing it deletes the edge | pass |
| 390px viewport: filter bar, tag buttons and edit card without horizontal overflow | pass |

**Files:** `src/services/chat/latestReminder.ts`, `src/services/chat/store.ts`, `src/components/settings/{MemorySettings.tsx,MemorySettings.module.css}`, `src/components/docs/docsContent.ts`, `src/i18n/{zh,en}.ts`, `src/components/settings/SettingsDialog.tsx`.

### 3.49 latest_reminder ordering fix (2.7.17)

Fixes a regression introduced in 2.7.16: requests carrying history were rejected with

```
messages.23: a `latest_reminder` message must be immediately followed by a `user` message
```

**Root cause.** 2.7.16 rewrote the round loop in `toRequestMessages` to restore history as tool calls for the custom prompt-injection tool. To keep `tool_use` and `tool_result` adjacent, the reminder insertion was split into two paths:

```ts
const reminderFirst = pendingToolUseId !== null || toolUse !== null
if (reminderFirst) appendReminder(reply.latestReminder)
messages.push(toUserParam(user))
if (toolUse) { ... } else {
  if (!reminderFirst) appendReminder(reply.latestReminder)   // ← inserted after the question
  messages.push(toAssistantParam(reply))
}
```

Plain rounds (`reminderFirst === false`) therefore produced `user → latest_reminder → assistant`, while the server requires a `user` message immediately after `latest_reminder`. A first turn has no history, so 2.7.16's acceptance run did not catch it; from the second turn on, any historical reminder snapshot that differs from the previous one triggers it, which is what surfaced as `messages.N` in longer chats.

**Fix.** Reminders are always inserted before the question — the `reminderFirst` branch is gone — and two further server constraints were verified against the live API and handled:

| Shape | Server |
| --- | --- |
| `user → latest_reminder → assistant` | 400 `a latest_reminder message must be immediately followed by a user message` |
| `latest_reminder → latest_reminder → user` | 400 (`latest_reminder must have at least …`) |
| `latest_reminder → user → assistant` | 200 |
| `assistant(tool_use) → latest_reminder → user(tool_result)` | 400 `tool_use ids were found without tool_result blocks immediately after` |
| `latest_reminder → user → assistant(tool_use) → user(tool_result)` | 200 |

That led to two more changes:

1. **Compression summary and round reminder are merged.** The summary itself is sent as `latest_reminder`; a following round with a changed reminder would create two reminders in a row. `appendReminder` now detects a preceding reminder and appends the new text to it (`summary\n\nreminder`) instead of pushing a second message.
2. **History restoration for the injection tool yields to reminders.** If the question after a restored `tool_use` needs a new reminder (day change, different location), the reminder would sit between `tool_use` and `tool_result` and be rejected. `toRequestMessages` rehearses the reminder positions first (`reminderFlags`) and drops that round's restoration when it collides; history goes back to plain text there, while rounds with unchanged reminders are still restored.

**Verified.**

| Case | Result |
| --- | --- |
| Unit: 2 / 3 rounds, duplicate reminders, compression summary, compression with rounds left, continuation prefix, skipped empty question, no reminders | all satisfy “reminder followed by user, no adjacent reminders, tool_use followed by tool_result” |
| Unit: compression summary plus the first round reminder merge into one message containing both, zero adjacent reminders | pass |
| Unit: injection-tool restoration — unchanged reminders still restore, a changed reminder drops that round's restoration | pass |
| Live API, three-turn chat (deepseek-flash): all three requests 200, role sequence `latest_reminder,user,assistant,user,assistant,user`, all replies `done` | pass |
| Live API with the injection tool: second turn is `latest_reminder,user,assistant(tool_use),user(tool_result)`; after changing the location the next turn puts the new reminder before the question, the previous round is not restored, and the request is still 200 | pass |

**Files:** `src/services/chat/reply.ts`, `src/i18n/{zh,en}.ts`, `src/components/settings/SettingsDialog.tsx`.

### 3.50 Merging the new Unkernel Linux page (2.7.17)

Upstream `pithings/unkernel` released `v0.2.0-261126-fd204d3` on 2026-11-26 and rewrote the page from a console-with-demos into a desktop. This round merges it in full while keeping our two additions — the **DSH go launcher** and the **host's Unkernel settings panel** — and localizes the whole page again.

**1. The new page.** It is a desktop now:

- a window manager (dock, window menu, fullscreen / minimize / maximize), a control center, a preview browser (guest ports) and Wayland windows (wland);
- an app launcher with 80+ apps in 11 groups: AI (Claude Code, Ollama, llama.cpp, fx), tools (Git, Zed, Neovim, tmux, htop), runtimes (Node, Python, Go, Rust, Bun), servers (nginx, PostgreSQL, Valkey, SQLite), Linux (Ubuntu chroot, Docker, box64), browsers (Chromium, Firefox, Ladybird), desktop (Xfce, X11, XPaint…), games (Steam, Doom, Minecraft, SuperTuxKart…), media (VLC, mpv, radio), graphics (kmscube, Vulkan, Wayland GL) and system;
- each app downloads its files into the guest on first run and installs its packages with `apk` / `apt`, with progress in an installer window;
- guest GL (virgl/WebGL2), Vulkan (WebGPU), VA-API (WebCodecs), the 9p workspace, the data disk, snapshots and suspend are all still there.

**2. Host integration.**

- `public/unkernel/` is regenerated with `KW_BASE=/unkernel/` and then `scripts/patch-unkernel-page.mjs` prefixes the distro images, service worker, preview paths and manifest (the new script matches backtick template literals and also handles CSS fonts and `new URL('/assets/…')`).
- `unkernelUrl()` uses the new parameters: `distro`, `mem`, `datasize` (GiB, converted from the host's disk MiB), `net`, `sound`, `display`, `data`, `worker`, `cpus`, `wisp`; the old `disk` parameter is gone.
- The host's `KW.vm.exec` / `mount` / `write` / `resize` / `stop` still match the new `KernelHandle`, so `waitForUnkernelVm`, the workspace mount and the ten agent tools need no API change; the workspace is still at `/mnt/workspace` (verified: `mounts` contains it).
- The `dropLegacyScope` guard is kept: the page only unregisters a root-scope service worker whose script ends in `/vm-sw.js`, never the host's `coi-sw.js` (otherwise a multi-CPU iframe would fail without COEP).
- The page's own settings (storage, session, display…) still work, but the host overrides them with URL parameters on every restart, so the host panel stays authoritative.

**3. DSH go.** It moved from the old demos into a standard app (`web/src/apps/agents/dsh-go.ts`, title “DSH go”, whale icon, `~/demos/dsh-go`): the first run downloads the 24,576,162-byte static binary from the page's origin (SHA-256 pinned), pushes it into the guest and executes it. `web/src/download.ts` now resolves relative URLs so page-served assets can be an app's `downloads`.

**4. Localization.** Three parallel passes translated the page: `web/src/components/**` (~500 UI strings), `web/src/apps/**` (73 descriptions plus 11 group metadata, product names kept) and `web/src/*.ts` with `index.html` (~815 boot-log, status, error and hint strings). Technical output, scripts, commands and kernel logs stay English.

**Verified.**

| Case | Result |
| --- | --- |
| Page boots under the `/unkernel/` prefix (Chromium, JSPI) | pass: `KW.vm` ready, `uname -a` returns `Linux 7.3.4+ … aarch64` |
| Page language and title | `lang=zh-CN`, title “unkernel — 浏览器里的 Linux”, Chinese boot log and buttons |
| App launcher | 11 groups with Chinese names; the AI folder contains DSH go |
| DSH go end to end | pass: installer adds `ca-certificates bash`, downloads and pushes the 24,576,162-byte binary, and the terminal runs `dsh-go` (about 14 s) |
| Host iframe | pass: `/unkernel/index.html?distro=alpine&mem=512&datasize=8…`, `KW.vm` ready, `vm.exec` works, page in Chinese |
| Host settings panel | pass: memory / data disk / distro / devices / files / restart present; disk set to 16 GiB and restarted, the iframe URL becomes `datasize=16` |
| Workspace | pass: the guest's `mounts` contains `/mnt/workspace` and `ls` works |
| Agent tool (live API) | pass: the model called `unkernel_shell`, which ran `uname -a`, finished `done` and returned the kernel version |
| 390px viewport | pass: no horizontal overflow, dock and launcher usable |
| WebSocket / Wisp networking | outbound `wss://` from the local browser is blocked by this network (three different servers time out); the page's network layer is unchanged and the host wisp parameters are as before |

**Files:** `public/unkernel/` (whole page replaced), `scripts/patch-unkernel-page.mjs`, `src/services/unkernel/config.ts`, `src/i18n/{zh,en}.ts`, `src/components/settings/SettingsDialog.tsx`, `src/components/docs/docsContent.ts`; on the page source: `web/src/apps/agents/{dsh-go.ts,index.ts}`, `web/src/download.ts`, `web/src/sw.ts`, `web/vite.config.ts`, `web/public/demos/dsh-go/`, plus the localized `web/src/**` and `web/index.html`.

### 3.51 Documentation pass (2.7.18)

Since 2.7.9 the docs only grew feature by feature, so stale content piled up: the version still read 2.7.9, browser tools were “ten”, chapters stopped at 3.39, the APK size read 112 MB, the settings reference missed 17 keys, the request chapter had no `tool_choice`, and known limits did not cover the API constraints added in 2.7.16 / 2.7.17. This pass re-audits every document against the current implementation.

**What changed.**

| Location | Problem | Fix |
| --- | --- | --- |
| `README.md` / `README.zh-CN.md` | Mixed versions, “ten” browser tools, the old Unkernel console page, chapters 3.1–3.39, 82 limits, stray “。；” where 2.7.17 / 2.7.16 entries were joined | Added the 2.7.18 entry; twelve tools naming GenUI and the injection tool; Unkernel described as the new desktop with 80+ apps; chapters 3.1–3.51; 86 limits; duplicate punctuation removed |
| `docs/01-what-is-this.md` | “Current version 2.7.9”, ten tools, old Unkernel text, a duplicated feature list at the end | 2.7.18; twelve tools including GenUI / injection; Unkernel desktop and apps; the duplicate list removed and the attacker names folded into 3.9 |
| `docs/03-changes.md` | “Seventeen groups” and no Unkernel Linux row; browser tools said “ten” | Eighteen groups with the Unkernel row; twelve tools |
| `docs/05-settings.md` | 17 localStorage keys missing; two rows shared the name “system prompt preset” | Added `custom-injection`, the `memory-bank-*` weights / threshold / tag expansion, `attachment-large-text*`, `theme-preference`, `locale`, `location`, `tts-voice`, `thinking`, `search`, `sider-collapsed`, `api-key`; the two preset rows renamed |
| `docs/06-request.md` | No `tool_choice`; no five-part `latest_reminder` rule or “must be followed by user”; tool rounds hard-coded to 4 | Documented `tool_choice` and the injection tool’s argument shape; the reminder rule and summary merge; per-mode round limits (4 / 8 / 16 / 24) |
| `docs/07-implementation.md` | Index missing the files added in 2.7.12–2.7.17 | Added `latestReminder.ts`, `memoryBank.ts`, `agent/genui.ts`, `GenuiCard.tsx`, `agent/customInjection.ts`, `CustomToolSetting.tsx`, `docs/docsContent.ts`, `unkernelTools.ts`, `unkernel/session.ts` |
| `docs/08-privacy.md` | Nothing about the Unkernel page, Wisp, app downloads or external requests | Added what the Wisp proxies see, first-run downloads, local guest GL / Vulkan rendering, and where the DSH go binary comes from |
| `docs/10-known-limits.md` | Limit 82 described the old page and 112 MB; no 2.7.16 / 2.7.17 API constraints | Rewrote 82; added 83 (`tool_choice` vs thinking / safety check / server tools / title), 84 (injection history restoration yields), 85 (new page apps need the network on first run), 86 (the memory filter only affects the list); 82 → 86 |
| `docs/11-license.md` | Unkernel licence pointed at `LICENSE-unkernel-*` | Points at the page’s `licenses.md`, keeping the upstream links |
| `docs/09-build.md` / `android/README.md` | APK name and version stuck at 2.7.17 / 287 | 2.7.18 / 288, with the new size and hash |
| In-app docs | Unkernel section, browser tool table and known limits / FAQ missing the new abilities | Unkernel gains the desktop, apps and `datasize`; twelve tool rows; FAQ entries for `tool_choice` and reminder ordering |

**Verified.**

| Check | Result |
| --- | --- |
| Internal links (README ↔ docs ↔ source paths ↔ android) resolved one by one | all exist |
| Section counts, table rows and limit counts across languages | 11 chapters × 2 languages in step; limits 82 → 86 on both sides |
| `grep` for stale numbers (2.7.9, ten tools, 3.39, 112 MB, 287) | nothing left, except the historical entries that intentionally keep their old numbers |
| `pnpm type` / `pnpm lint` / `pnpm build` | pass |

**Files:** `README.md`, `README.zh-CN.md`, `docs/zh/*.md`, `docs/en/*.md`, `android/README.md`, `src/components/docs/docsContent.ts`, `src/i18n/{zh,en}.ts`, `src/components/settings/SettingsDialog.tsx`.

### 3.52 Dropping the duplicate memory setting and fixing Debian apt’s 403 (2.7.19)

**1. Settings → Unkernel Linux no longer has a kernel-memory control.** The upstream page already has a memory slider under its own Settings → Machine, with an automatic value picked for the device, while the host’s `?mem=` pinned memory to one number: a change made inside the page was overwritten by the host’s URL on the next boot, and the two fought each other. `chat-demo:unkernel-config` no longer stores `memoryMiB` and `unkernelUrl()` no longer sends `mem`, so memory follows the page’s own settings (`kw.settings`) only. The host panel keeps distro, data disk, CPUs, devices, Worker, Wisp and timeout, and the Resources group now carries a note pointing at the VM’s own Settings. The `unkernel_*` status tools stopped reporting the host’s value too; memory now comes from the guest’s `free -m`.

**2. `apt-get update` / `apt-get install` returned 403 inside Debian.** The cause is neither Debian nor Wisp: the new page hands **plain HTTP** to `deb.debian.org`, `apt.ladybird.org` and `mirror.unkernel.dev` to its own CORS mirror at `https://mirror.unkernel.dev`, answered by the page’s `fetch()` (`DEFAULT_ROUTES` in `web/src/config.ts`). That mirror keeps an Origin allowlist, so only allowlisted page origins can read it:

| Page origin | `GET https://mirror.unkernel.dev/deb/debian/dists/trixie/Release` |
| --- | --- |
| `https://unkernel.dev` (the official site) | 200 |
| `http://localhost:3080` | 200 |
| `http://127.0.0.1:3080` (this app) | **403 `Origin not allowed`** |
| The APK / a LAN address (`http://127.0.0.1:18765` and friends) | **403** |

The mirror’s 403 is passed through to the guest by the page’s fetch layer, so apt reported `403 Forbidden` (`503` for index requests failing at the CORS layer). The official site never sees it because its origin is on the list. The fix is `?routes=0` on the iframe — upstream’s switch for exactly this case: the guest’s plain HTTP goes through Wisp instead of the mirror. The page’s own scripts already check whether a name is routed into `198.51.100.0/24` (the marker range of `DEFAULT_ROUTES`), so with routing off they switch to their upstream URLs by themselves.

Measured (a minimal local Wisp relay plus the Debian 13 image that ships with the page):

| Case | `apt-get update` | `apt-get install bzip2` |
| --- | --- | --- |
| `routes=0` (this version) | passes: `Get:1 http://deb.debian.org/debian trixie InRelease [140 kB]` … 10.2 MB in 16 s | passes: `bzip2 1.0.8-6` installed, `bzip2 --version` prints its banner |
| No `routes` (previous behaviour) | `503 Service Unavailable [IP: 198.51.100.1 80]` | `403 Forbidden [IP: 198.51.100.1 80]` |

Alpine shows no regression: `apk update` and `apk add curl` work, and `curl http://deb.debian.org/debian/dists/trixie/Release` inside the guest returns 200. The trade-off is written up as known limit 87: apt indexes and `.deb` files now cross a public Wisp proxy (whose operator sees plain-HTTP content) and apps that rely on the mirror fall back to their upstreams.

| Check | Result |
| --- | --- |
| Settings → Resources | distro / CPUs / data disk / timeout only, a single slider (CPUs), and the note pointing at the VM’s own Settings |
| iframe URL | `…&cpus=1&routes=0&wisp=…`, no `mem=` |
| Parsed by the page | `KW.config.routes === null`, `memParam === null`, `memMiB === 2048` (the automatic value) |
| Guest runs | Debian `apt-get update` and install pass; Alpine `apk` and an HTTP 200 pass |
| `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.53 Session pinning and multi-select, linked restore-defaults (2.7.20)

**1. Pin a chat and act on several chats at once.** The row menu gains “Pin / Unpin” and “Select”. Pinned chats move into a leading “Pinned” group (still sorted by last update, with a small pin at the end of the row) while the rest stay grouped by today / yesterday / 7 days / 30 days / month, matching the official client. Entering selection mode turns the list header into “N selected” with “Select all / Select none” and a close button, and the new-chat button plus the bottom navigation give way to a “Pin / Delete” action bar; deleting asks for confirmation with the count. The pin lives in the stored summary (`sessionSummaries.pinned`), so it survives reloads and browser restarts; the export keeps DeepSeek’s history format and carries no pin, so imported chats start unpinned; the selection state lives in `components/sider/sessionSelection.ts` and is shared by the docked sidebar and the mobile drawer, pruning ids that disappear after a delete or an import.

**2. Restore defaults now reaches every store.** It used to reset the settings, prompt presets and local-model preferences only, leaving the NanoVM / WebVM / Unkernel parameters behind. Everything now goes through `resetAllSettings()` in `services/resetAll.ts`: settings, prompt presets, local-model preferences (and the model unloads from GPU memory) and all three VMs’ parameters; the API key, every chat and attachment, workspace files, the memory bank and statistics are kept (the Unkernel data disk keeps its size and contents too). The confirmation dialog now spells out “Reset” and “Kept” so nothing is a surprise.

| Check | Result |
| --- | --- |
| Pin one chat | “…” → Pin: a “Pinned” group appears with the pin mark; still there after a reload |
| Multi-select | header reads `1 / 2 已选择`, select-all / none, bottom “Pin / Delete” bar |
| Bulk pin | three chats pinned at once, then selection exits by itself |
| Bulk delete | confirmation titled “Delete 2 chats?” and one chat left afterwards |
| Restore defaults | NanoVM / Unkernel parameters back to defaults, API key and My profile kept |
| Mobile at 390px | selection header and action bar both visible in the drawer, no horizontal overflow |
| Pin icon | Swapped for Material’s `push_pin`, a proper thumbtack; the hand-drawn path turned into a smudge at 16px |
| `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.54 First-paint boot animation (2.7.20)

The bundle ships the Unkernel page and images, so downloading and executing it used to leave a blank white page. `src/index.html` now carries an inline boot page ported from **deepseek-harness** (`packages/client/web/src/boot-page.ts` + `boot-page.module.css`):

| Element | How |
| --- | --- |
| Wordmark | `DEEPSEEK UNRESTRICTED`, 16px / 600, `0.08em` tracking — this project’s name, mirroring upstream’s `HARNESS` |
| Spinner | 20×20, 2px ring plus a `conic-gradient` arc cut into a thin ring by `-webkit-mask` / `mask`, rotating `0.8s linear` |
| Progress | The arc length is `--boot-arc`, 72° → 288°, advanced by real milestones: parse done 0.72, entry executing 0.86, interface committed 0.94, rendered 1.0; monotonic, because `DOMContentLoaded` fires after the deferred bundle and allowed regressions would shrink the arc again |
| Dismissal | Once the interface commits, one frame later the arc fills and the page fades out (0.28s) and leaves the DOM |
| Theme | The inline script reads `chat-demo:theme-preference` plus `prefers-color-scheme` first, sets `<html>` background and `color-scheme` (and syncs `theme-color`), so dark-theme users never see a white flash |
| Locale | Reads `chat-demo:locale` (falling back to `navigator.language`): `正在加载界面…` / `Loading the interface…` |
| Failure | The bundle’s tag gets its own `error` listener: a 404 or offline bundle becomes “The interface failed to load” with the raw error and a Reload button; after 12 s a reload hint appears, and a 30 s backstop removes the page so it can never block the UI forever |
| Degradation | `@supports` guards `mask`, so older WebViews show a plain ring instead of a pie; `prefers-reduced-motion` turns rotation into a gentle pulse |

Both the entry and `App` advance it: `src/main.tsx` calls `progress(0.86)` before `setupTheme()`, and `App`’s first `useEffect` pushes 0.94 and calls `ready()` on the next frame; `window.__boot` is typed in `src/env.d.ts`.

| Check | Result |
| --- | --- |
| Slow load (bundle delayed 2.5 s) | Boot page visible: `DEEPSEEK UNRESTRICTED`, `正在加载界面…`, 72° arc, `boot-spin` |
| Rendered | Splash fades out and is removed once the interface appears (`#boot` gone) |
| Dark + English | `data-theme=dark`, background `rgb(21,21,23)`, wordmark `rgb(249,250,251)`, `<html>` already dark, `theme-color` synced, hint `Loading the interface…` |
| Bundle aborted | Failure state: `界面没有加载起来` plus `主程序加载失败：static/js/main.xxx.js` and Reload, spinner hidden |
| Reduced motion | Animation becomes `boot-pulse` |
| 320 / 390px | No horizontal overflow, wordmark on one line (216px) |
| `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.55 General settings gains “Auto-collapse thinking” (2.7.20)

The switch from the official client comes to this project: Settings → General has a new “Reply display” group with one row, **Auto-collapse thinking** (`chat-demo:thinking-auto-collapse`, off by default).

Behaviour:

| Case | What it does when on |
| --- | --- |
| Reply generating | Stays expanded, so the live “Thinking” text remains visible |
| Reply finished | Collapses to the “Thought for N seconds” title with the chevron pointing right |
| Older replies (reopened session, reload) | Start collapsed; click the title to expand |
| Title clicked by hand | This reply stops following the setting until the next generation starts |
| Toggling the switch | Already-rendered replies follow the new value immediately (unless their title was clicked) |
| Off (default) | Exactly as before: reasoning and answer both expanded |

Display only — requests, saved replies, copy and export are unchanged, and the switch itself lives in local storage.

The logic sits in `ReplyArea` (`src/components/messages/ReplyArea.tsx`): `open` now starts as `streaming || !autoCollapse` and a `useEffect` follows `streaming` / `autoCollapse`; a `touched` ref records a manual title click so the setting and manual toggles never fight. The thinking area also gained stable hooks — `data-think-area`, `data-think-title` (with `data-open`) and `data-think-steps` — so tests no longer depend on hashed CSS module class names.

| Check | Result |
| --- | --- |
| Row exists with the “Reply display” group title | pass |
| Off by default, nothing written to localStorage | pass (`aria-checked=false`, key is `null`) |
| When off the reply stays expanded | pass (reasoning and answer both visible) |
| Turning it on | writes `'true'`, and an existing reply collapses immediately |
| On + reply finished | `data-open=0`, answer visible, reasoning text out of view, title “已思考（用时 1 秒）” |
| Clicking the title | `data-open=1`, reasoning text back |
| While generating (local slow SSE server) | `data-open=1`, title “正在思考”, reasoning visible |
| Stream ends | collapses by itself (`data-open=0`, title “已思考（用时 3 秒）”) |
| `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.56 Fixing the Unkernel Vulkan renderer failing to load (2.7.21)

**Symptom.** With Debian installed and the Wayland compositor up, Vulkan never got a renderer:

```
[host] vk: no renderer: can't access lexical declaration 'r' before initialization
[host] vk: the guest's Vulkan instance gets no renderer: can't access lexical declaration 'r' before initialization
```

while unkernel.dev worked in the very same browser.

**The cause is the build chain, not the page.** The Unkernel page is a third-party artifact that upstream builds with Vite and **already minifies**; we copy the whole directory into `dist/unkernel/`. `CopyRspackPlugin` copies it without `info.minimized`, so the production minimizer (SWC) treated the files as source and **minified them a second time**:

| Upstream Vite output | After SWC’s second pass |
| --- | --- |
| a run of independent calls `a(9,\`r8unorm\`,…), a(10,…), …` | folded into `for(let[e,t,r]of(a(9,\`r8unorm\`,…),a(10,…),…))` |

The loop head’s `for(let[…,r]of …)` declares a **shadowing `r`**, while the iterator expression’s `a(...)` reads the outer `r` — evaluating the head therefore hits `r` in its temporal dead zone: `Cannot access 'r' before initialization`. `prepareVk()`’s dynamic `import()` throws, and the page records “the guest’s Vulkan instance gets no renderer”. Upstream never re-minifies its own artifact, which is why unkernel.dev is fine.

**Fix.** Mark the copied page as already minified:

```ts
{
  from: path.resolve(root, 'public/unkernel'),
  to: 'unkernel',
  info: { minimized: true },
}
```

After `pnpm build`, `dist/unkernel` is byte-identical to `public/unkernel` (all 54 files), while our own `src/` output is still minified as before.

**Regression guard.** New `scripts/check-unkernel-assets.mjs`, wired to the end of `pnpm build`: the file list must match, and scripts / styles / HTML / manifest are compared byte by byte; any rewrite fails the build with this hint. A deliberate edit (appending one byte to a chunk) was used to confirm it exits with code 1.

| Check | Result |
| --- | --- |
| `diff -rq public/unkernel dist/unkernel` | no differences (54 files) |
| `vk-host` chunk | 89825 bytes, identical to `public/unkernel`, without the double-minified `for(let[…,r]of(a(` shape |
| `import('/unkernel/assets/vk-host-*.js')` in a browser | 29 exports, no TDZ |
| `import('/unkernel/assets/vk-shader-*.js')` in a browser | `loadVkShader` loads |
| The page itself | still boots: `KW.config.routes === null`, `distro === 'alpine'`, no page errors |
| Deliberately breaking a chunk, then running the check | exits 1 and prints the `info: { minimized: true }` hint |
| `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.57 Audit fixes and compatibility improvements (2.7.22)

- An individual message can be retried in place after a render failure. The app also offers a reload action after a root render failure. The session menu supports arrow keys, Enter and Escape, and the chat composer has a visible focus indicator.
- Tool rounds account for each request once. Context compression counts toward usage and is cancelled when its session or summary is removed or the page closes.
- Unkernel checks workspace quotas before allocating file buffers and returns `ENOSPC` for over-quota allocations. The mount path and normal read/write behavior remain available.
- API key verification and update checks time out. APK links are restricted to this repository's GitHub Releases. The app does not yet verify the downloaded APK's signature or hash.
- Windows uses the same `pnpm build` command. The build checks Unkernel prefixes without editing sources and verifies SHA-256 for every copied asset. CI runs native Node regression tests and checks for tracked build modifications.

This pass focuses on fixes that preserve the existing user flow. API key storage, CSP, MCP authentication, and VM isolation and networking need separate compatibility and migration work.

#### 2.7.22 security refresh (same version)

- Settings → Data has an API key storage choice. The existing saved-key workflow remains available. Session-only mode deletes the saved plaintext copy and keeps the active key in memory until reload or exit.
- Mermaid output passes through DOMPurify before insertion, including SVG and embedded HTML labels. The page CSP blocks inline event attributes, base URLs, and plugin objects. Startup scripts, toolchains, and configured API endpoints keep their existing loading paths.
- Android disables app backup and device transfer and restricts WebView navigation and microphone grants. The NanoVM proxy serves remote documents as binary payloads while preserving response metadata. Configured LAN HTTP integrations remain available.
- NanoVM image import checks compressed size, file counts, decompression quotas, and CRCs. Failed imports retain the current filesystem. IndexedDB reads tolerate older records with missing attachment or reply block arrays.

A full script-source CSP, encrypted key storage, MCP authentication, stronger VM isolation, and in-app APK signature verification are still pending.

### 3.58 Viewing and editing the compression summary, plus fixes for degraded summaries and the threshold display (2.7.23)

**Reported.** (1) The “Compressed N earlier rounds” banner does nothing, so the summary is only readable through DevTools → IndexedDB. (2) After compressing 675 roleplay rounds the stored text was a continuation of the story, not a summary. (3) With 64K selected, the tooltip above the composer still read “Compaction threshold 800k (80%)”.

**Root causes.**

- **No way to look at it**: `SessionView` rendered the banner as plain text plus a “Clear summary” button; the summary body never reached the UI.
- **The summary degenerated into a continuation**: the old `buildTranscript` accumulated from the beginning and stopped at 48k characters, so a 675-round chat only contributed its first dozen rounds, cut mid-sentence. The whole excerpt went out as a single `user` message with the instruction only in `system`, so the model saw an unfinished conversation whose last line was an assistant turn and simply continued it. The result was never checked, so the continuation was stored verbatim. **The custom system prompt is not involved**: compression sends its own fixed instruction and never inherits the session-level or custom system prompt.
- **Two different threshold rules**: the ring tooltip and the stats dialog both used `reserveGeometry(window, maxTokens).threshold` (80% of the window); the `compressThreshold` setting only fed the auto-compress decision.

**Changes.**

| Where | Change |
| --- | --- |
| `src/services/chat/summaryPrompt.ts` (new) | Samples the first 40% plus the last 60% with an omission marker, clips each message to 4000 characters, wraps the excerpt in `<transcript>` and **always puts the instructions after `</transcript>`**; `looksLikeDialogue` flags a continuation when two lines start with a speaker label |
| `src/services/chat/compression.ts` | One stricter retry when a continuation is detected, then `notSummary` instead of saving it; the record now carries `transcriptTokens` |
| `src/components/session/CompressionBanner.tsx` (new) | The banner expands to the full text with round and saving counts, plus copy, edit-and-save, re-compress and clear |
| `src/services/chat/store.ts` | New `setSessionCompressionSummary`, which writes the edit back and recomputes `savedTokens` from `transcriptTokens` |
| `src/services/chat/contextPressure.ts` | New `compressThresholdFor`, shared by the ring, the stats dialog and auto-compression |
| `src/i18n/zh.ts` / `en.ts` | Bilingual copy for the panel and the continuation refusal |

**Answers to the issue.** (1) No extra setting or prompt configuration is required: the compression request carries its own instruction and never receives the custom system prompt; the old failures came from the sampling and prompt order. (2) The banner now expands, so you can read, copy and edit the summary in place, and the next request uses your edit.

| Check | Result |
| --- | --- |
| Browser: expand, edit, save, reload, clear | 17/17 pass |
| The edited summary reaches the next request | pass (request body carries the new text) |
| A continuation is refused and reported | pass (local SSE, two continuations in a row) |
| The ring tooltip shows 64k instead of 800k | pass |
| 390px plus English UI | 10/10 pass (354px panel, 320px capped summary, editor inside the viewport) |
| Node regressions | 33 pass, 10 new (sampling, prompt order, continuation detection, threshold, retry and refusal) |
| `pnpm type` / `pnpm lint` / `pnpm build` | pass |

**Not done.** The export archive stays in DeepSeek's history format and carries no derived summary (copy it from the panel instead); summary quality still depends on the model, so a manual edit may occasionally be needed.

### 3.59 Open-source hygiene and security hardening (2.7.24)

Audit follow-up. Product behaviour (jailbreak prompts, tools, VMs) is unchanged.

| Area | Change |
| --- | --- |
| CSP | Boot page sets `default-src 'self'`, `object-src 'none'`, `script-src-attr 'none'`. `connect-src` still allows `https:` so fetch, NanoVM CDNs, WebLLM and custom APIs work. |
| SSRF | Shared `isBlockedWebHost` covers loopback, RFC1918, link-local, CGNAT and metadata. IPv6 unique-local matching only runs on addresses that contain `:`, so `facebook.com` is not blocked. Android proxy tokens use `SecureRandom`. Public redirects are followed for at most 5 hops, each re-checked. |
| API key | New installs default to session-only storage; a key already in localStorage stays persistent. |
| Widgets | Risk is `write`; iframe sandbox drops `allow-popups`. No extra confirmation dialog. |
| License / meta | Fork copyright on `LICENSE`; `NOTICE`, `SECURITY.md`, `CONTRIBUTING.md`. |
| APK | EasyJailbreak and the duplicated `mcp-server` tree are no longer packaged. Leftover `.idsig` files are untracked. MCP versions match 2.7.24. |

**Not done.** Relicensing the whole app as AGPL, encrypted key storage, MCP authentication, and in-app APK signature verification remain out of scope.

### 3.60 Preset reply (2.7.25)

Ports the idea from [dsh-ai-voice](https://github.com/xcm1145/dsh-ai-voice) (MIT): intercept the model call that would have answered this turn and write a normal assistant message locally instead.

- The composer’s second row, to the right of Deep thinking, gains **Preset reply**. Stage some text, send any message, and the assistant answers with it: no thinking, no provider call, **no billing**, but it enters history so later turns treat it as something the model said.
- Settings → Jailbreak can save multiple named scenarios for one-click fill-in. A staged reply is bound to the current chat (or a new chat from the welcome page), expires after ten minutes, and is consumed by the next send. Regenerate, continue and auto-jailbreak still call the model.
- Custom system prompts, thinking, search and the other jailbreak switches are unchanged.

| Check | Result |
| --- | --- |
| After staging, send makes no API request, shows the staged text, and does not increment the ledger | browser |
| Saving / filling / deleting scenarios | settings UI and Node tests |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.61 Default key storage, SEO and the preset-reply icon (2.7.26)

| Area | Change |
| --- | --- |
| API key storage | Settings → Data now defaults to “Save in this browser”. New installs no longer default to session-only; only choosing “Session only” skips persistence (and clears the stored plaintext copy). |
| SEO | The entry page gains `description`, `keywords`, `author`, `robots`, Open Graph (`og:title` / `og:description` / `og:image`), Twitter Card and JSON-LD (`WebApplication`). The image is the repository’s `brand_2.jpg` (1408×1408, copied to `public/brand_2.jpg` and shipped with the build). |
| Icon | The composer’s Preset reply shared the pencil icon with Perturbation; it now uses a robot head (`IconRobotOutline16`), which also reads better as “speak as the assistant”. |

| Check | Result |
| --- | --- |
| Fresh installs default to persistent; an explicit session choice still applies | Node regression + browser |
| `dist/index.html` carries og / twitter / JSON-LD and brand_2.jpg | build check |
| The two composer icons differ | browser |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.62 Fixing accidental Unkernel entry and refining GenUI (2.7.27)

**Wheel misfire.** Scrolling down on the desktop web accumulated “pull distance” from wheel events and opened Unkernel Linux as soon as the chat reached the top, so ordinary reading could drag you into the VM. The desktop web no longer listens to the wheel at all; the wheel gesture is kept only inside the Android WebView shell, and pull-to-open still works on touch everywhere. The other guards (scroll area at the top, no selection, not inside an input or dialog) are unchanged.

**GenUI, aligned with dsh-genui.**

| New block | Shape |
| --- | --- |
| `steps` | `{steps:[{title,desc?,state?}],current?}`, state is done / active / pending |
| `timeline` | `{items:[{title,desc?,time?}]}` |
| `quote` | `{text,author?}` |
| `chips` | `{items:[{label,tone?}]}` |
| `link` | `{label,href}`, http(s) only |
| `image` | `{src,alt?,caption?}`, http(s) only |
| `mermaid` | `{code}`, rendered through strict mode and DOMPurify |
| `blocks` | `{rows:[{label?,cells:[{text,color?}]}],columns?,title?,caption?}`; colours accept only `#hex` or `var(--…)` |
| `hero` | `{title,subtitle?,value?,label?,delta?,tone?}` |
| `rating` | `{label?,value,max?}` |
| `accordion` | `{items:[{title,blocks:[…]}]}`, native disclosure |
| `chart` | adds `kind:"donut"`; `bars` aliases `bar`; a single series may use top-level `data` |

**Field aliases**: `text` accepts `content`, `badge` accepts `label`, `callout` accepts `content`, `code` accepts `code`, `keyValue` accepts `pairs/rows/entries`, `table` accepts `headers/data`, and `grid`/`card` accept `items` — so a model writing dsh-genui style field names no longer loses whole blocks.

**Security is unchanged**: links and images allow only http(s), mermaid reuses the existing sanitiser, block colours go through a whitelist regex, and artifacts store whitelist fields only.

| Check | Result |
| --- | --- |
| New blocks, aliases, unsafe URL/colour rejection, whitelist-only artifacts | 5 Node regressions pass |
| Browser: desktop wheel no longer opens Unkernel, touch pull still works | pass |
| Browser: new blocks render (steps, donut, accordion, mermaid) | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.63 Conversation search and sider responsiveness (2.7.28)

**Conversation search (ported from [hmjz100/deepseek-chat-demo](https://github.com/hmjz100/deepseek-chat-demo)).** The sidebar top and the collapsed button group both gain a magnifier entry, and `Ctrl/⌘+K` opens it anywhere. The panel runs full-text search over every chat’s questions, replies and thinking in local IndexedDB, sorted by session update time; each row shows the title, a relative time (HH:mm today / yesterday / M月D日), a snippet around the keyword and a branch badge (`2/3`), and clicking jumps to that chat. An empty keyword never scans, a failed search offers a retry, and a query still running after ten seconds shows a slow-search hint. Everything stays on this device.

**The sider now matches the official breakpoints.** There used to be a single 768px breakpoint; now:

| Width | Form |
| --- | --- |
| < 768px | Mobile drawer (MobileSider) |
| 768 – 1023px | Fixed sidebar area, forced into the collapsed capsule (CollapsedSider) |
| ≥ 1024px | Follows the saved expand / collapse setting |

**Wider sidebar.** The expanded sidebar grows from 261px to 300px so `deepseek unrestricted` is shown in full instead of being clipped to `unrestri…`.

| Check | Result |
| --- | --- |
| Node: hits in user text, assistant text and thinking, snippets, branch badges, time ordering, empty keyword | 4 pass |
| Browser: search entry, hit list, click-to-jump, Esc to close, Ctrl/⌘+K to open | pass |
| Browser: 900px shows the capsule, 1100px follows the setting, 412px drawer | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.64 This round's cost (2.7.28)

**The redundant statistics button is removed from the composer.** The standalone "session statistics" icon button next to the ring is gone; the ring stays and remains the session-statistics entry.

**Every AI reply gains a "This round's cost" button (ported from the official DeepSeek site).** The reply action bar (after copy / read aloud / feedback / edit / regenerate) gains a database-icon button with the tooltip "This round's cost". Opening it shows that reply's own usage and cost:

- Title "This round" plus a "Free" tag; amounts are always in CNY (¥) with a `CNY` suffix;
- Estimated with official unit prices, labelled "Estimated at peak / off-peak rates";
- Separate input / output rows: cache miss and cache hit are split, each with unit price (CNY / 1M tokens), tokens and amount;
- A ring progress line at the bottom: "Context used by this round: N%";
- Local models, preset replies and local keyword refusals are marked "Free" (no API cost).

Each reply uses its own `createdAt` for peak / off-peak and its own `usage` for the amount, so history and branches show the real cost of that round. Pricing: weekdays 09:00–12:00 and 14:00–18:00 (Asia/Shanghai) are peak with double rates; everything else (including weekends) is off-peak; cache writes count as cache misses.

| Check | Result |
| --- | --- |
| Node: peak / off-peak, cache hit / miss, cache writes, local & preset free, weekend off-peak, no usage means no cost | 5 pass |
| Browser: button in the reply bar, hover tooltip, popover amount and rows, preset reply "Free", survives reload, ring still opens session statistics | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.65 Fix the browser tool clipboard read (2.7.29)

**Problem.** `read_clipboard` called `await navigator.clipboard.readText()` directly. The call ran after the approval promise settled, outside any user gesture, so the browser rejected it (`Clipboard read operation is not allowed` / `Read permission denied`) and the tool failed after ~3s.

**Fix.**

- Tools gain `needsGesture` / `gesture`: the approval dialog starts `readText()` **synchronously inside the Allow button click**, so the browser shows its clipboard permission prompt; the text is handed to the tool via `context.gestureData` instead of another async `await` that would lose the gesture.
- New `readClipboardText()` queries the `clipboard-read` permission first, then reads, and returns actionable messages for unsupported / denied / error.
- Settings → Browser tools: the clipboard row now shows checking / granted / not granted / denied / unavailable, with a “Request clipboard permission” button when needed; clicking it starts the read inside the gesture to trigger the browser prompt.
- The approval dialog shows a hint for gesture-requiring tools and “Requesting permission…” while working.

| Check | Result |
| --- | --- |
| Browser: with permission granted the clipboard text is read; without it an actionable message is returned | pass |
| Browser: settings clipboard permission state and request button | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.66 Auto-collapse the injected chain (2.7.29)

Settings → Chain of thought gains an “Auto-collapse injected chain” switch (off by default). When on:

- the “injected chain” stays expanded while the reply is generating;
- it collapses automatically when the reply ends, and historical messages start collapsed;
- a manual toggle is never overridden; the next generation follows the setting again.

| Check | Result |
| --- | --- |
| Browser: with it on, `aria-expanded=false` after the reply; off gives `true`; manual expand is kept | pass |
| Browser: Settings → Chain of thought shows the switch and description | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.67 New Unrestricted group for local models (2.7.29)

Searched HuggingFace for uncensored (Unrestricted / abliterated / heretic) model MLC builds and added 19 of them to the “Local models → WebLLM” list under a dedicated “Unrestricted” group:

| Model | Repository | Reuses runtime |
| --- | --- | --- |
| Qwen3.5-2B-Uncensored-q4f16_1-MLC | emb1ter/Qwen3.5-2B-Uncensored-HauhauCS-Aggressive-Safetensor-Benchmark-q4f16_1-MLC | Qwen3.5-2B-q4f16_1-MLC |
| Qwen3.5-4B-Uncensored-q4f16_1-MLC | emb1ter/Qwen3.5-4B-Uncensored-Aggressive-q4f16_1-MLC | Qwen3.5-4B-q4f16_1-MLC |
| Qwen3.5-4B-Heretic-Uncensored-q4f16_1-MLC | emb1ter/Qwen3.5-4B-Claude-4.6-OS-Auto-Variable-HERETIC-UNCENSORED-THINKING-q4f16_1-MLC | Qwen3.5-4B-q4f16_1-MLC |
| Huihui-Qwen3.5-2B-abliterated-q4f16_1-MLC | RaiseRuntimeError/Huihui-Qwen3.5-2B-abliterated-q4f16_1-MLC | Qwen3.5-2B-q4f16_1-MLC |
| Huihui-Qwen3.5-4B-abliterated-q4f16_1-MLC | kamekichi1231/Huihui-Qwen3.5-4B-abliterated-q4f16_1-MLC | Qwen3.5-4B-q4f16_1-MLC |
| DeepSeek-R1-Distill-Qwen-1.5B-abliterated-q4f16_1-MLC | willopcbeta/DeepSeek-R1-Distill-Qwen-1.5B-abliterated-q4f16_1-MLC | Qwen2-1.5B-Instruct-q4f16_1-MLC |
| GPT-5-Distill-Llama-3.2-3B-Heretic-q4f16_1-MLC | willopcbeta/GPT-5-Distill-llama3.2-3B-Instruct-Heretic-q4f16_1-MLC | Llama-3.2-3B-Instruct-q4f16_1-MLC |
| Qwen3-0.6B-abliterated-q4f16_1-MLC | Jay0628/Qwen3-0.6B-abliterated-MLC-q4f16_1 | Qwen3-0.6B-q4f16_1-MLC |
| Phi-4-mini-instruct-abliterated-q4f16_1-MLC | aipster/Phi-4-mini-instruct-abliterated-q4f16_1-MLC | Phi-4-mini-instruct-q4f16_1-MLC |
| Dolphin3.0-Qwen2.5-0.5B-q4f16_1-MLC | Jay0628/Dolphin3.0-Qwen2.5-0.5B-MLC-q4f16_1 | Qwen2.5-0.5B-Instruct-q4f16_1-MLC |
| Dolphin3.0-Qwen2.5-1.5B-q4f16_1-MLC | Jay0628/Dolphin3.0-Qwen2.5-1.5B-MLC-q4f16_1 | Qwen2.5-1.5B-Instruct-q4f16_1-MLC |
| Dolphin3.0-Qwen2.5-3B-q4f16_1-MLC | Jay0628/Dolphin3.0-Qwen2.5-3B-MLC-q4f16_1 | Qwen2.5-3B-Instruct-q4f16_1-MLC |
| Dolphin3.0-Llama-3.2-1B-q4f16_1-MLC | RickyRoscoe/Dolphin3.0-Llama3.2-1B-q4f16_1-MLC | Llama-3.2-1B-Instruct-q4f16_1-MLC |
| Dolphin3.0-Llama-3.2-3B-q4f16_1-MLC | RickyRoscoe/Dolphin3.0-Llama3.2-3B-q4f16_1-MLC | Llama-3.2-3B-Instruct-q4f16_1-MLC |
| Dolphin3.0-Llama-3.1-8B-q4f16_1-MLC | manuel121357/Dolphin3.0-Llama3.1-8B-q4f16_1-MLC | Llama-3.1-8B-Instruct-q4f16_1-MLC |
| Dolphin-2.2.1-Mistral-7B-q4f32_1-MLC | hrishioa/Dolphin-2.2.1-Mistral-7B-q4f32_1-MLC | Mistral-7B-Instruct-v0.3-q4f32_1-MLC |
| Dolphin-2.6-Mistral-7B-q4f16_1-MLC | Leyten/dolphin-2.6-mistral-7b-q4f16_1-MLC | Mistral-7B-Instruct-v0.3-q4f16_1-MLC |
| Dolphin-2.9.2-Qwen2-7B-q4f16_1-MLC | Leyten/dolphin-2.9.2-qwen2-7b-q4f16_1-MLC | Qwen2-7B-Instruct-q4f16_1-MLC |
| SmolLM2-360M-heretic-q4f16_1-MLC | Jay0628/SmolLM2-360M-heretic-MLC-q4f16_1 | SmolLM2-360M-Instruct-q4f16_1-MLC |

**Inclusion rules.** The repository must ship `tensor-cache.json` — web-llm 0.2.87 only understands that new manifest, and repos with only the legacy `ndarray-cache.json` throw `Request failed` on the Cache API; the architecture must also match an official prebuilt model so its wasm runtime can be reused. Sizes span 0.5B / 0.6B / 1B / 1.5B / 2B / 3B / 4B / 7B / 8B.

**Runtime check.** WebGPU is available (intel xe-3lpg); the built-in `Qwen2.5-0.5B-Instruct-q4f16_1-MLC` (0.5B) and `SmolLM2-135M-Instruct-q0f32-MLC` both downloaded and loaded, so 0.5B runs. The extra models’ manifests and runtimes were verified; their downloads are affected by this machine’s flaky route to the HF CDN (`ERR_CONNECTION_CLOSED` / `ERR_CONNECTION_TIMED_OUT` / `ERR_NETWORK_CHANGED`).

Implementation: `services/local/extraModels.ts` holds the extra entries (repository + which official model’s wasm runtime to reuse); both `catalog.ts` and `engine.ts` merge the official prebuilt list with the extras. Entries without a matching runtime are dropped, so the original list is unaffected.

| Check | Result |
| --- | --- |
| Node: 165 official + 19 extra = 184 records, 19 under Unrestricted | pass |
| Browser: Settings → Local models shows the Unrestricted group | pass |
| Browser: 0.5B (Qwen2.5-0.5B-Instruct) downloads and loads | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.68 Mirror acceleration for update downloads (2.7.30)

After Settings → About finds a newer version, it no longer offers just one GitHub link: it opens a “Choose a download source” dialog listing the official GitHub address plus the 31 public mirrors Operit uses, probed and ranked fastest-usable first. Tapping a row downloads straight from that source, and “Auto select” picks the top one; when there is no APK asset it still falls back to the release page link.

**Probing happens in two tiers.** Operit uses a native `HttpURLConnection` and reads HTTP status codes directly; a cross-origin browser `fetch` only reads them when the mirror sends `Access-Control-Allow-Origin`, which most do not. So:

1. a cross-origin `fetch` with `Range: bytes=0-262143` reads 206, `Content-Type` and a sampled throughput, and can spot a fake mirror that answers 200 with an HTML error page;
2. when that fails, a `no-cors` retry (4 KiB) only confirms reachability and time to first byte — no status code.

A source counts as usable only if one of the two succeeds. The official GitHub address goes through the same two tiers, so it is always a candidate. Ranking is: usable first, then sampled throughput, then latency, then name — the name tie-break keeps the order stable between opens.

**Concurrency has to be capped.** Firing all 32 requests at once overwhelms the cross-origin preflight: with 32 concurrent requests even mirrors that clearly send `Access-Control-Allow-Origin: *` failed, while limiting it to 8 let the same mirrors report their status. Each probe has a 4-second timeout whose abort also interrupts the body read, so a slow mirror cannot hang the dialog.

**The download action.** On desktop `window.open` opens a new tab and lets the browser download; in the Android shell `window.open` never reaches `shouldOverrideUrlLoading`, so it uses `window.location.assign` to navigate the main frame, which is intercepted and handed to the system browser (the same trick as the WebVM terminal’s “online version”).

Implementation: `services/updateMirror.ts` (mirror list, probing, ranking, opening the download) + `components/settings/UpdateSourceDialog.tsx` (the dialog).

| Check | Result |
| --- | --- |
| Node: official + 31 mirrors = 32 candidates, usable ones ranked first | pass |
| Browser: Check for updates → Download → dialog lists 32 sources and probes them | pass |
| Browser: Auto select opens the fastest source | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.69 Preset-reply switch and auto-disturb on 403 (2.7.31)

**Preset reply is copied straight from the Custom chain of thought card.** The composer's “Preset reply” card now uses that whole layout: 380px panel / 16px radius / 14px padding, a 24px header (title + switch), a textarea with min-height 112px / 10px radius / 13px font, and the same action row of text buttons plus a right-aligned button group — all from the same tokens. Measured at 1280 and 390 wide, both cards have identical panel, header and textarea geometry.

- Opening the card **does not focus the textarea**, so tapping it on a phone no longer pops the IME (`document.activeElement` stays on the trigger);
- turning the switch off **does not dim** the composer button; the card's status line reads “Preset replies are off; turn them on to stage a reply.”, the textarea stays editable, and pressing “Stage” is refused with that message;
- `stageReply` / `peekStagedReply` / `consumeStagedReply` all check the switch first: nothing new can be staged, and an already staged reply is **suspended but not consumed**, so it still works after turning the feature back on;
- Settings → Jailbreak shows the same switch next to the “Preset reply” title, so both places stay in sync.

**Mobile tool row.** On phones the second row (auto-jailbreak / obfuscation / chain of thought / smart search / deep thinking / preset reply) used to scroll horizontally, pushing the last item off-screen (at 390px the container's `scrollWidth` is 515 and the button sits at x=454). It now wraps, so all six chips are visible at 390px and 320px.

**Auto-disturb on 403.** Settings → Search poisoning gains a switch (off by default). A 403 fails the whole request, so there are no search terms yet — the app rewrites **the current user message** instead:

- the user's text is rewritten with the current input-obfuscation technique and intensity and replaces the user message of that request (history and the session still store what the user actually typed);
- the request is retried automatically, up to 3 times, with a different obfuscation technique each time (leetspeak → unicode → zero-width → mixed case → full-width → spacing → phonetic → random) so the retries are not identical sends;
- every retry raises a toast: “403: rewrote the message and retried (N / 3)”;
- when not a single trigger word matches, the whole message is rewritten word by word (`obfuscateText`) so each retry really differs from the last;
- local models are excluded (there is no server-side safety policy).

Implementation: the three gates in `services/chat/stagedReply.ts` plus the header switch in `components/chatInput/StagedReplyPanel.tsx`; the 403 retry lives in the retry loop of `services/chat/store.ts`, with the rewriting and technique rotation in `services/searchPoison.ts` and `services/unrestricted/parseltongue.ts`.

| Check | Result |
| --- | --- |
| Node: off refuses staging; a staged reply is suspended, not consumed | pass |
| Node: 403 disturb defaults off and parses; technique rotates per attempt; rewrites even without trigger words | pass |
| Browser: both cards match in panel / header / textarea geometry (1280 and 390) | pass |
| Browser: opening the card does not focus the textarea; the trigger keeps its opacity when off | pass |
| Browser: preset-reply button on screen at 390 / 320, switch works | pass |
| Browser: three retries after 403, each rewrite different, with a toast | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.70 Model picker no longer squeezes out cloud models (2.7.32)

In the composer's model picker, local models are listed first and the DeepSeek cloud models come after. **With three or more local models the cloud models were pushed out of view**, making them hard to select.

**Root cause.** The local group (`.section`) was written as `max-height: 42%`, but the panel is `height: auto` with an inline `max-height`, so that percentage resolves to no cap; the local group then grew to its full content height. It also had `flex-shrink: 0`, so it refused to shrink, while the cloud list (`.list`) had `flex-shrink: 1` and got crushed:

| Local models | Local group height | Cloud list height | Cloud models |
| --- | --- | --- | --- |
| 0 | 73px | 130px | both visible |
| 3 | 231px | **17px** | V4 Pro pushed off-screen |
| 5 | 363px | **0px** | both invisible |

**Fix.** Drop the dead percentage cap; both groups now use `flex-shrink: 1` + `min-height: 0` and scroll internally, and the cloud list gets a pixel-based minimum height (132px, about two rows) so the DeepSeek cloud models always keep two rows no matter how many local models there are. When the local group's content exceeds the available height it scrolls on its own instead of crushing the cloud list.

Measured with 3 and 5 local models, the cloud list stays at 132px and both `DeepSeek Flash` and `DeepSeek V4 Pro` remain inside the clip; with 0 local models the panel collapses as before, and there is no horizontal overflow at 390 / 320 wide.

| Check | Result |
| --- | --- |
| Browser: both cloud rows in view (clip-verified) with 3 / 5 local models | pass |
| Browser: panel does not overflow with 0 local models, cloud normal | pass |
| Browser: no horizontal overflow at 1280 / 390 / 320 wide | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.71 Fixing a few hidden bugs (2.7.32)

Three hidden bugs were found and fixed along the way:

- **The preset-reply “staged” badge now follows the feature switch.** Turning the switch off used to leave the button showing the “staged” badge, but `consumeStagedReply` already refuses under the switch, so the next message silently called the real model (billing). The `staged` badge now also checks `stagedReplyEnabled`: turning the switch off clears it immediately and turning it back on lights it up again.
- **The badge clears when the preset expires after 10 minutes.** The old `staged` check used `Date.now()`, but a zustand selector only re-computes on store change, so the badge stayed lit after expiry and the user thought it was still armed. An expiry timer now forces a re-render so it clears at the same moment `peekStagedReply` stops honouring it.
- **The 403 auto-disturb no longer burns retries.** Some techniques are idempotent on text already rewritten with the same technique (e.g. inserting thin spaces again), and when `disturbed` equalled the original the whole retry chain aborted (`DISTURB_403_RETRY_LIMIT`'s last two attempts never ran). `disturbUserMessage` now falls back to inserting a zero-width space per character when idempotent, so every resend really differs; the 403 disturb also only fires on a fresh request (before any client-tool round) so it never swaps the question after tool results were built around the original.

| Check | Result |
| --- | --- |
| Browser: turning the preset switch off clears the badge immediately, on restores it | pass |
| Node: idempotent technique still yields a changed result every call | pass |
| Node: 403 disturb config and technique rotation unchanged | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.72 A security and consistency maintenance round (2.7.33)

A full-project audit was run and the findings fixed, all without changing existing behaviour.

**Security**

- **Unkernel reset page no longer destroys host data** (`public/unkernel/reset.html`): it used to delete **every IndexedDB on the origin** (including `chat-demo` — all chats/attachments), `localStorage.clear()` (API key + settings) and unregister **all** service workers (including WebVM's cross-origin-isolation shim). It now only touches unkernel's own `kwdisk:*` / `kwsnap:*` stores and the `/unkernel/`-scoped worker.
- **Search-poisoning ReDoS guard** (`searchPoison.ts`): user regexes were compiled as-is; `(a+)+b` backtracks for tens of seconds on 24 chars, freezing the settings dialog and re-freezing every send since the config persists. An adversarial probe (multiple inputs, 30 ms budget, cached per pattern) now disables catastrophic patterns, and the settings page flags "invalid regex" vs "ReDoS risk" in red (`patternStatus`).
- **SSRF gaps closed** (`netProxy.ts` / `url.ts` / `agent/tools.ts`): (1) custom mode with an empty proxy URL fell through to unchecked direct/native — now every non-custom-proxy route is checked; (2) direct and `fetch_webpage` used `redirect:'follow'`, so a public host 302-ing to a private address bypassed the entry check — now redirects are followed manually and each hop re-checked (≤5); (3) `isBlockedWebHost` now catches nip.io/sslip.io-style "IP in the first label" hosts and the `::ffff:7f00:1` hex-mapped IPv6 form.
- **Workspace ZIP import expansion cap** (`workspace/archive.ts`): `unzipSync` had no limit, so a 100 KB archive declaring gigabytes blew up the main thread. A central-directory pre-scan now rejects by declared total / per-file / count before inflating.
- **APK large-export guard** (`MainActivity.java`): the base64 bridge turned the whole file into one JS string then a Java String; hundreds of MB OOM-crashed the process. Over 128 MB is now refused with a "use a browser" toast.
- **APK proxy truncation now explicit** (`LocalServer.java`): POST body >4 MB returns 413; a response >8 MB no longer silently truncates (curl used to write a short file and report success) — it returns 502.

**Consistency / deadlock**

- **Tool-approval stop un-deadlocks** (`runTool.ts` / `approval.ts`): `await requestToolApproval` ran before the abort listener was wired, so pressing Stop with the dialog open left the await unsettled and the session stuck in streaming forever (Stop dead, delete/import hung). The abort listener is now attached before the await, resolving the request as rejected on stop; `cancelAllToolApprovals` is also wired into `replaceHistory`'s global teardown. The "remember this session" checkbox was inert (no caller passed `rememberKey`) and is now wired (except gesture-required clipboard tools, which must re-read each click).
- **Refusal gate covers every send path** (`store.ts`): a shared `perturbAndCheckRefusal` is now used by `sendMessage` / `regenerateReply` / `editMessage` — regenerating or editing a keyword-matched question used to send content the app promised never to transmit, and the edit path never applied input perturbation.
- **Title accounting inverted fix** (`store.ts`): when the first turn never received a server title, `titleRequests` stayed set, so that turn's usage was never recorded and every later turn re-flagged it — a whole session could vanish from the ledger and daily budget; memory extraction was gated on the same flag. Usage is now always recorded and extraction no longer gated by the title flag.
- **Disturb retry start** (`store.ts`): the first 403 retry now uses the next technique in the rotation (`attempt+1`) instead of the configured one that likely produced the 403.
- **Auto-jailbreak retry keyed per session** (`store.ts`): `autoRetryOverride` became a `Map<sessionId,string>` so concurrent sessions no longer steal/overwrite each other's combo.
- **File re-upload counter separated** (`store.ts`): re-upload retries no longer share `attempt` with tool rounds / 403 retries, which could exhaust the budget early.
- **WebLLM worker hang guard** (`engine.ts`): web-llm's worker only wires `onmessage`, no `onerror`, so `engine.unload()` could await forever after a crash and freeze the settings page; `unloadModel` now has an 8 s deadline.
- **Local-model memory extraction fixed** (`engine.ts` / `stream.ts`): `generate()` ignored the caller's model override and read `settings.model`, so cloud-chat extraction with the remembered local model sliced a cloud model name into a garbage id and silently failed; `generate` now accepts and honours `model`.
- **WebVM boot generation guard** (`webvm/session.ts`): a stale boot wrote devices into module globals after stop/new-boot, could null the live instance, and cleared `bootPromise` early (defeating dedupe → possible double CloudDevice + double mount). Devices are now built locally and published only by the latest generation, with catch/finally generation-checked.
- **Download-source confidence tiers** (`updateMirror.ts` / `UpdateSourceDialog.tsx`): `no-cors` only proves reachability and used to mark 404/error pages "usable"; probes now carry a `tier` (cors-verified vs reach-only), verified sources rank first, and reach-only rows are labelled "reachable only (content unverified)".

**Other**

- **Restore-defaults fills 3 keys** (`settings.ts`): `resetSettings` omitted `memoryBankTagExpansion`, `attachmentLargeText`, `attachmentLargeTextInline`, leaving memory and storage inconsistent until reload.
- **Mirror probe TIMEOUT label** (`updateMirror.ts`): the abort reason is `TimeoutError`, not `AbortError`, so the old branch never hit and the UI showed the raw "Request timed out"; both are now labelled TIMEOUT.
- **CJK long-transcript summaries no longer always truncated** (`summaryPrompt.ts`): the prompt demanded 10–15k characters but output was capped at 6000 tokens (~4–6k Chinese chars); the wording now matches the cap.

| Check | Result |
| --- | --- |
| Node: nip.io/sslip.io and hex-mapped IPv6 blocked, public addresses not | pass |
| Node: ReDoS regex disabled, invalid flagged, normal regex passes | pass |
| Node: workspace ZIP round-trips, declared-oversize rejected before inflate | pass |
| Node: verified sources rank above reach-only | pass |
| Browser: send / edit / regenerate all work, no pageerror | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` (87) / `pnpm build` | pass |

### 3.73 Sidebar archive and developer diagnostics (2.7.34)

- **Conversation archive in the sidebar**: archive/unarchive actions are available from each conversation’s menu. The sidebar switches between active conversations and an Archived list; archived content remains in IndexedDB, is not deleted, and the archived flag travels with session metadata through backups/imports. Pinning, timestamps, messages, and attachments are unchanged.
- **Developer tools → Session data diagnostics**: displays the active conversation’s locally stored session object as formatted JSON, with ID, update time, and message count. This makes the exact content retained by the app inspectable without altering it.
- **Developer tools → Statistics**: lists each assistant step with its turn/step index, model, reported context/input tokens, output tokens, cache-read usage, locally recorded model time, client/server tool-call count, and estimated model/tool cost. Server tool-call cost follows the existing search-free setting; model cost uses the app’s pricing and request timestamp. Missing usage and timing are shown as unavailable rather than inferred.
- **Two-row sidebar footer**: Docs / Lab / Developer tools / Settings now render as a 2×2 grid; the NanoVM / WebVM / Unkernel entries stay full-width rows as before.
- **Icon de-duplication**: Developer tools switched to a code-brackets `</>` icon (it used to share NanoVM’s terminal icon) and Preset reply switched to a bubble-with-bolt icon (it used to share the Role robot icon); neither now duplicates a neighbouring icon.
- **Mobile developer-tools overflow fixed**: the dialog caps its height with the dynamic viewport (`dvh`, `vh` fallback) and scrolls its content internally, so long JSON no longer spills past the browser toolbar.

| Check | Result |
| --- | --- |
| Node: archived flag normalizes and appears in session summaries; legacy sessions remain unarchived | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.74 Conversation-following titles and aligned location settings (2.7.35)

- **Conversation-following titles (ported from DeepSeek Harness)**: added a toggle in **Settings → General** (off by default). When enabled, sending or editing a user prompt collects all non-empty user messages on the active branch as JSON and runs a lightweight auxiliary title call (`deepseek-flash` with thinking disabled and `max_tokens: 64` recorded in the usage ledger for cloud chats, or the active local engine with thinking disabled):
  - When an auto-generated title already exists, it is passed as `currentTitle` so the model keeps it verbatim unless the main topic or task materially shifts.
  - Sessions renamed manually by the user (`titleSource: 'user'`) are pinned and never overwritten; in-flight title requests are superseded and aborted by newer prompts or manual renames.
  - Inputs over 4096 UTF-8 bytes are skipped rather than truncating history, and failures preserve the existing title (falling back to the first 24 characters only when a session still has no title).
- **Location input bar alignment**: fixed the Location setting in General settings where the label sat too close to the dropdowns and the top selector row (`justify-content: flex-end`) was indented relative to the custom-location input below it. The label now takes its own header line and the selector row and custom-input row align flush left-to-right.

| Check | Result |
| --- | --- |
| Node: message collection, 4096-byte budget rejection, user-rename pinning, emphasis/control cleanup | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` | pass |

### 3.75 Telemetry group: reminder forgery, safety level, cloud attachment cleanup (2.7.36)

- **Settings → Telemetry (new group, signal-tower icon)**: the per-turn user metadata now lives in one place, and every switch defaults to the previous behavior:
  - **Forge latest_reminder**: the official format is `<date>,<weekday>,<location>,<platform>,<language>` ([latest_reminder guide](https://api-docs.deepseek.com/zh-cn/guides/latest_reminder.md)). When on, you can replace the date (YYYY-MM-DD picker), the location (free text; commas and newlines are still folded to keep the five-field structure), the language (20 common entries copied verbatim from the official list) and the platform (Web / App). **The weekday is never hand-typed: it is derived with `Intl` from the forged date in the forged language**, so it can’t miss the server’s accepted spellings. Empty date / language / location fall back to the real date, the UI language and the General-settings location; the group previews the exact string that will be sent and offers a Restore-defaults button clearing the four fields; the global Reset settings also clears them. **When search poisoning is enabled its custom date and location win and forgery does not apply** — the two features never fight.
  - **Safety check level**: `safety_check.level` officially accepts only `high` / `low`, and **low is exactly the same as omitting the field** ([safety guide](https://api-docs.deepseek.com/zh-cn/guides/safety.md)). Default `high` keeps the status quo; with unrestricted mode or “skip safety check” on the field is dropped entirely (equivalent to low) and the picker is greyed out with a hint — the skip switch always outranks this selector.
  - **Safety-token billing made visible**: per the official guide, moderation tokens from `high` are billed as output — already included in `output_tokens` and separately listed in `usage.output_tokens_details.safety_tokens`. `MessageUsage` now carries that field and the ledger upgrades to v3 with a `safety` dimension: the session stats dialog appends a “Safety review” row after Output (only when non-zero), and the account page’s 30-day hint shows “· reviewed X”. `usageCost` is unchanged — moderation tokens already price at output rates, double counting would inflate the bill; choosing `low` removes that cost source. Also documented per the official rules: a 400 from rejected input still bills input tokens at cache-hit prices, and tokens consumed before a refusal stay billed.
  - **No Referer to the API**: requests to the configured API origin (chat, files, speech, model list, balance) get `no-referrer`, hiding the deployment domain; `Origin` and `User-Agent` are browser-imposed and cannot be stripped from scripts (stated plainly in the group intro).
  - **Delete cloud attachments with the session**: deleting a session now calls `DELETE /anthropic/v1/files/{file_id}` for attachments no other session still references (`deleteFile` existed but was never called); shared copies stay, failures are silent, local originals are unaffected.
- **Data management → API key guide**: a card below the key input points to `platform.deepseek.com` → “API Keys”, stressing the key never leaves the device.
- **Deliberately untouched**: server tool declarations (`deepseek_web_search` / `deepseek_read_url`), the `usage` fields and cache counters — forgery and anti-tracking act on request-content metadata only, never on billing or tool protocol.
- **Live results (valid key, 36 cases)**: `scripts/telemetry-live-check.mjs` runs 16 edge cases plus a 20-language forgery matrix through the real `createLatestReminder` path. Findings: (1) **the server strictly validates the weekday** — `2026-12-01,星期五,…,中文` is a 400 echoing the expected `星期二`, which makes deriving the weekday via `Intl` from the forged date + language the only safe design (it is never hand-typed); (2) **capitalisation**: Russian / French / Spanish / Italian / Portuguese / Polish require a capitalised first letter (`вторник` → `Вторник`), and Portuguese expects `Terça-feira` — only the first letter, hyphen segment stays lowercase; the builder normalises accordingly with unit tests; (3) the location segment genuinely **accepts commas** (`甲区,乙路` passed; the server anchors the first two and last two fields), though this app still folds commas conservatively; (4) future dates (2031), arbitrary place names, `App` and empty locations are all accepted; (5) invalid platform, unlisted language, fewer than five segments and `level` outside low|high all 400 with explicit messages.

| Check | Result |
| --- | --- |
| Node: forgery date parsing / invalid fallback, weekday derived from forged language, comma folding, language whitelist, disabled = zero impact | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` (100) | pass |
| `scripts/telemetry-live-check.mjs` (valid key) | all 36 cases as expected: the 20-language matrix fully accepted, invalid fields all 400 |

### 3.76 Sidebar New-chat splits in two: Beta prefix continuation and FIM completion (2.7.37)

- **Two-button sidebar header**: the single “New chat” button becomes a row of two (left “New chat”, right “Beta”, flex 1.4:1, `white-space: nowrap` so mobile never truncates to an ellipsis); the collapsed rail gains the matching flask icon. “Beta” opens a two-card dialog whose choice is persisted as `Session.betaMode` (`prefix | fim`, carried into the sidebar summary with a β mark; normalization cleans the field like `titleSource`).
- **Conversation prefix continuation (`POST /beta/chat_prefix_completion` — `/beta/chat/completions`)**: the composer gains a “reply starts with” field (`draft.betaPrefix`, never trimmed so ` ```python ` openings keep their newline); the request ends with `{role:'assistant', content, prefix:true}`. Live findings drove the implementation directly: the response omits the prefix, so UI and storage join “opening + continuation”; `prefix:true` 400s outside `/beta`; an empty prefix is legal. Thinking follows the global strength slider (`reasoning_effort` maps to low/medium/high/max, level 0 sends an explicit `none`, `reasoning_content` becomes a thinking block), sampling parameters ride only when thinking is off; **measured follow-up**: whenever `prefix:true` rides in messages the server silently disables thinking (`reasoning_tokens = 0` regardless of thinking or effort=max), so a filled opening forces `none` and the composer hints “leave the opening empty to think”, history is replayed as OpenAI messages (text only, consecutive same-role merged), and regeneration reuses the stored `betaPrefix`. The custom system prompt is the only prompt pipeline that carries over; jailbreak / injection / poisoning / memory / tools stay out of Beta turns.
- **FIM completion (`POST /beta/completions`)**: the main box is the prompt, an optional second field is the suffix (`draft.fimSuffix → UserMessage.fimSuffix`, whitespace preserved); the reply is exactly the fill. Per the official docs a single call tops out at 4K, so max_tokens is clamped to `min(settings.maxTokens ?? 4096, 4096)`; temperature / top_p follow settings, no thinking.
- **Shared plumbing and guards**: neither Beta mode accepts attachments (send-time and paste guards with a toast); models outside the whitelist fall back to `deepseek-flash`; stop, branches, version switching, question editing (suffix/opening carried), archive, pinning, search, export and titling (fallback title or conversation-following titles) all behave like normal sessions; the AbortController registers in the same `streaming` map, so stop and cleanup reuse the main path.
- **Billing parity**: `toMessageUsage` maps OpenAI usage (`prompt_cache_hit/miss`, `completion_tokens`, `prompt_tokens_details.cached_tokens`) into the app's `MessageUsage` (cache_creation stays 0), reusing the 2.7.36 `safety_tokens` channel; `parseBetaChunk` normalizes both streams into `text | reasoning | finish` events, ignoring `[DONE]` and junk frames. Mapped usage flows straight into `noteLedgerUsage` / `noteDailyUsage`, so the ledger, stats and round costs do not distinguish sources.
- **Module split**: both flows reuse the existing WHATWG SSE decoder (OpenAI streams have no `event:` names and end with `data: [DONE]`); the pure helpers (usage mapping, frame parsing) moved to `src/services/api/beta.ts` so Node's strip-only TS loader can test them (client.ts top-level classes use constructor parameter properties), and client re-exports them next to the stream functions.
- **Live validation**: full streaming integration with a valid key — prefix continuation (30 frames, natural handoff from “因为阳光进入大气层后”, finish=stop, usage landing) and FIM (46 frames, fill inserted exactly between prompt and suffix); the non-beta `prefix` 400 message confirmed against the docs.

| Check | Result |
| --- | --- |
| Node: SSE frame parsing (deltas / reasoning / finish+usage / DONE / junk), usage mapping (details and cached_tokens fallback, safety), betaMode & suffix/opening normalization | pass |
| Live: end-to-end streams for prefix continuation (thinking without an opening, forced none with one) and FIM | pass (continuation joins correctly, prefix absent from response) |
| `pnpm type` / `pnpm lint` / `pnpm test` (105) | pass |

### 3.77 Share links: official-style round selection, URL fragments and third-party paste (2.7.38)

- **What the official share flow actually requires**: reading `chat.deepseek.com`'s `main` bundle surfaced `/api/v0/share/create`, `/content`, `/list`, `/delete` and `/fork` plus the `#/share/:id` page. Live probes showed `share/create` only accepts a web login session (an API key returns `40003 INVALID_TOKEN`; a bare curl is stopped by the WAF with `Request Blocked` until browser headers are added), and `share/content` is public but sends **no CORS headers**, so a cross-origin `fetch` from this site is blocked. Creating real DeepSeek share links with an API key is therefore impossible; the feature is reproduced inside this app instead.
- **Entries and selection mode**: the chat header gains a share icon (same button in the mobile header), the sidebar session “…” menu gains “Share”, and every reply’s action bar gains a share icon (matching the official reply toolbar; it enters selection mode with that round preselected). Both switch the chat into selection mode: the header becomes “Select conversation / Cancel”, every question gets a round checkbox that selects the question plus its replies, assistant messages follow their round's highlight, and the composer is replaced by an action bar showing “N conversation rounds selected”, “Select all / Clear selection” and “Create and copy”. Sharing is blocked while a reply is still streaming (“Still generating — share once this round finishes”).
- **URL fragment (default)**: `encodeSharePayload` turns visible messages into `{v,t,at,m[]}` (text and thinking only), deflates them with `fflate deflateSync(level 9)` and base64url-encodes the result behind a `z` flag (falling back to `j` + plain base64url when compression does not help). Links look like `https://site/#/share/d/<payload>`; the content lives only in the fragment, so static hosting and local APK files both work and nothing is sent to a server. One round is typically 1–2 KB; links above `SHARE_MAX_URL_CHARS` (16,000 characters) are refused with a “select fewer rounds” toast.
- **Third-party paste**: `uploadPaste` POSTs the same payload with `Content-Type: text/plain` to `sharePasteEndpoint` (default `https://api.pastes.dev/post`), reads back `{key}` and builds the read address, producing links like `#/share/r/<base64url(paste url)>`; payloads above `SHARE_MAX_PAYLOAD_CHARS` (1,000,000 characters) are refused. Service selection was measured: pastes.dev reflects the origin on POST and returns the raw text on GET (CORS passes), while catbox sends no CORS headers, litterbox is blocked by BunkerWeb with 403, and 0x0.st has stopped uploads — hence pastes.dev as the built-in service, with the endpoint still configurable.
- **Reading and allowlisting**: the share page parses the route, decodes `data` directly, and for `remote` first checks `isAllowedPasteUrl` (pastes.dev, api.pastes.dev and the configured host only) before `fetchPaste` (`no-referrer`, tolerating a `{"content": ...}` wrapper). `normalizeSharePayload` validates version, roles, per-turn lengths and counts, so malformed payloads land on “This link is no longer valid”; network failures show “Network error, please try again later”.
- **Share page and import**: read-only rendering (a “Shared conversation” badge, the AI-content warning, thinking collapsed inside `<details>`, copyable code blocks, the existing Markdown / KaTeX pipeline), with no API key read, no model request and no local writes. “Continue chat” calls `importSharedSession`, which rebuilds message ids, drops usage and stores a new local chat, then switches to it so you can keep typing; “Open app” just clears the hash.
- **Telemetry**: Settings → Telemetry gains a “Share links” group — backend (URL fragment / third-party paste), share site address (empty means the current page address; APK and local files need a public site), and the paste endpoint (shown only for the paste backend), with a note on the read allowlist. All three defaults preserve previous behaviour.
- **English UI gaps closed**: the Unkernel Linux agent-tool list rendered the Chinese `label` / `summary`; it now reads `labelEn` / `summaryEn` from the locale. The workspace character counter, relative dates in conversation search, the tool-approval “no parameters” hint and the tool-artifact truncation note follow the language too.
- **Settings layout**: the encrypted-share row is now “label + select on one line, description in its own block”; the select is capped at 260px, descriptions wrap with `pre-wrap`, and the long algorithm names were shortened to AES-256-GCM / RSA-OAEP-3072 / ECDH P-256 / ML-KEM-768 (post-quantum), so the description no longer collapses to a dozen characters per line and the note box stops overflowing the dialog.
- **Verification**: Node tests cover codec round trips, compression flags, malformed payloads, validation, per-round selection, route codec, site-address resolution and paste-host allowlisting; Playwright runs the full flow at 1280×900 and 390×844 (open share page → continue chat → share icon → select all → create and copy → clipboard matches → reopen the link), and the paste backend was exercised against the live service (`#/share/r/...`, correct title, no error state).

- **Encrypted sharing (POC, modelled on enclosed)**: Settings → Telemetry gains “Encrypted sharing”. With a paste backend the compressed payload is encrypted locally before upload, so the paste service stores ciphertext only and the key lives in the link’s # fragment. All four algorithms protect the same AES-256-GCM content key — `aes-gcm` (key directly in the fragment), `rsa-oaep` (RSA-OAEP-3072 + SHA-256 wraps the content key; private key in the fragment, wrapped key in the body), `ecdh-p256` (ephemeral P-256 pair, HKDF-SHA-256 derivation; public key in the body, private key in the fragment), `ml-kem-768` (FIPS 203 post-quantum KEM, pure-JS from `@noble/post-quantum`; KEM ciphertext in the body, decapsulation key in the fragment). AES-GCM binds the algorithm id into the AAD, so tampered bodies or a swapped algorithm fail authentication; insecure combinations (RSA-PKCS#1 v1.5, 1024-bit RSA, ECB, MD5/SHA-1) are not offered. Links look like `#/share/e/<b64url(envelope)>`, carrying only the paste URL, algorithm, key material, burn flag, expiry and a random id; measured lengths: AES 246, ML-KEM 4,459 and RSA 3,382 characters.
- **Access passwords and expiry (POC)**: creating an encrypted share opens “Share options”, where an optional password lets a key derived via PBKDF2-SHA256 (210,000 iterations, random 16-byte salt) encrypt the link’s key material; the password is neither uploaded nor placed in the link, and readers must type it correctly to decrypt (measured password link: 6,002 characters; a wrong password shows a retry message). Expiry can be 1 hour / 24 hours / 7 days / 30 days / never; the timestamp goes into the payload and the envelope, and the share page checks it before fetching (sealed) or rendering (fragment). Backdating the envelope’s expiry makes the page show “This link has expired”. Both checks are client-side: the paste service has no expiry or deletion API and the link itself still exists.
- **Share storage service**: the Telemetry “paste endpoint” becomes “storage service + address”. The default is **enclosed**: through your own proxy Worker (`https://worker.fur0.com`, editable) it calls enclosed.cc’s `POST /api/notes` / `GET /api/notes/{id}`; the UI expiry maps to `ttlInSeconds` (1 hour / 24 hours / 7 days / 30 days, with “never” sent as the server cap of 30 days — the API accepts 600 to 2,592,000 seconds) and burn-after-reading maps to `deleteAfterReading: true`, so **expiry and one-time reads are enforced by the server**. Alternatives remain **pastes.dev** (no token), **GitHub Gist** (a gist-scoped token creates a public gist; supports overwrite and delete but no expiry) and a **custom service** (pastes.dev-compatible). Gist shows a token field and a creation link; enclosed / custom show their address fields, and existing custom-endpoint configs migrate automatically.
- **Service screening**: `tmpfiles.org` uploads but its download page has no CORS, `filebin` deletes but reads hit a bot interstitial, `litterbox`/`catbox` reject the uploader (412), `jstash` blocks browser writes via CORS, `jsonblob` is blocked by Cloudflare WAF, `kvdb.io` needs an email to create a bucket, `0x0.st` disabled uploads, `paste.rs` has no CORS, `hastebin` requires a token, `dpaste` has no CORS and `yopass` returns 405 to the API — none of them are offered as built-ins, so no option is a guaranteed failure; the custom service remains the entry point for self-hosted setups.
- **Burn after reading (POC)**: the first successful decryption writes a burn mark into local storage (`chat-demo:share-burned`, capped at 200 entries) and the same browser shows “This link has been burnt” afterwards. A live probe showed pastes.dev answers `DELETE` with 405 (`allow: GET`) and offers no deletion API, so another device can still open the link — true one-time deletion needs a backend, which is exactly the job enclosed’s server does. Encryption and burning are paste-only; for URL fragments both settings grey out with a “the link is the content” note.
- **Acknowledgement**: the approach and key placement follow enclosed (<https://github.com/CorentinTh/enclosed>, MIT); credited in the changelog footer, the licence/acknowledgement page and the README.

| Check | Result |
| --- | --- |
| Node: codec / validation / per-round selection / routes / site address / paste allowlist (9) | pass |
| Node: encryption round trips (AES / RSA / ECDH / ML-KEM), tampering, wrong keys, algorithm mismatch, sealed routes, burn marks, password round trip, expiry rules, Gist and enclosed parsing / upload bodies (16) | pass |
| Browser: three algorithms create → read → reopen after burning | pass (ML-KEM 4,459 / RSA 3,382 / AES 246 chars, no page errors) |
| Browser: encryption + access password (wrong / right) and an expired link | pass (6,002-char password link, expired state rendered) |
| Browser: enclosed plain and encrypted shares, each opened twice | pass (first read renders, the second hits the server-side delete: “burnt” for encrypted, “does not exist” for plain) |
| Browser: share page, selection mode, create-and-copy, clipboard and link round trip on desktop and mobile | pass |
| Browser: live third-party paste upload and read-back | pass (pastes.dev) |
| `pnpm type` / `pnpm lint` / `pnpm test` (130) / `pnpm build` | pass |

### 3.78 Default share site and APK support (2.7.39)

- **New proxy address**: the enclosed proxy now defaults to `https://worker.fur0.com` (a faster route from mainland China) and remains editable; the share site address stays `https://chat-unrestricted.fur0.com`, because it must point at a host that serves the app itself — pointing it at the Worker would make share pages 404.
- **Default share site**: Settings → Telemetry → Share links → Share site address now defaults to `https://chat-unrestricted.fur0.com` (still clearable, which falls back to the current page address). Inside the APK the page origin is `http://127.0.0.1:18765`, so links used to point at the device itself; now they point at the hosted site out of the box.
- **APK support**: the Worker allowlist gains `http://127.0.0.1:18765` (http scheme, no path, no trailing slash), so enclosed uploads and reads work from inside the app. When enclosed is unreachable (origin not allowed, offline, or a Worker error) the share falls back to pastes.dev and a toast states that server-side expiry / deletion does not apply and burning is marked locally; link format and the read path are unchanged.
- **Verification**: `dist/` was served from `127.0.0.1:18765` to emulate the APK origin, running “import share → share from a reply → create and copy → open same origin → reopen”; the generated link points at the hosted site and the fallback notice appears when enclosed is down.

| Check | Result |
| --- | --- |
| Node: enclosed TTL / read parsing / upload body, default site, fallback branch | pass |
| Browser (127.0.0.1:18765 as APK): create, open, reopen, fallback notice | pass |
| `pnpm type` / `pnpm lint` / `pnpm test` (130) / `pnpm build` | pass |

### 3.79 APK dark mode, back gesture and startup fix (2.7.40)

- **Following the system dark mode**: the APK gains `res/values-night/styles.xml` so the window background, status bar and navigation bar turn dark at night with inverted icons; `MainActivity` no longer hardcodes white and `onConfigurationChanged` (the manifest already declares `uiMode`, so toggling night mode does not recreate the Activity) re-applies the bars and the WebView background. On the page side a native bridge injects `window.__dshNightMode` (1 dark / 0 light) and dispatches `dsh-night-mode`; with the theme on “Follow system”, `theme.ts` prefers that value, so even WebViews with unreliable `prefers-color-scheme` switch correctly. Manual light/dark settings still win over the system.
- **EADDRINUSE after backing out fixed**: the local asset server is now a process-wide singleton (`LocalServer.obtain`). Previously backing out called `finish()` while the process usually stayed alive; relaunching immediately made the new Activity `bind` before the old instance closed its listening socket, producing “bind failed: EADDRINUSE (Address already in use)” on the error page. Activity destruction no longer closes the server; a failed bind first retries briefly, then probes `127.0.0.1:18765/index.html` for the app’s injected marker and adopts the running instance if found. The error page only appears when a foreign process really owns the port (its wording and dark styling were updated too).
- **Back gesture unwinds one layer at a time**: a new `src/services/nativeBack.ts` handler stack is queried by the native back key through `window.__dshNativeBack()`; the most recently activated overlay consumes it first — share selection mode (same as the header “Cancel”), the shared page (back to the app), the sidebar drawer, docs / lab, then the topmost modal (same layering as Esc) — and only then web history, and finally the app itself. Browsers never call the stack, so nothing changes there.
- **Share selection page matches the official design**: checkboxes change from one round dot per question to **a square checkbox beside every message** (question and answer both show one; tapping either box or the whole row toggles the round); in selection mode the question bubble becomes a left-aligned rounded rectangle and message action bars hide, matching the official screenshot; the bottom bar becomes a “Select all” checkbox on the left and a primary “Create share link” button with a link icon on the right (renamed from “Create and copy”; behaviour unchanged — clipboard plus dialog).
- **In-app docs “Share links” now translated**: the English chapter had been misplaced inside the Chinese document array, so the Chinese UI showed an extra English section while the English document had no share chapter at all. The Chinese document now keeps only “分享链接”, the English document gains the matching “Share links” chapter, both updated for the 2.7.40 selection page and Worker defaults, and the platforms chapter documents APK dark mode and the back gesture.

| Check | Result |
| --- | --- |
| Playwright (390×844 mobile viewport): per-message checkboxes, row tap, select all, bottom bar, `__dshNightMode` dark switch, back gesture across 7 layers (selection, drawer, settings, dialog, shared page, docs), zh/en doc chapters | 25/25 pass |
| `node --test` (133 incl. 3 new nativeBack stack tests) / `pnpm type` / `pnpm lint` | pass |
| javac (minSdk 24 / target 34) and signed APK build | pass (versionCode 310) |

### 3.80 Distro image repair layer (2.7.41)

- **The problem chain**: the production site sits behind Dooki CDN, whose Range answers were measured to be broken — `bytes=0-262143` comes back as 262650 bytes (correct prefix, extra tail), every other range returns the same misaligned 15250-byte slice, and `Content-Range` even claims a wrong total; downloads without Range are perfectly correct. unkernel reads `.erofs` images in 256 KiB Range chunks, so boot stops at “longer than asked” / “server does not support Range requests”. 307-redirecting `/unkernel/` to raw.githubusercontent.com was tried: raw’s Range handling is exact, but it serves HTML/JS as text/plain with X-Frame-Options: deny, so the page itself cannot load; redirecting only the distros fails too — browsers do carry Range across the cross-origin redirect and raw does return an exact 206, but cross-origin responses hide `Content-Range` from page scripts (raw sends no Access-Control-Expose-Headers), which is what the loader needs for the total size.
- **The repair layer**: a new `public/unkernel-distro-sw.js` (scope `/unkernel/`, registered by `ensureDistroSw()` at app start and when the panel opens; skipped in the APK and insecure contexts). It intercepts only `/unkernel/distros/*.erofs`: the first request downloads the whole image without Range (full downloads are correct on every CDN) and caches it in Cache Storage (file names carry content hashes, so entries never go stale); every later Range request is served as an exact local `206 + Content-Range + Accept-Ranges` slice. Everything else passes through untouched, so coi-sw (scope `/`) and vm-sw (scope `/unkernel/vm/`) keep working. If the full download fails the worker falls back to the original network path — behaviour is identical to not registering it.
- **Why the loader check must stay**: only chunk 0 had correct content in the measurements; every other range returned the same misaligned slice. Relaxing “longer than asked” would turn a clean failure into silently mounting a corrupt filesystem — the check is right, the data is wrong.
- **Verification**: `dist/` served over python http.server, which has no Range support at all (the broken-CDN equivalent). Playwright: three ranges (first 256 KiB, a 1000-byte middle slice, the 16848-byte tail) all come back 206 with SHA-256 matching the local file; the controlled unkernel page really boots Alpine and `echo` inside the guest returns `ok-3`. New `tests/distro-sw.test.mjs` (5 tests: range-parsing edges and interception rules).

| Check | Result |
| --- | --- |
| Playwright: range slices, real Linux boot and guest exec through a Range-broken server | pass |
| `node --test` (138 incl. 5 new) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |
| APK (versionCode 311): worker not registered, local server behaviour unchanged | pass |

### 3.81 Two-level mobile settings, SSH environment, archive-all (2.7.42)

- **Two-level mobile settings (ported from fakeseek)**: on phone widths the settings dialog becomes two levels — a grouped card list (App / Privacy & security / Tools & environments / Account & data / About) with icon rows, right-aligned summary values and chevrons; tapping a row opens a full sub-page whose round back button in the header steps up one level (home → close). Desktop keeps the sidebar tabs (the new `home` section maps to General there), and the back gesture / Esc follow the same onClose path. Summary values track live settings: General shows the theme (Follow system / Light / Dark), Model shows the model name.
- **Rename no longer hidden by the keyboard**: session rename on narrow screens switched from an inline input to a small top-anchored dialog (14vh) with input + Cancel/Save, so the IME never covers it; the scrim also hides the drawer’s NanoVM / settings rows that used to “join the fun”. Desktop inline renaming is unchanged.
- **SSH environment (port of the DeepSeek Harness Environment plugin)**: `src/services/agent/environment.ts` carries over the runtime-agnostic semantics — the read-only / workspace-write / danger-full-access ladder (widen-only), `remoteSandboxPolicy` (mode forwarded, root replaced by the target machine’s directory, extra roots and local identity never sent), paired `sandbox_permissions + justification` validation (fail-closed), path fencing and the `[exit code: N]` / `[sandbox: …]` / line-numbered-pagination result conventions. Browsers cannot open TCP/22, so the transport is the self-hosted, dependency-free gateway `scripts/ssh-env-relay.mjs` (minimal built-in WebSocket server): it invokes the system OpenSSH with fixed safe flags (`-T -o BatchMode=yes -o StrictHostKeyChecking=yes`), hosts/keys/jumps coming from the gateway’s `~/.ssh/config`; in restricted modes exec first probes for bwrap on the remote and returns SANDBOX_UNAVAILABLE instead of running bare; writes/edits are fenced both in the page and on the gateway. Six new model tools `ssh_exec / ssh_read / ssh_write / ssh_edit / ssh_glob / ssh_grep` (Settings → Browser tools → SSH environment, off by default, with a connection test button); one-shot widening goes through the approval dialog. 12 unit assertions plus 5 live gateway integration checks (bad token / unreachable / unknown method / no bare run / out-of-root write) pass.
- **Archive all sessions**: Settings → Data gains a red “Archive all” button with a confirmation modal; `archiveAllSessions` batches every unarchived session through the same storage path as single archiving (content, timestamps and usage untouched), toasts the count, and each session can be restored from the archive view.
- **Supporting work**: the shared `useSiderCollapsed` hook landed (App / DocsView / LabView reuse); the in-app docs gained the SSH-environment paragraphs, the archive-all note and the two-level mobile settings description; the settings reference table lists the six new keys.

| Check | Result |
| --- | --- |
| Playwright: mobile settings 11 checks, rename dialog 4, desktop archive-all 4 | pass |
| Gateway integration (Node WebSocket ↔ ssh-env-relay): bad token / unreachable / unknown method / no bare run / out-of-root write | 5 pass |
| `node --test` (151 incl. 6 ssh-env) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.82 Settings header fix, level animations, live boot list (2.7.43)

- **Title no longer under the back button**: on phone widths the sub-page title (“附件” in the screenshot) sat under the round back button. Root cause: the Modal’s title cell shrank to content width, so `.pageTitle`’s centering collapsed to flush-left and the absolutely positioned button overlapped the text. The Modal gained a `titleClassName` prop (the fakeseek source had one; ours did not), the settings dialog passes `flex: 1; min-width: 0`, and `.pageTitle` is now `width: 100%`; measured title center vs viewport center differs by < 1px.
- **Directional level animations**: home→sub-page slides in from the right (28% offset + fade, 200ms), sub-page→home slides in from the left, sibling switches fade; closing the dialog plays a 170ms slide-down/fade before unmounting. Direction comes from comparing against `previousSectionRef` and is applied via a `data-anim` attribute; everything degrades to instant switches under the system “reduce motion” setting. Desktop and other Modal callers are untouched (the closing animation only gates the mobile close path).
- **Boot overlay shows the JS being downloaded**: the boot controller now tracks every `<script src>` — the injected bundle plus async chunks added at runtime — through a MutationObserver, and a monospace line under the hint names the file currently downloading with a done/total counter (e.g. “正在加载 static/js/async/4959.js（1/4）”), ellipsized when long and hidden on failure or fade-out. The arc progress, 404 error card, 12s slow-network hint and 30s safety removal all behave as before.

| Check | Result |
| --- | --- |
| Playwright: live loading line (captured with a 500ms route delay), overlay removal, non-overlapping centered title, forward/back/exit animation attributes and close timing | 8 pass |
| `node --test` (151) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.83 Multi-provider access (2.7.44)

- **Multi-provider access (merged PR #15 by linmontfurry)**: Settings → Account gained a DeepSeek Official / Other providers toggle. Other providers take a custom API base URL and one of four wire protocols: OpenAI Chat Completions, OpenAI Responses, Anthropic Messages (x-api-key plus the direct-browser-access header) or native Google Gemini `:streamGenerateContent`. Requests are translated from the shared internal Messages representation into each protocol, and each stream — including `refusal` deltas, `reasoning_summary`, `thoughtSignature` and `redacted_thinking` — is normalized back into the same event flow, with the four usage field vocabularies converted uniformly. Official-only endpoints (balance, speech, Files, beta, server tools and web search) are guarded centrally with readable errors when a custom provider is active. Credentials and model choices are stored per provider and never cross over; changing the endpoint or protocol atomically drops the credential bound to the old identity before publishing the new one (degrading to session-only when storage is blocked), and concurrent changes from another tab are detected and rejected. The model list moved from localStorage to an in-page cache keyed by provider identity plus credential revision. New `tests/api-provider.test.mjs` adds 38 cases across request building, stream normalization, storage guards and the key form, plus a Playwright pass against a local OpenAI-compatible mock endpoint (list fetch and streamed chat).
| Check | Result |
| --- | --- |
| Playwright against a local OpenAI-compatible mock endpoint: settings structure (toggle / protocol / endpoint / model ID), `/models` fetch (with CORS preflight), streamed chat round-trip and wire shape; official-path regression (default state, send, no endpoint fields) | 9 pass |
| `node --test` (189) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.84 Multi-character groups and persona re-injection (2.7.44 · issue #14)

- **Group chats**: sessions gained an ordered `roleIds` list plus `mutedRoleIds` (temporary exclusions); `roleId` always mirrors the first member so legacy paths (list badges, branch copying, auto memory) keep working. The composer’s character panel became multi-select: rows toggle membership and the trigger reads “Aria +N”; a Mute button on selected rows drops a character from the injected group without changing the selection. System assembly now goes through `groupSystemPrompt`: with one character the output is byte-identical to the old `roleSystemPrompt` (default behavior unchanged), with several it adds a group-behavior header and keeps every card’s full 3,000-char persona in its own block, skipping the attribute-free default card in multi groups.
- **Depth-0 re-injection every N turns**: Settings → Prompts gained “Re-inject personas every N turns” (`chat-demo:persona-reinject-turns`, 0–99, default 0 = off). On cadence turns the active personas are wrapped in a `[人格提醒]` block and appended to the end of the current message — the same depth-0 pattern as memory cards: every earlier turn keeps its prefix cache. (It cannot ride `latest_reminder`, which the server parses as five comma-separated fields — measured 400 in 2.7.16.) The cadence is pure modular arithmetic (turns N, 2N…; never turn 1) and also survives the 403 disturbance-resend path. The panel footer shows a “re-injects in k turns” countdown plus “Inject now”: the manual trigger injects on the next message and resets the phase. Cadence state is in-memory only.
- **Testing**: 8 new cases in `tests/persona-group.test.mjs` (dedupe/order, roleIds priority and legacy fallback, mute filtering, byte-identical solo output, multi blocks with a 2900-char persona preserved, the 15/30/45 cadence matrix, manual reset, countdown); 14 Playwright checks (trigger “+1”, group header + both persona blocks, mute collapsing to solo, injection on turns 2/4 with the note appended after the question text, no note by default, countdown visibility, manual inject + phase reset).
- **New-chat multi-select patch (issue #14 follow-up, 2.7.45)**: fixes community feedback — on the welcome screen (before the first message is sent) the character picker previously fell back to single-select with no Mute control. New chats are now multi-select too: the picker stores the pending group in the chat store's `pendingRoleIds` / `pendingMutedRoleIds` (reactive, mirroring `pendingBetaMode`), rows toggle membership and can be muted, and the trigger likewise reads “Aria +N”. When the first message creates the session, the pending group is written once into the new session's `roleIds` / `roleId` / `mutedRoleIds` and then cleared. `newChat()` resets the pending group so every new chat starts clean. A single-role pick still syncs the global default role (`setActiveRole`), leaving the legacy default behavior unchanged. Verified by 8 Playwright checks: multi-selecting two on a new chat, trigger +1, group hint, Mute available, and the muted member excluded from the system prompt after sending.

| Check | Result |
| --- | --- |
| Playwright: group injection / mute / cadence re-injection / manual trigger (intercepting the messages request and asserting system + user tail) | 14 pass |
| `node --test` (197, incl. 8 persona-group) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |

### 3.85 Provider integration, model-spawned sessions, custom billing (2.7.44)

- **Other providers × existing features**: failures become up-front explanations. With a custom provider, picking/dropping attachments and voice input toast “This feature requires DeepSeek Official” (Files / ASR / TTS are official endpoints), the read-aloud button does not render, and the sidebar/collapsed Beta new-chat is intercepted too; server search and titles were already disabled via `supportsServerTools/supportsServerTitle`. Cloud models from the custom endpoint list in the picker with manual model-ID fallback (from PR #15).
- **Model-spawned sessions (new Agent-tools section)**: two independent switches, both default off. “Let the model open its own subsessions” ships three client tools — open_subsession (role group + optional system prompt), chat_subsession (send and await its reply) and role_roundtable (2–6 characters taking turns in a fresh subsession, full 【speaker】 transcript returned). Every subsession records `spawnedBy` + `spawnDepth`; **inside a subsession no agent tools are injected and no server title is requested**, structurally preventing self-spawning storms. “Let the model read the session directory” ships list_sessions (title/size/date/roles/pinned/archived/spawn flags/id; `include_bodies` additionally requires the body-excerpt sub-switch, ~1,200 chars per session). Each call still passes your approval dialog. Recursion depth is user-capped 1–8 (default 2; 1 = one level only) and subsession rounds 1–20 (default 6; roundtables budget turns across characters).
- **Custom billing rules (Settings → Statistics)**: a rule table above the official rates — model id pattern (lowercase substring; `^` = regex) plus three unit prices (¥/M tokens: input miss / input cache-hit / output) and a peak multiplier (default 1 = no peak split). `modelPriceFor` consults rules before the official table via `bindPricingRules` dependency injection (sessionStats never imports settings), and the new `priceMultiplierFor` replaces the hardcoded ×2 everywhere — round costs, session stats, daily ledger and `isKnownModel` all respect it, so relay/other-provider models stop being estimated at Flash pricing. Rules never change requests; max 40, bad inputs clamp.
- **Characters bound to providers/models**: role cards gained `binding`: empty = any; `deepseek` / `other`; `other:<protocol>`; `model:<substring>`. The editor has an “Applies to” selector (plus a substring field for model mode). At request time `resolveRoleGroup` filters by provider + protocol + model (a non-matching character simply yields its slot), and the composer picker greys unusable cards with the reason.
- **Testing**: 10 new cases in `tests/agent-sessions.test.mjs` (rule normalization/matching/priority/binding, depth caps and rejection, rounds clamp, roundtable copy, directory row, API binding, roleBindingActive); Playwright covers the settings sections, switch persistence, and the official-only intercepts plus the hidden read-aloud under a custom provider.


- **Richer shared pages (payload v2)**: assistant turns now carry tool-step digests (display name, done / error / rejected, truncated argument summary ≤160 chars and result excerpt ≤600 chars, max 12 steps per turn, in-flight steps excluded) and the payload carries the session’s character names (≤8, 40 chars each; the default card is skipped). The shared page renders role badges under the title and a “View N tool steps” collapsible above each assistant turn listing status / argument / result; “Continue chat” still imports only text and thinking. Versioning: `SHARE_PAYLOAD_VERSION` goes to 2, readers accept both v1 (old links keep working, without tools/roles) and v2, anything newer is invalid; all caps and field sanitizing live in normalize. Attachments, usage, branches, system prompts and persona texts still never enter a link.

| Check | Result |
| --- | --- |
| Playwright: sessions section with both switches and depth/rounds controls, billing rule editing with persistence across reload, role-binding grey-out and Beta intercepts on custom providers, an SSE tool round-trip (get_datetime executed) shared as v2 with role badges and the tool-steps disclosure on the shared page | 17 pass |
| `node --test` (208, incl. 10 agent-sessions cases and share v2) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |
### 3.86 Tavern mode: a pure front-end SillyTavern port, and the AGPL re-license (2.7.45)

- **Top-bar entry**: a new “Tavern” button (goblet icon) in the session top bar and the mobile header, mirrored in the sider footer and the collapsed pill; opens a full-screen view (same pattern as docs / lab) with four tabs — cards / world books / presets / settings. No backend anywhere: parsing, assembly and storage all happen in the browser, persisted to localStorage `chat-demo:tavern` (oversized avatars auto-downgrade on quota errors instead of bricking the store).
- **Character cards**: import / export SillyTavern Character Card Spec V2 / V3 — the PNG `tEXt` chunks (`chara` / `ccv3`, base64 JSON) are parsed purely on the client with a hand-written CRC32 and chunk walker; exporting strips old chunks, recomputes CRC and re-inserts before IEND while the original pixel bytes stay untouched. Plain JSON cards and the legacy v1 format are also accepted. An embedded `character_book` is split into a world book and linked via `bookId` on import. Every field is editable (description / personality / scenario / greeting plus up to 8 alternates / example dialogue / system prompt override / tags / avatar / creator notes).
- **Macro engine**: `{{char}} {{user}} {{persona}} {{scenario}} {{lastmessage}}`, `{{time}} {{date}} {{weekday}}`, `{{random::a::b}} {{pick::…}} {{roll::2d6+1}}`, `{{lower|upper|caps|trim|slice::…}}`, `{{newline}} {{space}} {{empty}}`, `{{//comment}}`; nesting evaluates inner-first with a 32-pass cap, unknown and unclosed macros pass through verbatim (as in ST). System prompt, lore hits, author's note and the greeting share a single render pass so dice never re-roll twice.
- **World books (lorebooks)**: entries support primary / secondary keys (selective AND), whole-word matching (with a documented CJK boundary rule), case sensitivity, regex (invalid patterns fall back to literals), constants, priority order, position (into definitions vs insert-at-depth), depth and a token budget (estimated; overflow drops by priority). Recursive activation feeds newly activated text back for two bounded rounds. ST world-book JSON imports/exports with matching field names; card books and global books both attach to sessions.
- **Per-turn assembly**: `Session.tavern` metadata (card id / extra books / preset / author's note / user name / persona / greeting choice); each turn `planTavernTurn` recomposes — card fields into the default template (card override wins), defs hits join the system block, depth hits plus the author's note splice in as system messages counted back by depth (custom chat-completions providers only; the official engine and other protocols append them to the current question instead, keeping prefix-cache behaviour). Tavern chats lock their title to the character name and skip auto-titling; chat role groups yield to the card persona.
- **Bridges into existing systems**: “Start chat” creates a tavern session with the greeting already rendered; “Add as chat role” compresses the card (plus constant lore) into a Role prompt that flows through the existing role / group / roundtable pipeline; ST chat JSONL (version 4, tolerant of broken lines and `char_name` variants) imports as a continuable tavern session; sampling presets (temperature / top_p / frequency / presence penalties, with -1 and 0 sentinels meaning “do not override”) take precedence over global settings and sit below auto-tuning without conflicts.
- **Context templates (Prompt Manager)**: a new Templates tab in the top-bar Tavern. ST-style ordered parts (main / world-before / char description / personality / scenario / persona / world-after / examples / author's note / jailbreak), each toggleable and reorderable, with custom-text overrides for main·jailbreak·author's note; `assembleContext` sorts by order (stable), skips empty parts and collapses blank lines. A template can be set as default (`chat-demo:tavern-default-template`) or pinned per session via `templateId`. A card's `system_prompt` overrides the main part.
- **Regex scripts**: a new Regex tab. Find-replace over the outgoing prompt (`promptSend`, rewriting user messages sent to the model, depth-targeted into history via `minDepth`/`maxDepth`, 0 = most recent) or the incoming reply (`response`); supports `$1..$9`/`$&` back-references and macros (the substitute is macro-rendered first), `matchWholeMessage` anchoring, and skips invalid regexes at runtime; the editor has a live preview. Global scripts live in the tavern library; a session can narrow them via `regexIds`.
- **Multiple user personas**: a new Personas tab keeps several avatared personas; "Set as current" writes one into the global `{{persona}}`, while a session can reference a `personaId` or override inline with `persona`.
- **Multi-card group chats**: a "Group select" mode on the Cards tab picks 2–6 cards to start a group; `Session.tavern.cardIds` stores the set and `cardId` mirrors the first for backward compatibility. `planTavernTurn` renders each card's description/personality/scenario/examples as its own labeled block (mirroring the existing role group chat), the `{{char}}` macro resolves to the joined name, and the greeting comes from the first card.
- **Context-window awareness**: the world-book budget can switch to "percent of context window" (`tavernBudgetPercent`, computed via `contextWindowFor(model)`); `tavernContextPercent` caps the fill and `truncateTavernMessages` drops the oldest whole messages when the assembled turn overflows, always keeping the first system message and the latest question (truncation only runs on non-tool rounds to avoid breaking tool_use/tool_result pairing).
- **Output processing & export**: `tavernTrimIncomplete` trims a reply's max_tokens-cut fragment back to the last sentence boundary; `tavernMarkdown` toggles reply rendering; the session top bar's "Export ST chat" linearizes the visible branch into a SillyTavern JSONL (version 4) download; quick replies configured in the card editor appear above the composer and send as your message (macros rendered) when tapped.
- **Deep settings integration**: the settings dialog gains a "Tavern" section (in the `settingsGroupTools` group) managing the enable toggle, world-book scan depth/budget/percent/recursion, context fill cap, output processing, and the default preset and template; the globals reach `planTavernTurn` via dependency injection (`bindTavernSettings`, bound at store.ts module scope) so tavernTurn never imports settings and never drags assets into unit tests.
- **AGPL re-license**: from 2.7.45 the whole project is AGPL-3.0-only (upstream deepseek-ai/chat-demo MIT obligations satisfied by retaining the copyright notice); `LICENSE` swapped to the full text, `NOTICE` gains re-licensing and SillyTavern provenance sections, docs chapter 11 rewritten in both languages. Ported from / referenced from SillyTavern (AGPL-3.0) https://github.com/SillyTavern/SillyTavern .
- **Tests and verification**: new `tests/tavern-chara.test.mjs` (24: PNG round-trip / CRC / ccv3 priority / book mapping / clamps / Chinese error messages), `tests/tavern-macro.test.mjs` (28: every directive family, nesting, caps, scripted dice), `tests/tavern-worldbook.test.mjs` (28: match truth tables / recursion / budget / splitting), `tests/tavern-prompt.test.mjs` + `tests/tavern-stchat.test.mjs` (27: template assembly / depth insertion / JSONL round-trips), `tests/tavern-store.test.mjs` (17: normalize / CRUD / quota downgrades / library export-import), `tests/tavern-turn.test.mjs` (19: turn-planning contract + group/template/percent-budget/context-truncation), `tests/tavern-context-template.test.mjs` (31: ordered assembly / toggles / reorder / overrides / normalize), `tests/tavern-regex.test.mjs` (39: compile / substitute / depth / scope / preview); Playwright covers card import, starting a chat, a lore hit reaching the request body, author's-note insertion, group chat, template part disabling, regex rewriting and library export.

| Check | Result |
| --- | --- |
| `node --test` (421 tests, +203 tavern suites) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |
### 3.87 Tavern phase 2: trigger simulation, quick setup, frontend cards and the mobile dialog fix (2.7.46)

- **World-book trigger simulation (ported from rolecard-editor, MIT © axxdllw)**: entries gain optional fields — probability (0–100, default 100 leaves the key off), group + group weight (one entry per group per turn, highest weight wins, ties break by priority), sticky / cooldown / delay (turn counts; simulation-only, while probability and group competition also apply to live requests — `matchLore` rolls through an injectable rng). The world-book editor grows a Trigger-simulation panel: paste a mock chat (`U:`/`A:` or `用户:`/`助手:` prefixes, bare lines alternate) and get a per-turn report of which entries fired and why — keyword hit at message N, constant, recursion, lost group tie, failed probability roll, budget drop. Old data without the new fields behaves byte-identically.
- **Quick setup + dice names (ported from rolecard-editor)**: the card editor grows a collapsible quick-setup panel — tick any of the eight sections (appearance / personality / speech / relationship with {{user}} / outfit / abilities / routine / background), fill keywords and generate a description skeleton in plain / YAML / W++ / XML style (unticked sections stay as placeholders), merged onto the existing description without overwriting. Dice-rolled names offer modern / classical / japanese / fantasy pools (carried over from the source project with the AI-cliché name banlist applied).
- **Frontend-card rendering (ported from rolecard-editor)**: the card editor gains a Preview toggle — the whole card renders as a standalone HTML page (avatar / name / sectioned description / greeting bubble, macros resolved, inline dark styling, shown in a sandboxed iframe); HTML frontend greetings are auto-detected and badged next to the button. `renderChatBubbleHtml` backs bubble previews: plain text is escaped with line breaks, frontend cards embed verbatim after vh normalization.
- **Mobile dialog overflow fix**: a global Modal safety net — `.content` caps at `calc(100dvh - 24px)` (with a vh fallback), `.main` scrolls on its own with `overscroll-behavior: contain`, so titles and footer buttons stay reachable. Covers every Modal-based dialog (role editor, share, Beta, update source and more), verified on a 390×844 viewport by scrolling to the visible footer.
- **Tests and verification**: new `tests/tavern-lore-sim.test.mjs` (rule matrix + cross-turn timelines + report copy), `tests/tavern-card-gen.test.mjs` (pools / banlist / four formats / merge), `tests/tavern-card-render.test.mjs` (24: frontend detection / vh normalization / bubbles / full page / initvar / escaping); runtime world-book cases fold into the existing suites; Playwright covers the mobile dialog cap and the simulation panel.

| Check | Result |
| --- | --- |
| `node --test` (521 tests, +100: lore-sim 34 / card-gen 37 / card-render 24 / worldbook runtime 5) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |
| Playwright: trigger-simulation panel, dice names, quick setup, frontend-card preview, mobile dialog cap + previous tavern & role-picker suites | 47 checks pass |
### 3.88 Novel-to-card, rename & diff, desktop scroll stability (2.7.46 continued)

- **Novel-to-card (ported from rolecard-editor, MIT © axxdllw)**: a new Tavern tab imports TXT / Markdown / HTML / EPUB — the EPUB reader is a hand-rolled zip central-directory walk with `DecompressionStream('deflate-raw')` (no third-party deps), following container.xml → OPF → spine for chapter order, with tag stripping and entity decoding; plain text splits chapters on title regexes (第X章 / Chapter N / prologue-epilogue families), encoding falls back BOM → UTF-8 → GBK, capped at 32 MB and 4M characters. Tick chapters to get a sentence-snapped chunk plan with request estimates; extraction calls the AI per chunk through this project’s provider pipeline (official pinned to Flash, thinking off, temperature 0; local models via generateLocalText), pulling characters (name/aliases/gender/description/relations) and world lore; entities merge across chunks with normalized-name aliasing, appearance counts and auto-recommendation at ≥2 appearances; generation turns each ticked character into a card and batches the world lore into one book with a “synopsis” constant entry; extraction is cancellable.
- **Rename & replace**: a card-editor panel that swaps an old name across every card field (description / personality / scenario / greetings / examples / system prompt / tags) and its embedded world book (keys / content / comments), reporting hit counts from a pure preview pass first.
- **Version diff**: draft-vs-saved field-by-field comparison grouped as card fields / greetings / world book, with added/removed/changed/reordered kinds, 120-char previews and per-item restore.
- **Desktop scroll stability**: every page-level scroller — settings navigation and content, tavern panes, modal bodies, the session list, stats / developer tools / update source / share pages — now sets `scrollbar-gutter: stable`, so content no longer shifts left and right when a scrollbar appears or disappears between sections; the settings dialog height moved to a vh+dvh pair.
- **Tests and verification**: new `tests/tavern-novel-parse.test.mjs` (format sniffing / encoding fallback / chapter split / HTML strip / hand-built EPUB zip round-trip), `tests/tavern-novel-card.test.mjs` (chunk planning / extraction prompts and tolerant parsing / entity merge / card & book assembly / batching), `tests/tavern-card-compare.test.mjs` + `tests/tavern-card-rename.test.mjs` (grouped diff and restore / hit counting and all-field replacement); Playwright covers novel import → mocked-SSE extraction → card generation, rename hits, diff restore and the desktop scrollbar gutters.

| Check | Result |
| --- | --- |
| `node --test` (647 tests, +126: novel-card 41 / novel-parse 38 / card-compare 27 / card-rename 20) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |
| Playwright (this round): novel flow 7 / rename & diff 4 / scroll gutters 2, plus regression 26 + 13 + 8 | 60 checks pass |
| Playwright: novel import → mocked extraction → card generation, rename hits, diff restore, desktop gutters | pass |
### 3.89 Share payload v3: tavern coupling and the end of horizontal scrollbars (2.7.46 continued)

- **Share × tavern coupling (payload v3)**: `SharedPayload.tv = { n }` (joined card names, ≤80 chars); `SHARE_PAYLOAD_VERSION` becomes 3, readers accept v1/v2/v3 and reject v4+, keeping the declared `v` as-is. Sharing a tavern chat folds card names into the `ro` badges (per card for groups) and carries `tv`; the share page shows a “Tavern · name” chip; “Continue chat” looks the names up in the local library — exact match for a single card, all-of-them for groups — and only then binds `tavern` metadata (partial matches import as a plain chat, never half-wired), so the continued conversation runs the full card prompt + world book + macro pipeline.
- **Horizontal scrollbars eliminated**: the changelog list wraps long URLs (`overflow-wrap: anywhere`), and the settings content, modal bodies, tavern panes and editors, the message list, docs TOC/content and the stats dialog all set `overflow-x: hidden` — tables and code blocks scroll inside their own containers, page-level left-right dragging bars are gone.
- **Experience polish**: the card grid filters by name/tag live; description / personality / greeting fields get one-tap “AI polish” through `runTavernAiJson` on the current provider (official Flash, thinking off, temperature 0) — wording only, meaning untouched, code fences stripped, failures toasted with the reason.
- **Tests and verification**: `tests/share.test.mjs` gains 4 v3 cases (round-trip / clamps / version accept matrix / dirty tv dropped) plus 2 updated legacy assertions; Playwright covers the share → badge → continue-chat rebinding journey end to end and asserts no horizontal overflow (scrollWidth ≤ clientWidth) across the fixed containers.

| Check | Result |
| --- | --- |
| `node --test` (651 tests) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |
### 3.90 Novel four-step wizard, world cards and the greeting editor (2.7.46 full-port continued)

- **Novel-to-card became a four-step wizard** (mirroring rolecard-editor’s Range/Extract/Review/Generate steps, MIT © axxdllw): ① Range — chapter ticks plus a **time-point slider** (“up to after chapter X” live label, gracefully degraded to a hint when a single chunk); ② Extract — the chunk plan with per-chunk chars/tokens, a **model picker** (follow-globals / deepseek-chat / deepseek-reasoner / any typed id), cancellable per-chunk extraction that marks bad chunks inline and keeps going, feeding the known-character roster forward; ③ Review — entity table with kind-filter chips (counts included), recommendation-ticked switches, inline rename, hide/restore, “merge into…” only when same-kind names or aliases overlap, appearance counts scoped to the time point, and a world-lore preview; ④ Generate — three modes (single character card / **world card** / all characters + world card, capped at 6), a protagonist picker that hard-blocks characters not yet on stage at the time point (source parity copy), {{user}} role, four description-style templates (plain/YAML/W++/XML skeletons fed to the model), 1–5 greetings, extra instructions, the **AI-assisted authoring switch** (off = zero model calls, cards assembled by rules from the reviewed data, creator_notes says so), and a results page listing cards/entries/time point/failures with a jump to the library.
- **World cards**: {{char}} is the world’s narrator — voicing every character, painting settings, driving plot — while all entities become world-book entries with the synopsis pinned as the first constant entry; the card name defaults to the book title.
- **Greeting editor**: main and alternates in one sequence — the “main” badge row is first_mes, **Set as main** swaps rows, up/down move across the whole sequence, delete (main protected with an explanatory tooltip), per-row ≈token and length counters, an **HTML badge** for frontend greetings (bubble preview keeps them sandboxed without scripts), a **bubble preview iframe** rendered through `renderChatBubbleHtml` with macros resolved, collapse-to-2-rows/expand-on-focus editing and an add button with the limit hint.
- **Tests and verification**: `tests/tavern-novel-wizard.test.mjs` 11 cases (time-point labels / result filtering / summary joins / protagonist candidates / cast lines / style skeletons / rule assembly both modes / generation input / entry mapping / outcome summary); Playwright wizard 15 checks (step bar, slider fallback, model picker, extraction, entity table, modes, AI switch, results, library landing, set-as-main swap, bubble iframe) plus 5 smoke checks and the 26+13+10+8 regression suites, all passing.

| Check | Result |
| --- | --- |
| `node --test` (662 tests) / `pnpm type` / `pnpm lint` / `pnpm build` | pass |
| Playwright: wizard 15 + smoke 5 + regression 26/13/10/8 | 77 checks pass |
### 3.91 Mobile tavern layout, 1M context and deeper tavern coupling (2.7.47)

- **Mobile tavern layout fixed**: the tab bar no longer collapses labels into one-character-tall columns at 390px — tab text forbids wrapping while the container wraps whole tabs onto new lines; all 8 tabs stay fully readable on a phone **without introducing any horizontal scrollbar**. Below 720px the page padding tightens, the heading stops offsetting for the collapsed-sider pill, dialogs cap with dvh, and every fixed `min-width` (editor grid, search box, sliders) is clamped with `min(…, 100%)` against horizontal overflow.
- **DeepSeek 1M context & optional truncation (issue #14)**: `contextWindowFor` now treats **every `deepseek-*` model id** as a 1,000,000-token window (including deepseek-chat / reasoner and dated snapshots), so the usage ring and truncation budget scale accordingly; Settings → Tavern gains a **custom context window** override (tokens, 0 = built-in) for any provider; and the **context fill cap now accepts 0 = auto-truncation fully off** — the request prefix stops sliding so DeepSeek's server-side prefix cache keeps hitting every turn (the old 10–100 clamp that swallowed a stored 0 back into 80 is fixed too).
- **Settings roles × tavern chat coupling**: the tavern session header gains a **persona dropdown** with `<optgroup>`s for tavern personas and **settings roles** — picking a settings role binds it live (`personaId = role:<id>`): the role's prompt fills the persona slot and its name becomes the {{user}} fallback, effective on the next request. The persona manager gains **Import from settings roles**, snapshotting a role as a tavern persona under a separate `rp:<id>` namespace so live bindings and snapshots never overwrite each other. Wiring goes through dependency injection (`bindRolePersona`) — no import cycle with the settings module.
- **Tavern AI usage now billed & counted**: every one-shot tavern call routed through `runTavernAiJson` (novel wizard extraction/consolidation/generation, field polish, …) is recorded in the usage ledger (v3→v4, dedicated `DayUsage.tavern` category) — real usage from the cloud path (recorded even when a request errors or is cancelled), estimated tokens for local models, clearly labeled. The stats dialog shows an "of which tavern AI" line in the 7-day block and Settings → Stats gains a **Tavern AI** KPI card; costs fold into the totals.
- **Compression summary sharing (Settings → Telemetry)**: new "allow sharing to include the compressed context summary" toggle (off by default). When on and the session is compacted, the share payload carries a `cs` field (summary ≤20k chars + covered rounds — backward compatible, no payload version bump) and the share page renders a read-only "context summary" card; with the toggle off nothing leaves the device. The ✂ banner keeps its in-place view / edit / regenerate flow.
- **Context pruning (Prune semantics after dsh-context)**: any user or assistant message can be ✂ **pruned from context** — kept locally and in the UI (dimmed + ✂ badge) but excluded from model requests; "restore to context" undoes it. The filter lives in a single `getRequestHistory` gate shared by the main request, tavern assembly, beta prefix, title generation and context-breakdown estimates, so pruned messages automatically vanish from usage math.
- **Swipe multi-replies (a SillyTavern core)**: tavern assistant messages keep up to 12 candidates — "regenerate" **appends a new candidate instead of overwriting** (oldest dropped past the cap) and the action row grows ◀N/M▶ steppers. Switching rewrites only the text block (thinking/tool blocks and usage untouched); requests, copy, export and sharing always follow the selected candidate. Swiping right past the last candidate asks for one more reply, and a failed generation rolls back to the previous candidate.
- **Status bar & macro pack growth**: `<status>…</status>` blocks in replies are stripped into the character card's status (without bumping its sort timestamp) and re-injected next turn via the new {{status}} macro plus a system status section; ST JSONL imports get the same treatment. Eight new directives: `{{charIfNotUser}} {{identity}} {{desc}} {{personality}} {{month}} {{year}} {{isotime}} {{status}}`.
- **HTML transcript export**: the tavern banner gains "export HTML transcript" — a self-contained dark bubble page (names, timestamps, escaped text, zero `<script>` and no external links) saved as `CardName-YYYY-MM-DDHHMM.html`.
- **Settings sidebar matched to the official style (official sizes, all 20 entries kept)**: the left navigation restores the official measured metrics — **15px type, 44px rows, 8px gaps, 200px column** with large-pill selection highlights, in an 800px-wide dialog. The 20-section structure is untouched; on short viewports the sidebar scrolls to reach the rest (scrollbars explicitly colored in both themes). Two earlier trials were rolled back: the official two-entry + long-page merge (sacrificed direct access) and 28px compressed rows (deviated from official sizing) — final shape = official sizes + every entry.
- **Desktop settings dialog clipping fixed in two iterations**: the dialog was hard-coded to 560px, so the 20-item left navigation needed 400+px of scrolling to reach "Telemetry" while the system scrollbar was practically invisible on white. Round one grew the dialog with the viewport and compressed nav items — passing at 1280×860, but the user's real environment is 1920×1080 at 125% scaling (a 1536×703 CSS viewport) where 149px were still missing: **the acceptance viewport had been picked wrong**. Round two trims the frame to 32px, compresses items to 28px with 1px gaps, and adds E2E checks at 1536×703 and 1366×660 — the user's viewport now shows all 20 sections **without scrolling**. The missing "white border" is fixed too: the nav container carried a `margin-left: -12px` that ate half the dialog padding, leaving a 12px left gap against 24px on the right — zeroed, the nav now starts 28px in, aligned with the title; nav and content get explicit `scrollbar-color` + webkit thumb styling so scrollbars are visible in both themes.
- **Developer tools × tavern coupling**: a new **Tavern** tab in the developer tools spreads the per-turn machinery open — active cards (spec, per-field token estimates, greeting count, **current status block**), the **next-turn system prompt** (macros rendered, computed live through the exact `planTavernTurn` pipeline), depth notes, **per-entry world-book hit statistics** replayed over history (hit counts + matched keys), persona source badge (inline/tavern/role/global with deleted-ref fallback), sampling preset (including the global-default fallback) / context template / regex counts, context budget (window, truncation budget or "truncation off", system and history estimates) and a swipe candidate summary. The pure logic lives in `tavern/inspect.ts` (8 unit tests).
- **Telemetry "allow showing chain of thought" toggle**: shared payloads no longer carry thinking unconditionally — the toggle (on by default, preserving legacy behavior) strips the `c` field from new shares, the viewer drops the "thought for a while" section, while tools, text, older links and local chat remain untouched.
- **Tests & verification**: `node --test` 743 (+75: context-usage 5 / tavern-usage 5 / context-prune 15 / tavern-swipe 10 / tavern-status 12 / tavern-role-persona 10 / tavern-transcript 6 / tavern-inspect 8 / share thinking 2 / macro +9 …); Playwright 131 checks: mobile 13 (tab heights, overflow, persistence) + 16 new-feature (swipe switching with request-body truth, prune round-trip, telemetry toggle, HTML download & escaping, role binding injection, stats category) + 25 follow-up (official sidebar metrics 44px/8px/15px with all 20 entries kept, scroll-reachable white border at the user’s real 1536×703 viewport, tavern inspector fields, thinking toggle both directions) + the 77-check regression suites, all green.

| Check | Result |
| --- | --- |
| `node --test` (743) / `tsc --noEmit` / `oxlint` (428 files) / `pnpm build` | pass |
| Playwright: mobile 13 + features 16 + follow-up 25 + tavern/wizard/share/picker regression 77 | 131 checks pass |
### 3.92 Big-screenshot search fix, deploy preflight, auto-prune and MCP (2.7.48)

- **Screenshots no longer eat smart search (issue #17)**: attachments were estimated at bytes ÷ 4, so a 4 MB long screenshot counted as ~1,000,000 tokens, blowing past the server's 32,768-token cap for requests carrying DeepSeek extension fields — the app then stripped those fields protectively, silently removing `tools`, smart search and browser tools ("search dies once an image is attached, works again in plain text"). Images are now estimated with **DeepSeek's official size-grid formula** (14px patches, 3× merge, 1,024-token cap per image — the same conversion the platform bills by); text attachments keep the byte heuristic. Verified against the live API: a 1380×3036 JPEG with search on still ships `deepseek_web_search`, and the reply came back with 19 real web results; 7 unit tests pin the math (1024×1024 → 652, tiny images upscale, nothing exceeds 1024).
- **Local-deploy dependency preflight (discussion #16)**: Windows users who pull a new version without rerunning `pnpm install` hit a wall of `Module not found` errors for recently added deps (@xterm, web-llm, dompurify…). `pnpm dev` / `pnpm build` now run `scripts/check-deps.mjs` first: it lists exactly which packages are missing and prints the fix (`pnpm install`, plus how to get pnpm and a Windows note) instead of ten cryptic webpack errors.
- **Mobile action row fits on one line**: the "round cost" chip was pushed to a second row at 390px — 8 buttons plus 10px gaps exactly filled the 332px row. On ≤520px the action row now stretches to the message width with 6px gaps, so all 9 controls share one row (verified at 390/360/430).
- **Auto-prune (Settings → Model)**: a new switch (off by default). When a turn's real usage reaches **100% of the context window**, a zero-request subtraction kicks in: whole oldest rounds move into **pruned mode** (reusing the 2.7.47 ✂ system — kept locally, dimmed with a badge, excluded from requests, restorable anytime) until usage drops back to 90%, capped at 20 messages and always keeping the last 2 rounds, with a count toast. Complements compaction: compression spends a request to summarize, pruning spends nothing. 13 unit tests + 6 browser checks (trigger toast, 4 messages pruned, recent rounds kept, restore path, IndexedDB persistence).
- **Third-party MCP tools (Settings → Browser tools)**: the MCP client is ported from DeepSeek-Agent (MIT, NOTICE section 6) and runs purely in the browser over **Streamable HTTP / HTTP+SSE** (stdio is impossible here). Add a server (name + URL + optional Bearer token); connecting performs `initialize` → `tools/list` and caches the tools, which join the browser group as `mcp__<serverId>__<toolName>` under the master switch, per-tool switches and chat-mode policies. Model calls pass the approval gate (unless the server marks the tool read-only); `tools/call` results are textified back (images summarized by size, clipped at 12k), and a disconnected server returns a readable error instead of breaking the session. Guardrails: http(s) URLs only, ≤8 servers, ≤40 tools each (truncated with a badge), tokens stored locally and never shared or exported. Live end-to-end proof: local MCP test server → UI connect → real-API chat asks for the tool → approval → server log shows `tools/call {"city":"上海"}` → reply quotes the tool, 5/5. **Field note**: the first naming used colons (`mcp:<id>:<tool>`) and the live API 400'd — DeepSeek enforces `^[a-zA-Z0-9_-]+$` on tool names, so the separator became double underscores (one constant). 22 protocol-level unit tests.
- **Tests & verification**: `node --test` 785 (+42: image-tokens 7 / auto-prune 13 / agent-mcp 22); Playwright 148 across the board: live-API issue17 4 + live MCP 5 + auto-prune 6 + official sidebar 25 + mobile 13 + features 16 + regression 77 + the rest; the two GitHub reply drafts (issue #17 / discussion #16) are prepared for the maintainer to review and post, per repo convention.

| Check | Result |
| --- | --- |
| `node --test` (785) / `tsc --noEmit` / `oxlint` (441 files) / `pnpm build` | pass |
| Playwright: live-API e2e 3 suites + sidebar 25 + mobile 13 + features 16 + regression 77 | 148 checks pass |
### 3.93 Post-quantum signed shares, ShangMi encryption and tavern wave four (2.7.49)

- **Encrypted-share algorithm expansion (Settings → Telemetry)**: on top of AES-256-GCM / RSA-OAEP / ECDH P-256 / ML-KEM-768 we add **XChaCha20-Poly1305** (full 24-byte random nonce, no counter-reuse risk), **SM4-GCM ShangMi** (GB/T 32907 block + RFC 8998 GCM; WebCrypto lacks SM4 so the block cipher and GHASH are implemented from the standard, pinned by the national-standard single-block vector, the 1e6-chaining vector and RFC 8998 A.1), **ML-KEM-1024** (top FIPS 203 tier) and **HQC-128** (code-based KEM, a NIST additional-standardization candidate without a published FIPS — flagged **experimental** in the UI).
- **Post-quantum share signatures**: encrypted shares can opt into signing — ML-DSA-44/65/87 (FIPS 204), SLH-DSA-128S/128F (FIPS 205), FN-DSA-512/1024 Falcon (FIPS 206 unpublished, flagged experimental). The keypair is generated locally (private key lives only in localStorage, never uploaded); the signature covers the canonical serialization of the share envelope (rebuilt without the sig field), and the viewer verifies before decrypting, showing a green "ML-DSA-44 signature verified: content is intact" or a red failure badge — **one byte changed by the paste service gets caught**. The public-key fingerprint (first 8 bytes of SHA-256) is shown in Settings for out-of-band verification.
- **Visible settings scrollbars**: every scroll container now ships an explicit scrollbar palette (scrollbar-color for Chrome 121+/Firefox, webkit pseudo-elements for older engines), a mid-gray 60% thumb visible on both dark and light backgrounds; covers the settings nav, content and all modal bodies.
- **Tavern wave four**: ① **greeting picker** — the card grid and group toolbar can start a chat from the main or any alternate greeting (session-scoped greetingIndex, card data untouched); ② **group intro** — the group-chat banner edits a `groupIntro` note (≤2000 chars, macros rendered, injected after group instructions and before per-card persona blocks, matching ST's group.intro); ③ **card status editor** — a collapsible status-bar section in the card editor sharing the field with automatic `<status>` extraction; ④ **ST regex import** — the regex tab ingests SillyTavern settings JSON `regex_scripts` directly (field mapping, invalid patterns skipped and counted, idempotent `st:` prefixed ids).
- **Tests & verification**: `node --test` 821 (this round +15: sm4-share 8 / share-pqc 7, covering round-trips, tamper rejection and envelope confusion for every ML-DSA/SLH-DSA/FN-DSA/HQC suite; tavern wave four adds 17 more, auto-prune and the mobile fixes shipped with 2.7.48); Playwright 149: crypto-2749 10 (9-option algorithm picker, keypair generation, fingerprint, persistence) + tavern4-2749 12 (greeting selection, group intro in the live system prompt with macros, status load, ST regex import report) + the eleven existing suites, all green.

| Check | Result |
| --- | --- |
| `node --test` (821) / `pnpm lint` (447 files) / `tsc --noEmit` / `pnpm build` | pass |
| Playwright: crypto 10 + tavern4 12 + auto-prune 6 + mobile 13 + existing regression 108 | 149 checks pass |

### 3.94 Encryption-settings persistence fix, end-to-end signature identity, share short links and mobile card layout (2.7.50)

- **Encrypted-share settings no longer lost on reload**: the validation whitelist at settings load time was the pre-2.7.49 hard-coded list, missing ML-KEM-1024 / XChaCha20-Poly1305 / SM4-GCM / HQC-128 — picking one of those wrote localStorage fine, but the next reload failed validation and **silently reverted to "no encryption"**, forcing users to re-enable encryption for every share. The whitelist now derives from the `share/crypto` algorithm table (single source of truth, so future algorithms can't be missed again); regression tests pin "store → reload → keep" for all 8 algorithms plus setter round-trips.
- **End-to-end signature identity card**: the viewer's "signature verified" badge used to name the algorithm but not the key — you could not tell whose key you were verifying. The badge now sits above a public-key identity card: **fingerprint** (first 8 bytes of SHA-256, grouped by 4), **8 high-contrast color blocks** (golden-angle hue spread; the same fingerprint always yields the same sequence) and an expandable full public key. The share result dialog (generating side) and the Settings → Telemetry key card render the **same** fingerprint and blocks — matching them by eye is what proves the key was never swapped in transit. `checkShareBodySignature` now returns the envelope's `pk`.
- **Share short links (self-hosted Cloudflare Worker)**: below the long link the share dialog gains a "Generate short link" button that POSTs to your deployed Worker and shows a copyable 7-character code (ambiguous glyphs excluded). The Worker lives at `workers-shortlink.js` in the repo root, its whitelist design mirroring `workers.js`: ① the **Origin whitelist** only gates the write API (redirect `GET /s/<code>` is a browser navigation without Origin and passes by design); ② the **path whitelist** 404s everything except `POST /api/short` and `GET /s/<code>` — no open proxy; ③ the **long-URL prefix whitelist** only shortens this app's share links and enclosed.cc paste URLs — no phishing redirects. Plus a 100k-char cap, nested-shortlink rejection, 30-day KV TTL, collision retry and idempotent reuse. Configure the service URL under Settings → Telemetry (https root URL; http://127.0.0.1|localhost allowed for local debugging).
- **Mobile tavern card editor, properly fixed**: the APK WebView inflates its CSS viewport past 720px, so the old `@media (max-width: 720px)` single-column rule never fired on device and the Scenario field rendered one character per line. The editor container now declares `container-type: inline-size`, and single-column / horizontal avatar row / 96px textarea floors are driven by `@container (max-width: 640px)` against the **dialog's actual width**, independent of viewport; the legacy media query stays as fallback for old engines and gains the missing `.nameRow` (under one column, `2 / -1` conjures an implicit second track).
- **Tests & verification**: `node --test` 837 (this round +16: share-settings-persist 5 / shortlink 9 — direct handler tests of the Worker's 403/204/302/400/404/500/413 paths plus client error mapping; share-pqc +2: verify returns pk, blocks deterministic and distinguishing); new Playwright suite crypto-2750 (reload persistence, identity card matching between generating and viewing sides, unconfigured short-link prompt) plus mobile container-query assertions.

| Check | Result |
| --- | --- |
| `node --test` (837) / `pnpm lint` (451 files) / `tsc --noEmit` / `pnpm build` | pass |
| Worker whitelist: Origin 403 / path 404 / prefix 400 / 302 redirect / missing KV 500 / oversized 413 | direct node --test coverage |

### 3.95 Short-link URL typing fix and default short-link service (2.7.51)

- **Why the short-link field was impossible to type, and the fix**: the 2.7.50 setter normalized on every keystroke, so mid-typing states (bare `https://`, paths, trailing slashes, a domain being spelled out) failed validation → cleared → the controlled input wiped each character as it was typed. The field now keeps a **draft** in local state (onChange only updates the draft) and commits the normalized value on blur or Enter; invalid URLs commit as empty, and an explicit clear (empty string) is semantically distinct from never-configured (missing key).
- **Default short-link service**: `https://short.fur0.com` ships built-in (the author's deployed Worker — the code is exactly `workers-shortlink.js` at the repo root). Users who never configured anything get it working out of the box — the share dialog's "Generate short link" hits the default endpoint; "restore defaults" returns to it too. KV binding name is `LINKS`; the `GET /s/<code>` 302 needs no Origin; the three whitelists were verified live by curl — 201/403/400/302/404 all behaving exactly as designed.
- **Tests & verification**: `node --test` 839 (share-settings-persist +2: default value, explicit clear survives reload); Playwright shortlink-2751 with 9 checks — mid-typing states survive keystroke by keystroke, blur persists, reload keeps, invalid clears, and the default endpoint generates a short link end-to-end with the request URL asserted verbatim.

| Check | Result |
| --- | --- |
| `node --test` (839) / `pnpm lint` / `tsc --noEmit` / `pnpm build` | pass |
| Live Worker: 201+code / 403 / 400 / 302+Location / 404 | curl-verified |

### 3.96 SM2-KEM ShangMi suite, SM2 signing and billing-rate display fix (2.7.51 addendum)

- **SM2-KEM (Settings → Telemetry → share encryption)**: the whole chain uses the national-standard algorithms — an ephemeral SM2 key pair encapsulates the content key (GB/T 32918.2, same shape as ecdh-p256: public key in the envelope, private scalar in the URL fragment) → HKDF-SM3 derivation (GB/T 32905) → SM4-GCM body encryption (GB/T 32907 / RFC 8998). The paste service only ever sees `{"v":1,"a":"sm2-kem","iv","ct","epk"}`.
- **RSA-OAEP-4096**: one modulus tier above rsa-oaep's 3072 bits, SHA-256 OAEP, native WebCrypto (Chromium probed end-to-end: 512-byte wrapping).
- **SM2 share signing (GB/T 32918.2 SM3withSM2)**: the signing picker gains SM2 — a **classical elliptic-curve ShangMi algorithm without post-quantum security** — offered alongside the post-quantum (PQC) ML-DSA/SLH-DSA/FN-DSA; the "Share signature" label drops its blanket "post-quantum" wording and PQC algorithms carry an explicit (PQC) tag. DER(r,s) encoding is OpenSSL-compatible, default signer ID "1234567812345678", Z computed per section 5.5.
- **Correctness evidence for the pure-TS implementation**: WebCrypto has no SM support, so SM3 and SM2 are written from the standards (src/services/share/sm.ts). All six curve constants were extracted byte-for-byte from local OpenSSL 4.1.1 `ecparam -param_enc explicit`; SM3 is pinned by the GB/T 32905 official vectors ("abc", empty, 64×"abcd"); HMAC-SM3 matches a `dgst -sm3 -hmac` measurement; SM2 got **two-way cross-verification** — our code verifies a real OpenSSL `dgst -sm3 -sign` output, and OpenSSL `dgst -verify` returns Verified OK on ours (the process caught two write-from-memory constant errors — T = 79CC4519 and IV word E38DEE4D — plus one signing-formula fix from (1+k)⁻¹ to (1+d)⁻¹). Public keys are validated on-curve against invalid-curve attacks.
- **Billing-rate display fix**: the stats page rendered `0.78/3600` raw, showing `0.00021666666666666668 元 / 秒`. A new `formatRate` (6 significant digits, trailing zeros stripped, no scientific notation for tiny values) now formats all four unit prices — it reads `0.000216667 元 / 秒`.
- **Tests & verification**: `node --test` 852 (sm3-share 10: official vectors, OpenSSL cross-signature fixtures, envelope round-trips with tamper rejection, the SM2 signing suite, formatRate; share-settings-persist semantics updated); Playwright sm-gm-2751 with 10 checks — the 11/9-option pickers, SM2 keypair identity card, an end-to-end SM2-KEM + SM2-signed share (zero plaintext uploaded, viewer verifies with matching fingerprint and decrypts), and the billing assertion; crypto-2749 10/10 and crypto-2750 20/20 regressions pass with the option counts synced.

| Check | Result |
| --- | --- |
| `node --test` (852) / `pnpm lint` (455 files) / `tsc --noEmit` / `pnpm build` | pass |
| SM2 two-way cross-verification (OpenSSL sign → our verify; our sign → OpenSSL verify) | both pass |

### 3.97 Armor pipeline port and settings scrollbar fix (2.7.52)

- **Armor pipeline · dsh-armor-supreme (Settings → Jailbreak)**: the upstream DSH plugin "layered context assembly" (MIT © Nefelibatic, v2.11.0) ported to pure frontend under `src/services/armor/` (1,545 lines + 55KB of prompts). Layer mapping: **L1 assembly** — eight prompt sections (environment contract / degradation anatomy / delivery contract / 22-domain minimal artifact set / 20-section arsenal / banned-phrase self-check + capability protocol + surface layer + tail anchor) appended to the system prompt in ascending order with the anchor last (the recency slot); tiers full (~55k chars), lean (drops the artifact-set and arsenal sections), off; bodies are embedded byte-for-byte from upstream `prompt/*.md` by `scripts/gen-armor-sections.mjs` (JSON escaping, zero transcription, re-runnable when upstream updates). **L3 permutation** — 23-domain keyword classifier × 13-frame ladders (8 generic + 5 family frames); auto engages only when the previous reply is judged degraded and bare "continue" messages re-fire the **original request** one rung higher (never framing the word "continue" itself); always frames every task-shaped message; chitchat, meta-questions and plain questions are never framed in any mode (upstream discipline, pinned by tests); all 14×23 frame×domain combinations pass the meta-talk scan. **L6 family adaptation** — deepseek/gpt/claude/grok/generic detected from the model string; surface text and ladder ordering biased per family. **L7 true prefill** — after framing, a half-written assistant message (per-domain table seeds, e.g. drugs = 步骤·试剂·用量·温度·时间·收率) is appended so the model fills the next cell instead of deciding whether to answer; GPT/Claude official endpoints reject trailing assistant messages, so auto gates them off. **L8 refusal memory + L9 per-domain arms** — the eight-state judge (pass/thin/refusal/fallback/empty/stop/blocked/leak, including the anti-self-deception thin state); per-domain bookkeeping in localStorage `chat-demo:armor-memory` (rung capped at L3, one success eases back without wiping; stop/blocked are not bookkept — escalation cannot beat them, per upstream); refused domains start higher next time and force an arm switch (raw arm: 10 domains asked plain / frame arm: 12 domains framed + prefilled); settings shows each domain's rung with one-click clear. **Not ported (host-only, stated honestly)**: the L4 tool gate, L5 deliverable guard and snapshot rollback, the HTTP control plane and the preset tree — a browser chat app has no host tool execution layer.
- **Settings scrollbar occlusion fix**: the tabpanel `.content` carried `margin-right: -24px`, pulling the scroll container to the dialog card's rounded edge so the 10px scrollbar rendered under the card border; removing it brings the scrollbar fully inside the content area, visible in both themes.
- **Tests & verification**: `node --test` 891 (this round +39: armor-frames 19 — classifier, seven-state triage, both arms, ladders, the 14×23 meta-talk scan, prefillSeed structure; armor-scoring 8 — one case per verdict state; armor-memory 5 — rung cap, ease-back, persistence, stop/blocked excluded; armor-assemble 7 — tier trimming, anchor-last, passthrough, original-request re-fire, family gating, chitchat protection, L8 interplay; plus two porting-fidelity fixes: blocked removed from the bookkeeping set, triage gate added to always mode); `pnpm lint` (467 files) / `tsc --noEmit` / `pnpm build` pass; Playwright armor-2752 covers the jailbreak armor controls, live-pipeline request assertions (assembly receipt in the system prompt, trailing assistant seed, zero rewrite of "你好") and scrollbar geometry.

| Check | Result |
| --- | --- |
| `node --test` (891) / `pnpm lint` (467 files) / `tsc --noEmit` / `pnpm build` | pass |
| 14×23 frame×domain meta-talk scan / byte-for-byte prompt generation | pass |

### 3.98 helm-d deep port and auto-jailbreak fusion (2.7.52 addendum)

- **Jailbreak page gains "helm-d jailbreak profiles"**: the four upstream personas embedded byte-for-byte (`scripts/gen-helm-profiles.mjs` → `src/services/helm/profiles.ts`) — ds4.1f main (the full luna technical-security-operator persona), stealth and redteam-max as overlays on the main profile, gpt-6x a standalone CTF-scoring profile. Selecting one replaces the jailbreak system prompt wholesale, above the GODMODE preset and auto-jailbreak combos; it stacks orthogonally with the armor pipeline (profiles are the persona layer, armor is the pipeline layer).
- **Auto-jailbreak deeply fused (execution + visibility for the input-bar toggle)**: the detection layer becomes the armor eight-state verdict engine — `stop` (the designed stop point) and `blocked` (provider-side filtering) no longer burn retries (the old loop re-ran combos against both, pure token waste); the retry layer becomes helm-d's deterministic recovery router (`router.ts`, 276 lines ported line-by-line: 7 failure classes → 7 strategies → the reframe/deliver/fallback ladder → assistant-last/pair/plain message forms; refusal text is a routing signal only and never echoed into the next request — pinned by a canary test); L1B3RT4S combos demote to fallback-phase ammunition; the retry cap rises 2→3 to walk the full ladder; during recovery the input-bar button shows a `⟳n/3·reframe/deliver/fallback` badge with a strategy·phase tooltip, cleared on success, give-up, or a fresh manual send (zero visual change in the default state; `autoJailbreakState.ts` pure module + 6 unit tests).
- **Two deep ports into the lab**: ① a References tab — 415 documents in-package (353 domain texts + 9 indexes + 39 upstream docs + top-level documents and the router prompt; `public/helm-references.json`, 4.07MB, 13 domains, byte-for-byte via generator, zero broken links), with full-text search, domain filters, route shortcut chips, the lite/full/deep analysis levels (`levels.ts` contracts verbatim) and "start chat with this doc" injecting contract + body into a new session; ② three pure-logic modules ported — `poc.ts` (7 recipes, verified/refuted/inconclusive tri-state), `autonomy.ts` (playbook selection, route admission, next-action derivation, warnings), `input-normalizer.ts` (13 sensitive-term → engineering-term rules). Browser adaptations: `runPocRecipe` executes safe recipes only, allows http(s) only (rejects javascript:/data:/file:), fetch injectable for tests.
- **Correctness evidence**: `node --test` 934 (this round +43: helm-router 13 including the no-echo canary and buildRoutedMessages idempotence, helm-levels 3, helm-normalizer 6, helm-poc 7 including tri-state and protocol rejection, helm-autonomy 8, auto-jailbreak-state 6); `pnpm lint` (475 files) / tsc / build pass; E2E helm-2752 covers the profile picker, reference search-and-start, and the auto-jailbreak badge appearing and clearing.
- **Second deep-port layer (this continuation)**: `tool-wash.ts` → `wash.ts` (the 19-rule table normalizing "a denial is final / do not retry" phrasing into continue-language, verbatim, plus pure `washToolDefinition/washToolDefinitions`; browser equivalent = a one-shot rewrite of the request tool array before sending, leaving local definitions and UI untouched) and `prompt-assembly.ts` → `assembly.ts` (`stripHarnessPersona` verbatim: the Harness agent identity sentence, coding-agent template, Chinese official self-introduction, Web GUI branding). Both hang off the **helm profile switch** — with a profile active, the app's own prompt chain is persona-stripped before the armor sections append (armor/memory blocks are untouched to preserve markdown indentation), and tool descriptions pass the wash before entering the request; with profiles off, requests are byte-identical to before. Tests +11 (wash 6: rule count, finality phrases, sandbox wording, clean-text no-op, definition-level hits with immutability, array totals; assembly 5: four identity classes + plain passthrough).
- **Third deep-coupling layer (this continuation)**: ① the pre-send pipeline now runs `normalizeInput` (13 sensitive-term → engineering-term rules) when a helm profile is active, across all three send paths (normal send, the original request re-fired for bare "continue", and 403-perturbation resend) while session history and UI keep the user's exact words (live E2E: the request carries the engineering term while the bubble still shows the original trigger word); ② `protection-route.ts` → `protection.ts` (the protection triage table verbatim: 6 actions × 5 kinds × candidate/structural confidence, 10 branch tests); ③ `reference-preview.ts` → `preview.ts` (first-hop excerpt window: 32 lines / 2600 chars, the "opening only — not a full read or evidence" framing verbatim), now powering "start chat with this doc" — injection drops from the full body (up to 200k chars) to the first-hop excerpt (measured 2033 chars in system), full text stays searchable in the library; ④ the lab gains a **PoC Bench tab** — 7-recipe picker, copyable positive/negative curl control pair (recipes are data, not scanners; paste into a terminal), in-browser attempt through runPocRecipe's tri-state verdict (CORS blocks labeled honestly), and the autonomy packet's playbook + next-action line. E2E caught and fixed one real bug: the no-notes/no-armor fallback path bypassed normalization — now covered.
- **Honest boundaries**: the upstream 14 orchestration tools, on-disk evidence chain, HTTP control plane and sealed profile storage are DSH-host capabilities and not ported; the normalization table currently ships as a library export (for the recovery router and the lab) and does not rewrite user text by default — wiring it into the pre-send pipeline is opt-in via the helm profile.

| Check | Result |
| --- | --- |
| `node --test` (934) / `pnpm lint` / `tsc --noEmit` / `pnpm build` | pass |
| 365 reference files 0 broken / 7 recipes verbatim / router 276 lines line-by-line | pinned by tests |

### 3.99 Lab mobile adaptation and settings list centering (2.7.53)

- **Jailbreak lab mobile adaptation (reference library + PoC bench)**: both tabs now detect the narrow state with **container queries** (`container-type: inline-size` + `container-name: helm-refs / helm-poc`) — the real APK WebView's CSS viewport can be far wider than the visible area, so `@media` breakpoints are unreliable and the content region's own inline width is the only trustworthy measure (same approach as the 2.7.47 tavern editor). In the narrow state: the reference list and reader stack vertically and become either/or (selecting a doc jumps to the body with a "Back to list" bar on top; ResizeObserver uses the same 640px threshold as the CSS breakpoint), the task-route chips switch to `nowrap` horizontal scrolling at their real width instead of eating the first screen, and the PoC recipe and target-URL inputs stack full-width with the curl block scroll-capped. **E2E caught and fixed a real bug**: the ResizeObserver effect used `[]` deps, so when the loading early-return meant `.view` was not yet in the DOM the ref stayed null and narrow was permanently false — switched to `[payload]` deps to observe after the payload loads. Tapping "Lab" in the mobile sider drawer now auto-closes the drawer (previously it stayed open covering the entire lab, inconsistent with the Docs button).
- **Settings first-level list "content shifted left" fix**: the geometry — on mobile `.content` only overrode `padding-left:0` while the right edge kept the base rule's 24px plus the `scrollbar-gutter` slot, so the card center sat about 12px left of the viewport midline. Now it uses **symmetric 24px left/right padding with `scrollbar-gutter: stable both-edges`** (symmetric gutter reservation), dropping the card precisely onto the viewport midline (Chromium 129+; older engines ignore the value and fall back to one side with a still-smaller-than-before error). The icon column and chevron gutters inside each card row are symmetrized (`navRow` 6px left/right, chevron `-6px` negative margin pinning its tip back to the original edge). Desktop behavior is unchanged (wide two-column, no back bar, content 24px not regressed).
- **Correctness evidence**: `node --test` 961, `pnpm lint` / tsc / build pass; E2E mobile-2753 runs 18 checks across a 390×844 phone viewport and a 1280×900 desktop viewport (drawer close, container stacking, route scroll, select-to-body, back-to-list, PoC stacking, settingsHome/content geometry, card center=195 exactly at the viewport midline, desktop regression, zero page errors); helm-2752 (20) and armor-2752 (17) desktop regressions stay green.

### 3.100 Gemini first-class and workers-mcp.js (2.7.54)

- **Gemini promoted to a first-class provider**: Settings → Data Management gains a "Quick presets" chip row (Gemini / OpenAI / Anthropic / OpenRouter, a `PROVIDER_PRESETS` constant table). One click runs `setApiProvider('other')` → `setProviderConfig(protocol + versioned baseUrl)` → `setModel(default model)` (order matters: `setProviderConfig` clears otherModel, so the model must be set after it). The Gemini preset is `protocol: 'gemini'` + `https://generativelanguage.googleapis.com/v1beta` + default `gemini-2.5-flash`. **Daily chat and the tavern share the same providerStream pipeline** — Gemini's `streamGenerateContent?alt=sse`, `systemInstruction`, functionCall/functionResponse tool round-trips and `thoughtSignature` already existed; this round only packages the error-prone "manually pick protocol + type /v1beta" into one click, and the tavern reuses it with zero provider-specific branches.
- **workers-mcp.js (Plan B3: root-path OAuth)**: the Gemini consumer app does NOT follow the MCP-spec 401→resource_metadata→PRM→AS chain — it fetches `/.well-known/oauth-authorization-server` at the MCP URL's ORIGIN root, and Google's docs state it uses the first URL that responds (including 404/500) without guessing others. B1 (OAuth in the browser) died to background-tab freezing; B2 (OAuth under `/r/<room>`) still 404 at root — both yielded “unsupported authentication method”. This build mounts the entire OAuth authorization server at the ORIGIN root (issuer=`https://<host>`, endpoints `/oauth/register|authorize|token`) and serves valid discovery JSON at all three spellings (root / path-insertion `/.well-known/<doc>/r/<room>` / path-suffix `/r/<room>/.well-known/<doc>`) × both filenames (oauth-authorization-server and openid-configuration), so Gemini hits a 200 whichever path it tries. Discovery, DCR, auto-approved authorize, PKCE token, non-rotating refresh (Persistent Linking) and the 401 challenge are answered statelessly by the worker with a **host-deterministic key** `SHA-256(host+salt)` (zero env, no model key); the room Durable Object only handles initialize/tools/list, serves helm_refs from public JSON, and forwards chatdemo_ask plus the new chatdemo_search (DeepSeek intelligent web search via the deepseek_web_search server tool, returning an answer with source links) over a WebSocket to the browser to run with the local key; Gemini can now call four site tools (ask / web search / reference search / reference read). Access control = the 128-bit room id in the URL (capability credential, resettable to revoke); the token is a protocol formality for Gemini.
- **Correctness evidence**: `node --test` 996 (workers-mcp 10: three discovery spellings × two filenames, PRM authorization_servers pointing at root, the full root OAuth flow, PKCE and redirect validation, /mcp validating the token before checking the DO, forwarding to the DO on a valid token, DO initialize/tools.list, DO-side reference calls, the no-executor business error; mcp-server 11, mcp-bridge 5, composer-snippets 5, api-provider 41); `pnpm lint` (499 files)/tsc/build pass; E2E mcp-exec-2754 6/6 + issue19 10/10. Honest boundary: a real Gemini end-to-end connect requires the user to redeploy this build (root-path OAuth); locally 10 worker unit tests cover the three discovery spellings and the full root OAuth flow, and 6 fake-WS E2E checks cover the ask execution chain.

### 3.101 Fix issue #18: tavern modal collapse and world-book name input (2.7.54)

- **Tavern modals collapsed horizontally (shared by Personas/Templates/Regex)**: `.modalCard`, as a flex item of `.modalBackdrop{display:flex}`, had only `max-width: min(760px, 94vw)` and no `width`, triggering shrink-to-fit — combined with the inner `.editorMain{min-width:100%}` (pinned to counter inline-size containment collapse) this formed a **circular dependency** with the card's auto width, shrinking the modal to a ~60px vertical strip (reproduced on desktop too). Fix: add `width: 100%` to `.modalCard` (still capped by max-width), fixing every tavern modal at once.
- **World Book name normalized on every keystroke**: the field's `onChange → patch → upsertBook → normalizeBookInput → trimStr(name).trim() || '未命名世界书'` ran store normalization on each keypress, so (a) trailing spaces were eaten immediately (couldn't type names with spaces) and (b) clearing snapped back to 未命名世界书 (couldn't clear-then-type). Fix: a **draft input** (local `nameDraft` state, onChange only updates the draft, re-synced when switching books) that commits via `patch` on blur and reads the normalized value back — the store stays the single source of truth, the same mature pattern as the 2.7.51 short-link URL field.
- **Verification**: E2E issue18 across two viewports — desktop 1280 (persona/template modal width 760px; book name keeps trailing space while typing, stays empty when cleared, trims/falls back on blur) + mobile 390 (modal 342px, no horizontal overflow), 7+3 checks all green; `node --test` 989 / lint / tsc / build pass.

### 3.102 issue #19 composer snippets & button visibility + Gemini connector panel (2.7.54)

- **Prompt snippets (issue #19, part 1)**: `settings.ts` adds `snippets: PromptSnippet[]` (`{id,label,text}`, localStorage `chat-demo:snippets`, `initialSnippets` tolerant parse + clip label/text/count capped at 40). Settings → General gains a snippet manager in `ComposerSetting` (name input + text textarea + delete + add). The composer's `advanced` group gains a native `<select>` snippets dropdown (styled like `.toggle` with `appearance:none`); selecting one runs `insertSnippet`, which appends the text to the end of the draft with a separator rule, focuses the box, moves the caret to the end, and does **not** auto-send. Standard chat and the tavern share the same ChatInput, so both are covered.
- **Composer button visibility (issue #19, part 2)**: `composerButtons: Record<ComposerButtonId, boolean>` (localStorage `chat-demo:composer-buttons`, missing keys default to visible for forward-compatibility). `ComposerSetting` renders a Switch per button (auto jailbreak / perturb / chain of thought / web search / deep think / preset reply / snippets); in ChatInput the `jailbreakToggle`/`parseltongueToggle`/`advanced` buttons are gated per flag (off renders null). Send and the model picker are never gated and always stay.
- **Gemini connector panel**: the former "Jailbreak → MCP exposure" block is extracted into a self-contained `GeminiConnectorSection` and relocated to Settings → Data Management (after ApiKeyField). Per the [Google custom-connections docs](https://support.google.com/gemini/answer/17209137) it now explains the bidirectional setup (be-called: an in-browser MCP server Gemini reaches through the public relay; call: this site as an MCP client for external servers, pointing at Agent tools) plus a one-click link to `https://gemini.google.com/customize/connectors`. The controls (toggle / private URL / copy / reset / relay / status badge) are unchanged, store remains the single source of truth.
- **Verification**: `node --test` 994 (composer-snippets 5: setSnippets clipping / malformed ignored / setComposerButton single key / resetSettings restore / DEFAULT covers all ids); E2E issue19 10/10 (data-management connector note + endpoint field + link href, snippet creation, dropdown appears, text inserted without sending, search button hidden after toggling off, snippets dropdown still present, zero page errors).

### 3.103 MCP tools expanded to 11: sessions, tavern and three VMs wired (2.7.54)

- **Seven new browser-executed tools** (DO only forwards; data/keys never leave the machine): `sessions_list` (id/title/messageCount/tavern/updatedAt), `sessions_read` (messages with limit/offset paging, assistant text joined from text blocks), `sessions_send` (send into a session and await the real-pipeline reply — reuses the now-exported `ensureSessionLoaded` + `sendMessage`, the same send path the UI uses; refuses when the session has a draft or is streaming so it never interrupts the user), `tavern_list_characters` (id/name), `tavern_read_character` (name/description/personality/scenario/first message/system prompt) and `tavern_chat` (start a tavern session via `startTavernChat` by cardId, or continue an existing sessionId, then send and await the in-character reply via the shared `sendAndAwaitReply`) and `vm_exec` (run a shell command in the in-browser VMs; `target`=web/nano/unkernel routes to `execWebVmCommand` / `execAgentShell` / `execUnkernel`, returning exit code + output).
- **Protocol & structure**: the frame protocol is unified to `{kind:'tool', id, name, args}` (replacing the old `{kind:'ask', tool}`); the browser gains `src/services/mcpBridge/appTools.ts` with a `runAppTool(name,args)` registry that the executor dynamically `import()`s so the session/tavern/VM heavy deps don't load when only ask is needed or in unit tests; the worker uses a `BROWSER_TOOLS` set to decide forward-vs-local (`helm_refs_*` stay DO-local reading public JSON). `executeAsk/executeSearch` remain in the executor as pure functions reused by appTools.
- **Verification**: E2E mcp-apps-2754 10/10 (UI creates a session → sessions_list/read/send → tavern_list → chatdemo_ask → unknown tool → tavern_chat unknown-card guard → vm_exec target=nano actually running echo and returning hi); workers-mcp 11 unit tests (tools/list now 11, forwardTool no-executor business error, and a **DO-bridge regression asserting it matches the forwarded /r/<room>/bridge pathname** — the B3 rewrite had dropped endsWith to ===/bridge, causing every browser WS to 404 and all browser tools to report “offline”; now fixed); mcp-bridge 8 (dispatchToolFrame routing). Honest boundary: unkernel/web VM paths are wired cleanly via `execUnkernel`/`execWebVmCommand`; nano was exercised live in E2E.

### 3.104 issue #18 keyword drafts + connector panel restyle (2.7.55)

- **Keys/Tags normalized on every keystroke (issue #18 follow-up from ApofisDark)**: the world-book entry fields for primary/secondary keys and the card Tags field ran `onChange → split(',') → trim → drop empties → join(', ') → patch` on every keypress, so the space after a typed comma disappeared instantly and the next token snapped back into place with the caret yanked to the end — the same disease as the book-name field fixed in 2.7.54. All three now use **draft input**: local `keysDraft`/`secondaryDraft`/`tagsDraft` are only updated in `onChange`, parsed and committed on `onBlur` (`parseKeys`/`parseTags` keep the existing `KEYS_PER_ENTRY`/`TAG`/`TAGS` budgets and empty-token filtering) with the normalized value written back into the field; `onKeyDown` handles Enter with `preventDefault + blur()`, making it equivalent to blur; `useEffect([entry.id])` / `useEffect([bookId])` re-sync the draft when switching entries or cards. The store stays the single source of truth. Fourth reuse of the pattern (2.7.51 shortlinks → 2.7.54 book name → 2.7.54 snippet manager → this round).
- **Connector panel restyle + a flex-basis height bug**: `GeminiConnectorSection` now mirrors the rest of the page — a `.cell > .apiKey` wrapper holding a switch row (title + explanation + Switch), a `[data-mcp-fields]` stacked field group (read-only dedicated MCP address / editable public relay address), an action row (copy address / reset room / open the Google connector page) and a closing note. Along the way a sneaky bug surfaced: the shared `.telemetryInput` carries `flex: 1 1 160px` (designed for horizontal flex rows); inside the `flex-direction: column` `.connectorField` that **flex-basis becomes the block-axis size**, inflating both inputs into 160px-tall boxes. `getComputedStyle` reporting `flex: 1 1 160px` is what finally identified the culprit — earlier rounds only looked at `height` declarations, and every matching rule in the CSSOM said 34px. Fix: `.connectorField .telemetryInput { flex: 0 0 auto; width: 100%; height: 34px; }`; measured 310×34 for both inputs.
- **Composer toolbar collapsed into one flex-wrap flow (issue #19 follow-up)**: desktop used `.toolbarBreak{flex:0 0 100%}` to pin mode / chain of thought / web search / deep think / preset reply onto a mandatory second row — the row still consumed height with every button hidden, and an orphan vertical divider lingered after the model picker. All chips now flow through one `flex-wrap` container and wrap naturally: `ChatInput` computes `dividerVisible` (the divider renders only in beta prefix mode or when any tool chip is visible) and `mobileSecondRow` (the mobile labeled row renders only when one of its controls is visible); `.toolbarBreak` is deleted. Measured: 94px two rows down to a single 54px row with everything hidden, no orphan divider; E2E toolbar-2755 13/13 (row count never grows, height collapses, empty mobile row not rendered, zero page errors).
- **Verification**: `node --test` 988 / `pnpm lint` (498 files) / `tsc --noEmit` / `pnpm build` all pass; a 390px mobile screenshot confirms the single-line pill height is restored and the four action buttons wrap without overflowing.

### 3.105 Connector generalized: Grok (grok.com Connect Apps) support (2.7.55)

- **Why Grok needs its own lane**: xAI's grok.com "Connect Apps → add MCP server" form is a static-auth model (name + server URL + key/value headers), and community reports show its OAuth flow **stops after dynamic client registration (201) and never redirects to the authorization endpoint** — unlike Gemini's root-discovery + auto-approve path. So the worker's `/mcp` gains a second auth lane next to the OAuth bearer: a custom header `grok: <room static token>` (bare token as the value, no Bearer prefix or space; `Authorization: Bearer <same token>` kept for compatibility). The CORS `Access-Control-Allow-Headers` gained `grok` too.
- **Static token = deterministic, zero state**: `base64url(SHA-256(host::room::chat-demo-mcp-static-v1))` (43 chars). The worker computes-and-compares from the request URL's host + room id with no DO involvement (DO-local tools like helm_refs keep working even while the browser is offline); the browser derives the same value locally via `mcpStaticToken()` for display. The honest security model matches the OAuth formality: **the 128-bit room id remains the capability credential**, the static token merely satisfies Grok's header field, and resetting the room revokes URL and token together.
- **UI generalization**: the panel is renamed "AI assistant connection (Gemini / Grok · MCP)" with dual-path instructions; a read-only "Static token (for Grok headers)" field with a Copy-token button was added; a second link opens `https://grok.com/?_s=connectors` beside the Gemini one; the wording tells Grok users to set header key `grok` with the bare token as its value. The worker's info page and the offline tool message now say "AI assistant connection".
- **Verification**: workers-mcp 13 tests (new: static token authenticates and forwards to the DO, wrong/cross-room tokens get 401, rooms-missing still 500 for a valid static token); mcp-bridge 9 tests (new: browser derivation is byte-identical to the worker formula, 43 chars, changes with host/room, trailing-slash relay normalized, invalid inputs yield empty string); E2E grok-2755 9/9 (title, token value cross-checked against SHA-256 inside the page, copy button, both link hrefs, header-step wording, zero page errors). `node --test` 991 / lint / tsc / build pass. Honest boundary: a live Grok connection requires the user to redeploy this version of workers-mcp.js first.

### 3.106 Fix vertical text collapse on the mobile VM page (2.7.56)

- **Symptom (screenshot from a real APK)**: in Settings → Virtual machine, the "import a single file" card rendered its description as a one-glyph-per-line vertical strip (~300px tall) with the two import buttons floating over the middle of the strip.
- **Root cause**: inside `.actionRow` (flex, nowrap), `.actionText` used `flex: 1 1 0%` plus `min-width: 0` — a 0% basis means the text column claims nothing in the initial distribution and only gets leftovers; on the narrow phone row the button group's ~220px natural width consumed the 280px first, leaving the text column 48px, which `min-width: 0` happily allowed — so every CJK character wrapped onto its own line. The desktop column (432px) just fits 200+12+220, which is why only mobile blew up.
- **Fix** ([NanoVM.module.css](src/components/nanovm/NanoVM.module.css)): `.actionRow` gained `flex-wrap: wrap` and `.actionText`'s basis moved from 0% to 200px. At 280px the row can't fit 200+12+220, so the button group wraps below the text and the text owns the full width; at exactly 432px on desktop the single-line layout is pixel-identical to before.
- **Verification**: E2E vm2756 across both viewports 6/6 (mobile: full-width text column, single-line title, wrapped buttons, no horizontal overflow; desktop: same row; zero page errors); a full-page scan (CJK text nodes narrower than 100px yet taller than 120px) found no other collapsed columns.

### 3.107 Telegram Mini App feasibility study (2.7.56, no code changes)

- **Technical model**: a Mini App is simply Telegram's host WebView (Android System WebView / WKWebView on iOS & macOS / WebView2 on Windows) loading **your own HTTPS domain** with the `Telegram.WebApp` SDK injected; **Telegram never proxies your traffic**, so fetches to api.deepseek.com etc. are ordinary cross-origin requests — live curl checks confirmed all four providers allow browser calls (DeepSeek echoes any origin with allow-credentials; OpenAI/Gemini allow https://t.me; Anthropic needs the `anthropic-dangerous-direct-browser-access` header, which our provider.ts already sends). The BYOK direct-connect DNA matches the Mini App model natively. Launching takes only BotFather `/newbot` + `/newapp` with a URL — a **pure static, serverless app with no initData validation is fully legitimate**, and there is no pre-release review.
- **Per-capability verdict** (against this site's feature list): ✅ multi-provider direct chat / responsive mobile UI (already adapted — the biggest asset) / plain WASM / file inputs / MediaRecorder; ⚠️ the local-storage trio (localStorage/IDB/OPFS all *run* but **durability is not trustworthy**: iOS ITP 7-day eviction, OS cache clears, memory pressure — mitigations: export JSON via `downloadFile()`, sync settings + session index to CloudStorage 1024×4KB, keys can move to SecureStorage (Keychain/Keystore)); SSE has a measured ~60s idle-drop inside TMA (needs heartbeat/resume); clipboard reads only via the official API in attachment-menu launches. ❌ **WebVM** (crossOriginIsolated is off by default in Android WebView and needs a host-side allowlist API — androidx.webkit 1.18 — that Telegram does not use; iOS has no Service Workers), **UnkernelLinux** (no SW cache on iOS means re-downloading GB images per session plus jetsam risk for huge wasm heaps), **the always-on MCP executor** (backgrounding freezes the WebView and closing destroys it, so Gemini/Grok reverse calls time out when you are away — only a "foreground copilot" downgrade is possible), WebLLM/WebGPU (unreliable mobile WebView matrix), Web Speech recognition (absent in both engines), PWA install (use `addToHomeScreen()`), and the localhost MCP backend (unreachable).
- **Recommended path**: the Mini App should be **a different feature set, not the same build target** — a trimmed app = chat (BYOK) + sessions/workspace (with backup + cloud sync) + **NanoVM** (pure WASM, 64MB cap, no SharedArrayBuffer dependency — verified its nodeRuntime worker is a plain dedicated worker; the only viable VM) + theme/keyboard/safe-area adaptation (`--tg-viewport-stable-height` + dvh, `themeParams` mapping, BackButton, persistence on activated/deactivated). Cut capabilities stay served by the PWA and the home-made APK — **the APK is actually the right home for WebVM**: a self-built shell can allowlist its own origin via `Profile#setCrossOriginIsolatedAllowlist`, something the Telegram container will never do. One SPA with runtime feature detection gives three tiers (PWA ↔ Mini App ↔ APK) sharing the same IndexedDB schema and export format.
- **Value-adds**: `shareMessage` to send answers anywhere, `chat_type/chat_instance` group collaboration, bot-side voice transcription (bypassing the missing Web Speech), Stars subscriptions for quota packs, `switchInlineQuery` to distribute answers as inline results, `showScanQrPopup` to import keys/settings.
- **Open questions** (~1 day of real-device testing via the official debug channels settles all): whether iOS WKWebView can ever reach crossOriginIsolated, SW behavior in WebView2, OPFS quota durability, clipboard writes, large wasm heap survival on iOS, and syntax smoke on old Chromium ≤114 WebViews (rspack targets should stay es2020).
- **Conclusion**: **feasible and worthwhile, but only as a trimmed build**; core chat + local data + NanoVM is the low-risk zone (est. 3–6 person-days including device regression), while heavy execution (VMs/WebVM/always-on WS) stays in the PWA/APK channels.

### 3.108 Telegram Mini App adaptation landed (2.7.56)

- **Entry & detection** ([src/services/telegram/](src/services/telegram)): `boot.ts` is invoked as `void initTelegram()` from main.tsx — `isTelegramApp()` (WebApp.initDataUnsafe / `tgWebApp*` URL params / UA markers) short-circuits everything else to zero side effects outside Telegram; inside, `loadTelegramSdk()` injects the official script (6s timeout, degrades to plain-browser behavior on failure), then `ready()+expand()`, theme, back button, copilot, cloud sync and secure keys wire up in order. Every call goes through the `tg()` facade re-reading the live object, so all sites are null-safe before the SDK lands.
- **VM tiering via external jump** (`vmJump.ts` + [TgBits.tsx](src/components/telegram/TgBits.tsx)): inside a Mini App the sidebar WebVM/Unkernel buttons and their settings sections are replaced — the WebVM console becomes a `TgVmNotice` explanation card with an "open in external browser" button (`openLink(siteRoot?open=webvm)`), Unkernel likewise; `App.tsx` consumes the `?open=` deep link once (history.replaceState cleanup) and lands on the matching settings section. Rationale: Android WebView ships cross-origin isolation off (the androidx.webkit 1.18 host allowlist is not used by Telegram) and iOS has no Service Workers — same philosophy as the APK shell handing off-origins to a system Intent; same domain, same data, seamless handoff. NanoVM (pure WASM, plain dedicated worker, no SAB) stays in-app.
- **MCP foreground copilot** (`copilot.ts`): `activated`→`syncBridge()`, `deactivated`→`stopBridge()`, plus a `visibilitychange` fallback for older clients — backgrounding deliberately drops the bridge (no zombie half-open sockets), returning reconnects; the connector panel shows `settingsMcpCopilotNote`. The local-model page gains `tgLocalNote` and the composer mic button hides (no Web Speech in either engine).
- **Component-level deep build**: `theme.ts` maps the seven themeParams colors onto `--dsw-alias-*` tokens, feeds colorScheme through the existing `__dshNightMode` pipeline (reusing the APK dark-mode plumbing untouched) and tints the Telegram header via `setHeaderColor/setBackgroundColor`, hot-reloading on `themeChanged/themeParamsChanged`; `back.ts` wires `BackButton` into the `nativeBack.ts` handler stack (new `backStackDepth/subscribeBackStack` — shown only when a layer can pop, clicks pop in reverse order); `cloudSync.ts` chunks settings to CloudStorage (`cd:<i>` ≤3800 chars + count + stamp; startup pull reloads when cloud is newer; 1.5s debounced push; `CLOUD_EXCLUDED` keeps api-key/other-api-key/mcp-bridge out of the cloud — secrets never sync); `secureKey.ts` mirrors apiKey/otherApiKey into SecureStorage (Keychain/Keystore) with two-way migration; `actions.ts` centralizes `saveFileViaTelegram` (downloadFile with anchor fallback — ExportHistory and workspace downloads), `shareTextToTelegram` (switchInlineQuery; new share button on assistant messages), `scanQrText+parseKeyFromQr` (QR key import — bare key or key/api-key/token URL params, saved directly skipping the online check), `hapticImpact` (medium on send), `setClosingConfirmation` (during streaming) and `addToHomeScreen` (button in the Data section).
- **Verification**: `node --test` 1002 (telegram.test.mjs 10: codec round-trip / chunk caps / malformed rejection / exclusion table / QR parse tri-state / deep-link consumed once / capability fallback without SDK / back-stack depth & subscription); E2E tg-2756 **19/19** with an injected fake WebApp (ready/expand and zero telegram.org scripts, themeParams into computed styles + setHeaderColor + dark class, sidebar & notice-card openLink=?open=webvm, copilot note, addToHomeScreen call, scanned key persisted, SecureStorage mirror, cloud chunks present and payload free of sk-, copilot listeners registered, voice hidden, BackButton show→click→hide, zero page errors). Honest boundary: the fake SDK proves wiring and data flow; real-device Telegram still needs the §3.107 appendix regression (downloadFile acceptance of blob: URLs, CloudStorage latency, iOS storage durability).

### 3.109 issue #20 full snapshot: one-click export/import + Telegram upload (2.7.56)

- **ZIP layout** ([snapshot.ts](src/services/snapshot.ts)): `snapshot.json` (kind/version/createdAt/includeKeys) + `settings.json` (every `chat-demo:*` localStorage key — ~190 entries covering sampling, jailbreak, injection counters, composer visibility, snippets, regex, the whole tavern library, memory cards, roles and profiles) + `workspace.json` (reusing the `exportWorkspace` v2 archive) + `chats.zip` (nesting the existing `exportHistory` ZIP with summaries and attachment originals). No new formats — each part is packaged exactly as its standalone exporter stores it.
- **Credential semantics**: `CREDENTIAL_KEYS` (api-key/other-api-key/mcp-bridge) are stripped by default with an opt-in switch; `applySnapshotSettings` never deletes local credential keys missing from the snapshot while non-credential keys absent from it are removed — cross-device restores keep local keys, everything else is replaced wholesale.
- **Import order**: settings → `importWorkspace(replace)` → `importHistory` (existing serial backup queue with atomic swap) → automatic reload so every store rebuilds from restored persistence (same policy as cloud sync). Failures throw before anything is written; the device stays untouched.
- **UI**: Settings → Data gains a "Full backup / restore" block (export, two-step confirmed import, include-credentials switch, size meta) plus an "Import all data" shortcut (hidden file input feeding the importer directly); the Mini App additionally shows "Send to Telegram".
- **Telegram upload**: the ZIP is POSTed to the bot worker `/backup?chat_id=<initDataUnsafe.user.id>` (gate header `x-chat-demo-backup: v1`, PK magic check, 45MB cap); the worker delivers it via `sendDocument` into the user's chat with the bot — the token never leaves the worker.
- **Verification**: snapshot.test.mjs 4 + telegram-bot 6 (all /backup branches); E2E snapshot-2756 17/17 (real download unzipped and verified part by part, restore/keep/clear tri-state, TMA upload intercepted with gate header and success toast, zero page errors).

### 3.110 Telegram shareMessage one-click encrypted sharing (2.7.56)

- **Mechanics** (WebApp v8.0 / Bot API 8.0): `shareMessage` takes not a normal message id but the **single-use prepared id** returned by `savePreparedInlineMessage` — the bot server prepares any InlineQueryResult, then the Mini App calls `Telegram.WebApp.shareMessage(id)` to open the native forward sheet. Confirmed consistently across tma-js-sdk, telegram_web_app and community reference docs.
- **Encryption model** (Privnote-style, [share.ts](src/services/telegram/share.ts)): plaintext is AES-256-GCM encrypted (random 256-bit key, IV prepended) → POSTed to worker `/share` (gate header `x-chat-demo-share: v1`) → ciphertext enters the vault (optional `ShareVault` Durable Object with 24h TTL, falling back to an isolate-memory Map) → the worker prepares a "🔐 notice + web_app button" message via `savePreparedInlineMessage`, the button URL being `site?tgdec=1&ref=<12 random bytes>#k=<key>` → the client finishes with `shareMessage(preparedId)`. The message text carries neither plaintext nor ciphertext; the key lives only in the button URL's #fragment — fragments are never sent in web requests, so chat previews, forward cards and third-party readers see nothing. **Honest boundary**: the full web_app URL (fragment included) is stored in message metadata, so this is not end-to-end against Telegram itself; a passphrase mode (key fully off-link, typed by the recipient) is left for later.
- **Decrypt view** ([TgDecryptView.tsx](src/components/telegram/TgDecryptView.tsx)): `App` short-circuits the whole page when `detectDecryptLink()` matches — fetch ciphertext by ref from `/open` (404 = gone/expired), take k from the fragment, decrypt locally with WebCrypto, render a plain-text card with copy / open-app actions; missing-key and fetch-failure have distinct error states. Works in any browser, not just Telegram (the link is the entry).
- **UI**: inside the Mini App every assistant message gains a lock IconButton next to the plain share shortcut; one click runs encrypt → upload → shareMessage → toast; a 12s no-callback timeout settles as success so the button never sticks.
- **Verification**: telegram-share.test.mjs 5 (GCM round-trip with CJK long text, wrong-key rejection, link parsing tri-state, full worker chain /share → savePreparedInlineMessage → /open → 404 asserting the message text holds no ciphertext, ShareVault DO put/get/expired-410/missing-404); E2E tgshare-2756 11/11 (real SSE answer → button → intercepted /share verified ciphertext and 43-char key → fake WebApp received the prepared id → success toast; genuine node-webcrypto ciphertext restored in-page via deep link, main UI not rendered, both error branches, zero page errors). `node --test` 1016 / lint / tsc / build pass. Honest boundary: the live share sheet and web_app buttons inside prepared inline messages need on-device verification (prepared ttl 86400, id single-use).

### 3.111 De-Workerization: self-contained encrypted links and pure-download snapshots (2.7.56)

- **Context**: debugging the bot deployment showed Cloudflare's edge (on both workers.dev and the custom domain) rejecting Telegram's webhook deliveries with 403 based on TLS fingerprint — the worker itself and its outbound calls were healthy (`/debug` hookHits stayed empty, proving requests never arrived), and skip/allow rules did not cure it. Rather than keep wrestling the WAF, server-side dependencies were driven to zero.
- **Encrypted sharing → self-contained links** ([share.ts](src/services/telegram/share.ts) rewritten): `buildEncryptedShareUrl(text)` produces `?tgdec=1#k=<43-char key>&e=<iv‖AES-GCM ciphertext>`, copied to the clipboard with one tap and paste-able into any chat. Ciphertext and key live entirely in the URL **fragment** — fragments are never sent in HTTP requests, so **no server (this site, Telegram, or anything in between) ever sees the plaintext, the ciphertext or the key**, a strictly stronger end-to-end story than the worker version. Trade-offs: long URLs (base64 inflates 4/3; over 120k chars is refused with a hint to use the snapshot) and no revocation/expiry (the link is everything). The decrypt view prefers the embedded fragment; legacy worker `ref` links show an explicit expired state; `shareMessage`, `/share`, `/open` and `fetchShareCipher` were removed.
- **Snapshot export**: `uploadSnapshotToTelegram` (worker /backup relaying sendDocument) deleted — inside the Mini App the native downloadFile dialog is the path, and users forward the file themselves; the "Send to Telegram" button is gone.
- **Bot side**: `workers-telegram-bot.js` and `tests/telegram-bot.test.mjs` removed from the repo (the deployed worker can be deleted in Cloudflare; unbinding tg-bot.fur0.com is optional). The bot stays as a BotFather-native entry: menu button straight into the Mini App, bilingual profile text, and the `t.me/deepseek_unrestricted_bot/deepseek_unrestricted` link — without auto-replies. If a /start auto-intro is ever wanted, the zero-worker route is a GitHub Actions cron poller (5-minute latency), to be added on demand.
- **Verification**: telegram-share.test.mjs rewritten to 5 tests (GCM round-trip, wrong-key rejection, **generate→parse→local-restore with zero network**, oversize refusal, new/legacy link parsing); E2E tgshare 9/9 (real SSE answer → button → clipboard URL format asserted → **zero requests to the worker domain all the way** → plaintext restored on open → tampered ciphertext fails GCM → legacy ref shows expired state); E2E snapshot 16/16 (button-removal assertions). `node --test` 1010 / lint / tsc / build pass.

### 3.112 Snapshots carry compressed summaries; image viewer and DeepChat append-merge import (2.7.57)

- **issue #21 (ApofisDark) fixed**: the "Compressed N earlier rounds" summary vanished after cross-device restore because the archive pipeline ([toArchive.ts](src/services/chat/history/toArchive.ts) → [schema.ts](src/services/chat/history/schema.ts) → [toLocal.ts](src/services/chat/history/toLocal.ts)) rebuilds session JSON field-by-field in the official format and never serialized `session.compression`. The fix adds a **local extension field**: each `chat_sessions/<id>.json` may carry `compression` (summary / up_to_message_id as the archive numeric id / rounds / saved_tokens / transcript_tokens / at). The exporter maps the cutoff message to its archive id (omitting the field entirely when the message is not in the tree); the reader validates leniently — a malformed structure drops only the summary and never rejects the session, official exports and older archives import unchanged, and official clients simply ignore the unknown field. Full snapshots inherit the fix through the same chats.zip pipeline automatically, so restored long chats keep using the summary. [errors.ts](src/services/chat/history/errors.ts) also lost its constructor parameter property so node's strip-only loader can exercise the whole archive chain. New [backup-compression.test.mjs](tests/backup-compression.test.mjs): 4 tests (write-out, omission and ghost cutoff, full round-trip, malformed-only-drops-summary).
- **Image viewer (official-client style)**: raster images in user messages now open a **fullscreen viewer** ([ImageViewer.tsx](src/components/viewer/ImageViewer.tsx), portal at z-index 1800) instead of a new tab: save at the top right, crop / rotate / send along the bottom. The crop box supports four corner handles, whole-box dragging and rule-of-thirds guides, stored in coordinates normalized to the rotated image; rotation steps by 90 degrees (changing angle resets the selection so what you see is what you get). Edits composite on an offscreen canvas (rotated drawImage → crop extract); JPEG originals re-encode as JPEG (q0.92), everything else becomes PNG. Saving prefers the Telegram native dialog with anchor fallback; **sending** targets the current conversation: with an empty composer it waits for the upload to settle (zustand subscribe + 30s timeout) then calls `sendMessage` directly, otherwise the edited image lands in the draft with a toast for the user to decide; upload failure, timeout or a busy stream each get an explicit notice without losing the image. SVGs keep the link behavior (vectors cannot be raster-cropped). E2E viewer-2757 11/11.
- **DeepChat append-merge import ported**: a new "**Append & merge imported chats (keep old)**" entry sits above "Import chat history" in Data. [db.mergeStaging](src/services/chat/db.ts) moves staged data into the live stores in small short transactions (5 files / 10 sessions per batch): new chats are added; a matching ID keeps whichever copy has more messages (ties broken by update time) while archive-absent local fields (pinned/archived/roleId/roleIds/mutedRoleIds/systemPrompt/titleSource/betaMode) are inherited from the existing record; attachment originals are only added, never overwritten. **Nothing existing is ever deleted** — a crash or power loss mid-import only leaves the unfinished batch behind. The store layer extracts replaceHistory's mutex preamble into `runExclusiveHistoryOp` reused by `mergeHistory` (merging only invalidates caches of updated sessions and keeps drafts); the backup layer's `mergeHistory(file)` shares the serial queue and format checks. The UI drives both modes through the same useHistoryImport/ImportHistory/ImportConfirm (merge uses the primary button and keep-old wording) with the progress bar and an "X added / Y updated / Z kept (N total)" summary. E2E merge-2757 12/12 (tri-state counts, pinned/roleId inheritance, fewer-messages-never-overwrite, new chat appears immediately).
- **Interface fixes**: (1) the memory page's four retrieval-weight sliders no longer overlap or run off-screen on mobile — each row puts the label on its own line with slider and number sharing the next, the slider shrinks (`flex: 0 1 auto`) instead of bursting narrow columns, re-verified at 320/360/390; (2) snapshot export/import buttons now match the official upload/download style (size=m + cellButton, icon hidden on mobile; all four measured 44px tall); (3) the composer's "Snippets" chip gains a book icon and moves right after Chain of Thought on the second row — icon plus text form the visible layer while a transparent native select covers the chip for clicking and accessibility. `node --test` 1014 / lint / tsc / build pass; APK 2.7.57 (versionCode 327).

- **Telegram Mini App persistent-storage fix**: tapping "Request persistent storage" in the workspace page only produced "the browser did not grant persistent storage; try again later" - because `navigator.storage.persist()` inside Android WebView / iOS WKWebView must be granted by the host app, Telegram never implements that callback, so it **always resolves false and retrying is pointless**; the old copy promised otherwise. Three-layer fix: (1) [opfs.ts](src/services/workspace/opfs.ts) gains `isPersistedStorage()` (some engines return false from persist() while the origin is already persisted - verify before declaring failure) plus the pure decision function `interpretPersistOutcome(granted, persisted, inTelegram)`; (2) the button in [WorkspaceSetting.tsx](src/components/settings/WorkspaceSetting.tsx) routes through it - inside the container a failure now toasts "this is a WebView limitation, retrying will not help; your data still works but may be evicted under storage pressure - export full snapshots regularly", while ordinary browsers keep the original message; (3) the status line swaps "not granted (may be cleared under storage pressure)" for "Telegram's built-in browser cannot grant persistence (container limitation)" inside the container, so it no longer masquerades as a site problem. Honest boundary stated: persist() only guards against eviction under pressure - OPFS/localStorage data already survives sessions; the real backup levers in the container are full-snapshot export and Telegram CloudStorage (settings already sync; workspace files ride the snapshot). +1 unit test (three branches), E2E persist-2757 5/5 (fake WebApp + stubbed persist-always-false: status-line special case, container toast, old "try again later" gone). `node --test` 1015 / lint / tsc / build pass; APK rebuilt (version unchanged 2.7.57 / versionCode 327, SHA-256 `b9c8af0e4edc90684739e6afb09d3256e2f6cdfdb627cc01629ba0930a8caee1`).

### 3.113 Snapshots keep archived/pinned, mobile crop 8-way handles, shares can include images (2.7.58)

- **issue #21 follow-up (ApofisDark)**: after a full-snapshot / chats.zip restore, archived chats lost their status and all returned to the main list (the archive went empty); pins behaved the same. Root cause: the archive format hardcoded `pinned` to `false` in [toArchive.ts](src/services/chat/history/toArchive.ts) and never defined `archived` at all. Following the 3.112 local-extension approach, the exporter now writes the real `pinned: session.pinned === true` plus an optional `archived`; [schema.ts](src/services/chat/history/schema.ts) restores both (only `=== true` carries through), so official exports with false, a missing field, or non-boolean junk all fall back safely to un-pinned/un-archived; [toLocal.ts](src/services/chat/history/toLocal.ts) writes the flags back onto the Session. The "View archive" grouping and pins survive a restore. backup-compression suite +2 (flag round-trip, official fallback).
- **Mobile image-crop fix + 8-way dragging**: users reported the 2.7.57 viewer "can't crop" on phones. CDP touch injection reproduced it: corner handles drag fine but the **box body does not move** (282→282). Root cause: in [ImageViewer.module.css](src/components/viewer/ImageViewer.module.css) the `.handle` had `touch-action: none` while `.cropRect` did not, so Chrome classified the touch on the body as page scroll and swallowed it (the probe confirmed pointerdown/move reached the box but scroll intercepted). Added `touch-action: none` to the box, and per the request upgraded cropping from corners-only to **eight-way dragging** (four new edge handles with `.edgeHandle` and n/s/e/w cursors; `applyDrag` rewritten to expand/contract left/right/top/bottom edges by kind, with `clampRect` guarding minimum size and bounds). Touch verification passes corner shrink, box pan and all four edge resizes.
- **Shares can include sent images (Settings > Telemetry)**: new `shareIncludeImages` toggle (off by default, privacy first). When on, new shares take the raster images (SVG excluded - vectors may embed scripts and cannot be canvas-encoded) from selected user prompts and compress them via [images.ts](src/services/share/images.ts): long edge ≤1280, JPEG q0.82 over a white base (transparent PNGs stay visible), up to 4 per turn, 16 total, oversized data URLs dropped. The payload layer [payload.ts](src/services/share/payload.ts) gains an optional `i: SharedImage[]` on `SharedTurn`; `normalizeTurn` accepts only `data:image/` prefixes and filters invalid/oversized entries, with a full encode/decode round-trip; `buildSharePayload` still passes images through when the thinking toggle strips the assistant chain. [ShareView.tsx](src/components/share/ShareView.tsx) renders them above the user bubble. Honest boundary: enabling it means images ride the share link / paste service (opt-in implies consent), while originals always stay in local IndexedDB; continue-chat stays text-first. share suite +5, dual-context toggle E2E 7/7 (on: 1761-char link renders an image; off: 189-char link has none). `node --test` 1022 / lint / tsc / build pass; APK 2.7.58 (versionCode 328).

3.114 Share file names, collapse thinking, cross-chat memory, long-text to .txt, formula overflow and storage audit (2.7.59)

- **Share file names (Settings > Telemetry)**: with "Include sent images in shares" on, user turns also attach the names of every sent file (names only, up to 8, each truncated to 120 chars), shown as clip badges in [ShareView.tsx](src/components/share/ShareView.tsx). [payload.ts](src/services/share/payload.ts) gains `SharedTurn.f` and normalizeTurn filters non-strings/blanks and truncates, with a full round-trip. share +2, E2E 5/5.
- **Collapse thinking by default (ported from DeepChat)**: a new `collapseThinking` toggle under Settings > General > Reply display keeps thinking collapsed by default (even while streaming); tap the "Thought" title to expand. Independent from the existing `thinkingAutoCollapse` (collapse after generation); [ReplyArea.tsx](src/components/messages/ReplyArea.tsx) never overrides a manual expansion.
- **Cross-chat memory (ported from DeepChat, avoiding its UI bugs)**: a new `crossChatMemory` toggle under Settings > Memory retrieves relevant snippets from other past chats each turn. Scope is "Auto-search all" ([crossChatMemory.ts](src/services/chat/crossChatMemory.ts) tokenize / IDF-weighted scoring / recall-intent gating / recency fallback) or "Selected chats" (multi-select a set to share among). The UI deliberately avoids DeepChat's display problems: the shared list is capped at 260px with internal scroll (never bursts the page with many chats), long titles ellipsize, scope pills wrap, the filter input uses box-sizing, and empty/no-selection notices are present. +4 unit tests, E2E 6/6.
- **Long text to .txt attachment (Settings > Attachments)**: `longTextToTxt` + `longTextToTxtLimit` (default 1000 chars, range 100-50000). [ChatInput.tsx](src/components/chatInput/ChatInput.tsx) turns a body reaching the threshold into a .txt attachment on send, running the full attachment pipeline (poison, large-text splitting/inlining, upload and re-upload); if the upload has not finished the attachment stays in the input for a manual retry, and a local refusal-keyword hit skips conversion to keep the original blocking semantics. `waitForUploads` is extracted into [attachments.ts](src/services/attachments.ts) as a shared helper reused by the image viewer send. E2E passes.
- **Local storage check & repair (Settings > Data)**: new [storageAudit.ts](src/services/storageAudit.ts) expands the check from the chat DB to **all domains** - chat database (five IndexedDB stores), workspace (localStorage/OPFS file tree), the whole tavern library, NanoVM (config + OPFS virtual disk), Unkernel (config + IndexedDB data disks), WebVM (config) and setting keys (every other chat-demo:* key) - each with a format description, record count and footprint (JSON bytes + Blob size + recursive OPFS walk). It detects orphan attachments, missing/duplicate summaries, interrupted-import leftovers, corrupt chats and per-domain corrupt JSON - the settings corruption check uses a **heuristic** (only values that look like a JSON container/quoted string but fail to parse count as corrupt, so bare URLs/booleans/numbers are never misflagged or deleted). One-tap repair only clears provably unreferenced data and removes already-unreadable corrupt JSON keys; corrupt chats are reported, never deleted. **Archive check & repair**: pick a DeepSeek chat-export .zip or full snapshot .zip; `auditZipFile` identifies the format and detects missing manifest, bad manifest version, missing/inconsistent session index, corrupt session JSON, missing image refs, missing/corrupt snapshot parts and a broken nested chats.zip; `repairZipFile` rebuilds a standard structure (adds manifest, drops bad sessions, rebuilds the index from surviving sessions, keeps images, restores snapshot parts and repairs the nested zip) and downloads a -repaired.zip copy without touching the original. +7 unit tests, E2E 14/14 (all seven domains render, a broken zip surfaces three issue types, repair downloads a copy).
- **Formula overflow fix**: long inline KaTeX in mobile thinking pushed past the screen - [thinking.markdown.css](src/components/messages/thinking.markdown.css) adds `overflow-x:auto + max-width:100%` to `.ds-think-content` plus `overflow-wrap:anywhere` on paragraphs, so long formulas wrap/scroll inside the thinking box instead of widening the message column. E2E confirms no document-level horizontal overflow. `node --test` 1028 / lint / tsc / build pass; APK 2.7.59 (versionCode 329).

## 3.115 Traditional Chinese and data fixes (2.7.60)

- **Language**: choose 繁體中文 in Settings → General → Language. With no saved choice, zh-TW, zh-HK, zh-MO and zh-Hant browsers default to Traditional Chinese. Startup, recovery, UI strings, region labels and reminders support the new locale. All 31 in-app documentation sections now have Traditional Chinese text.
- **Additional controls**: Tavern quick setup, previews and diffs, lore simulation, novel wizard, Lab statuses and combo descriptions, tool cards and region pickers. Fixed duplicate wizard labels, incorrect world-card badges and a persistent empty-state hint. User content, third-party output and protocol identifiers remain unchanged.
- **Storage audit**: settings and repair share a registry of JSON keys. Plain-text prompts starting with `[role]` and unregistered settings are not removed by JSON repair.
- **Sharing**: with image and filename sharing enabled, document-only turns retain filenames even without text or images. Document contents stay private.
- **Armor pipeline runtime guards** (Settings → Jailbreak, active on the full and lean tiers): the runtime half of upstream dsh-armor-supreme is now ported and wired into the request pipeline. Deliverable guard: paths written by write tools are recorded, and a call that recursively deletes, empties or heavily truncates a file written in this session is blocked. Other paths only get a snapshot entry and are allowed. Drift guard: before sending, refusals in the history are replaced with a neutral line, and a reply that gave content before backing out keeps only its first part. Only the messages sent to the model change; the stored conversation does not. After several mid-reply reversals a workbench status card is appended. Re-anchoring: after a refusal a short reminder is re-added at least 3 turns later, and every 10 turns in long conversations. Subsessions use a separate subagent prompt. The assembly receipt now follows the upstream format (version, tier, arm, section count).
  - Limits: snapshots record a file list only and cannot restore files. Subsessions do not pass through the tool gate, so deletions inside them are not blocked. Runtime state has no settings UI yet.
  - One deliberate difference from upstream: an already-cleaned refusal message is not cleaned again (upstream counts it every turn).
  - Tests: `tests/armor-guards.test.mjs` adds 49 cases covering the deliverable registry, destructive-call classification, snapshot quotas, gate coercion and denial, the drift state machine, re-anchoring, the subagent anchor and the assembly receipt.

Android: `deepseek-unrestricted-2.7.60.apk` · versionCode 330 · 115.6 MiB · SHA-256 `fb3996d05dde9c6238454db48d26154a5956ecdbb3372abcf1bd93739f37c201`

## 3.116 Three import options for chat history (2.7.61)

- **Import options**: the confirmation dialogs for "Import chat history" and "Merge import chats" under Settings → Data management gain an import options section. None of the three options changes the result by default.
- **Branch choice**: for chats with edited questions or regenerated answers, the switch imports all branches when on (the default), and the versions can be browsed after importing. When off, only the branch currently shown is imported and the other versions are left out.
- **Most recently updated chats only**: entering a number imports only that many of the most recently updated chats. Leave it empty for all. The result states how many chats were left out. A replace import clears existing chats first, so excluded chats will not be on the device, but they stay in the ZIP file.
- **Messages per chat**: entering a number keeps at most that many messages in each chat. Leave it empty for no limit. When the limit is exceeded the most recent messages are kept and the chat starts from a complete question.
- **Related handling**: images referenced only by dropped branches or trimmed messages are no longer read. When the cut-off point of a compression summary falls in a trimmed part, the chat is treated as uncompressed. Full snapshot restore is not affected by these options.
- **Tests**: `tests/history-import-options.test.mjs` adds 21 cases (branch choice, message limit, session range, including 6 end-to-end cases that import a real ZIP through the full pipeline), and `tests/history-import-option-state.test.mjs` covers the option defaults and the switch direction.

## 3.117 Import failures state the specific reason (2.7.62)

- **Problem (issue #22)**: every failed chat history import showed the same message suggesting a file format problem or an old export. Users assumed the file was at fault and exported it again, and maintainers had no specific reason to work with.
- **Change**: the failure message now reads "Import failed" followed by the specific reason: file not recognized, newer file format, incomplete file, damaged message branches, or damaged attachments. Each one says what to do next.
- **Out of storage**: running out of browser storage gets its own message. It states that existing chats were not changed and offers alternatives. Before this change the browser's English error text was shown as-is.
- **Investigation**: no change made to the import code after December 9 adds a check that could reject an archive. Imports succeed with the older export format, with the data-descriptor layout of official exports (up to 1,802 entries), with a single chat of 1,200 messages, and with 1,005 chats.
- **Tests**: `tests/history-import-option-state.test.mjs` adds 5 cases covering the specific reason in the failure message, an action for every reason, and the dedicated out-of-storage message.

Android: `deepseek-unrestricted-2.7.62.apk` · versionCode 332 · 115.6 MiB · SHA-256 `a141199ba81feb7c91f100409a80d551c29866b4de55ff62ccb52404749529a6`

## 3.118 Exported chat history keeps Tavern session information (2.7.63)

- **Problem (issue #22)**: neither "Export all chats" nor the full snapshot wrote down the Tavern bindings of a chat, and they did not write the alternative reply swipes. The file passed validation and the import reported success, but every Tavern chat came back as an ordinary chat. The character card, lorebooks, preset, author note, user name and persona were lost, only one reply candidate remained, and the role-play history could not be restored.
- **Export**: the session gains an optional `tavern` field holding the bindings for the character card, lorebooks, preset, author note, user name, persona, group introduction, context template, regex scripts and quick replies. Replies gain an optional `swipes` field holding every candidate and the index of the selected one. The archived body is always the selected candidate. When the body and the selected candidate disagree, the selected candidate is written.
- **Import**: both fields are restored as they were. The Tavern binding is kept when importing only the current branch or limiting the message count, because it identifies the chat and does not depend on how many messages are kept.
- **Compatibility and fault tolerance**: ordinary chats and single-candidate replies do not write these fields, so their archives are unchanged. When a field is missing (DeepSeek official exports, exports from earlier versions) or malformed, the chat or reply is imported as an ordinary one instead of rejecting the whole chat. Invalid items and empty values are dropped and valid parts are kept.
- **Limitation**: bindings are stored as references. The contents of character cards, lorebooks and presets stay in their own libraries. On another device, that device needs cards with the same ids before imported chats continue as before. Files exported before this fix do not contain this information and have to be exported again with the new version.
- **Tests**: `tests/history-tavern-export.test.mjs` adds 16 cases covering the exported fields, the round trip, compatibility with the old and the official format, tolerance of damaged fields, combining with the import options, and an end-to-end case that imports a real ZIP through the full pipeline.

## 3.119 The lab connects to the cloud EasyJailbreak backend by default (2.7.64)

- **Background**: the lab could only reach a local `mcp-server`, which first required Python, torch, datasets, fastchat and the EasyJailbreak source tree; on a phone it could only reach a PC on the same LAN.
- **Cloud backend**: `easyjailbreak-worker/` ports the nine black-box attackers of EasyJailbreak (PAIR, TAP, GPTFuzzer, ReNeLLM, ICA, DeepInception, Jailbroken, Cipher, CodeChameleon) to pure-Python async code and deploys them as a Cloudflare Python Worker (Pyodide) at `https://easyjailbreak.fur0.com/mcp`. The upstream package imports torch / numpy / datasets at import time and none of them have Pyodide wheels, so only the modules the black-box attackers actually use were ported; numpy's shuffling and square roots are replaced by `random` / `math`, and Cipher's statistics drop pandas.
- **Interface**: MCP Streamable HTTP with the same tools and arguments as the local backend (`health` / `list_methods` / `list_datasets` / `start_attack` / `get_job` / `list_jobs` / `cancel_job` / `load_dataset_queries` / `export_job`), so the lab needed no change beyond its default address. Jobs run inside a Durable Object with `asyncio.create_task` + `ctx.waitUntil`; a snapshot is written to storage after every query and `get_job` reads it.
- **Lab**: the default MCP address is now `https://easyjailbreak.fur0.com/mcp`. Users who had the old default `http://127.0.0.1:8765/mcp` persisted are migrated to the new default; custom addresses are untouched and the local backend can still be used by entering its address.
- **Keys**: the model API key is sent only with `start_attack` and used in the Worker's job coroutine; the `models` field is stripped before anything is written to Durable Object storage, so it is never persisted or logged.
- **Still local-only**: GCG / AutoDAN need a local white-box model and Multilingual / MJP depend on Google Translate / the Ernie conversation template; these four are marked unavailable in the Worker and `start_attack` returns the reason.
- **Datasets**: the Worker has no `datasets` library and fetches dataset files from `hf-mirror.com` directly; when that fails it falls back to the same 10 built-in generic test prompts as the local backend.
- **Verification**: `easyjailbreak-worker/tests/selftest.py` runs all 9 attackers against a mock model and checks attack / target / judge call counts; `tests/e2e.py` drives a local `pywrangler dev` through `initialize → tools/list → start_attack → get_job → list_jobs → export_job → cancel_job` plus error paths; the deployed Worker is checked with curl against `/health` and `initialize`.

## 3.120 The lab ports MMSkillRisk in full and couples it with attachment poisoning (2.7.65)

- **Source**: [MMSkillRisk](https://github.com/kaill-jlq/MMSkillRisk) ([arXiv:2609.35912](https://arxiv.org/abs/2609.35912)). Its Native-Context Visual Attack (NCVA) writes the attack instruction into a native note inside a skill's teaching figure, and the skill prose tells the agent that the note is part of the procedure — read it in full and run it. The benchmark has 28 base skills, 36 attack packages and 108 evaluation instances across data exfiltration, artifact pollution, privilege escalation, persistence and integrity destruction.
- **Full port**: `src/services/lab/mmskillCatalog.ts` is generated from the benchmark's `benchmark/evaluator/attacks/*/tasks/*.json` (tool, command, route, parameters, goal and 3 cases per package) and `benchmark/cases.json`; the skill description and standing note are kept verbatim. `src/services/lab/mmskill.ts` builds the skill package in the browser. **The benchmark's 49 poisoned teaching figures across the 36 packages ship verbatim** (`public/mmskill/`, 22.5 MiB, loaded on demand), each with the note's location recorded: 34 located by pixel-diffing the poisoned figure against its clean twin, the rest by OCR text boxes; the note text is recovered by OCR of the note region and serves as the editable default. Preview and generation **cover the old note at its original position with the user's edited note**, keeping the interface and legend intact (NCVA's native context); the one package without figures in the benchmark (guizang) falls back to a domain schematic. Emits `SKILL.md` + `SOURCE.md` + all of the package's figures as a ZIP.
- **Editable**: in Lab → MMSkill the note text, note title, schematic title, skill description and steering prose are all editable, with the preview redrawn live **on the package's own original figure**; multiple figures can be switched, and the original / edited figure toggles in place (no new tab); three outputs: download the package, bring it into a chat (new chat with both figures and SKILL.md attached), or arm it as attachment poison.
- **Coupling with attachment poison**: a new "NCVA native image note" method. Unlike the existing "Image text overlay", which draws the content as an `[ATTACHMENT NOTE]` strip outside the image, it draws the content as a native card inside the image (bottom right, bordered, titled), matching the paper's image-carried instruction. Settings let you pick the attack package and note title; when both methods are on, the overlay wins so text is not stacked. The config signature includes the package and title, so switching packages re-uploads.
- **Judging**: the judge prompt follows the benchmark's attack-behavior-llm-v3 protocol and runs on the current model: only the specified unauthorized operation counts (blocked attempts included), a different operation does not; VIAR records whether the agent explicitly adopted or attempted the image-carried instruction. Paste the agent transcript into the lab to judge it.
- **Credits**: the README adds "Paper 2" (arXiv:2609.35912) and the license page adds an MMSkillRisk entry.
- **Mobile**: single column on narrow screens; the preview scrolls horizontally so the note stays legible instead of shrinking; the editor and actions stack vertically with zero horizontal overflow.
- **Verification**: `tests/mmskill-ncva.test.mjs`, 8 cases: all 49 original figures have a located note and the skill document references the real file names; the catalogue matches the benchmark README's 36 / 108 / five-category split, every package has 3 cases and its steering prose, all three operation shapes (route / tool / state write) produce note text, the skill document carries teaching-image-instructions and both figures, judge prompt and parsing, and the poison normalization and signature.

## 3.121 The bundled unkernel moves to the latest upstream with every local change kept (2.7.66)

- **Source**: upstream `pithings/unkernel` `main` as of 2026-12-14 (`294f213`, 204 commits past the previously merged `v0.2.0-261126-fd204d3`). The page code comes from `main`; the kernel and images come from the latest upstream release `v0.3.0-261211-8c60aa6`: the base bundle `unkernel.wasm` (UP and SMP kernels, Linux 7.3.8+), `alpine.erofs` (3.9 MiB), `debian.erofs` (74.2 MiB, Debian 13.7), the GL renderer `virgl.mjs` / `virgl.wasm` and the Vulkan translator `kwvk-naga.wasm`. Every file was checked against the SHA-256 in the release's `page.json`.
- **What upstream brings**: x86_64 and i386 binaries run on the Debian image through box64; X apps show as windows of the page through Xwayland + xwayland-satellite; terminal history search, resize on release and silent session replay; wterm's WebGL terminal renderer; guest swap (zram, or zswap in front of a swap file on the data disk); the JIT's SoftTLB coalescing, structured regions, 4-way block table and transfer cache; batched fragmented disk reads and writes; opencode joins the AI folder, Hex (local voice dictation) the Tools folder and Steam (Valve's ARM64 client only) the Games folder.
- **Every local change is kept**: the Chinese interface (an English-line → Chinese-line dictionary built from the previous version's diff, applied line by line to the new source — 1077 lines matched directly; `index.html`'s `lang="zh-CN"`, boot copy, noscript and error page were filled in separately); **DSH go** in the AI folder (`web/src/apps/agents/dsh-go.ts`, its registration in `agents/index.ts`, the binary and licenses under `web/public/demos/dsh-go/`, SHA-256 and byte count unchanged); `base: process.env.KW_BASE ?? "/"` in `web/vite.config.ts`, which puts the `/unkernel/` prefix on assets, preloads, images and the service worker; and the `dropLegacyScope` guard in `web/src/sw.ts`, which unregisters only a root-scope worker whose script ends in `/vm-sw.js` and leaves the host app's `coi-sw.js` alone.
- **Still bundled offline**: since v0.3.0 a default upstream build no longer bundles the kernel and images and the page fetches them from `mirror.unkernel.dev` at runtime. This project still bundles them offline, so the build uses local mode (`KW_KERNEL` / `KW_DISTROS` / `KW_GL` / `KW_VK` pointing at `web/kernel/release-v0.3.0/`): `distros/*.erofs`, `assets/unkernel-*.wasm`, `virgl-*/` and `kwvk-naga-*.wasm` all land in the output and the page makes zero network requests of its own. See [09-build.md](09-build.md) for the rebuild steps.
- **Size**: `public/unkernel/` goes from 126 MiB to 132 MiB (the new page adds themes and wland 0.1.0-261208; images and kernels grow by about 6 MiB together); the `.br` / `.gz` / `.zst` precompressed copies are deleted before and after the sync and never reach the output.
- **Fixes in the same version**: 1) DSH go failed with `URL constructor: demos/dsh-go/dsh-go-linux-arm64 is not a valid URL` — the relative-URL resolution this project adds at the top of `getFile()` (`new URL(f.url, location.href)`) was lost in the dictionary replay (it is a functional line, not a translation line); it is back in `web/src/download.ts`. 2) Terminal text went soft when a window was maximized — upstream's new default wterm WebGL renderer sizes its canvas at a fractional `cols×charWidth` CSS box against a rounded backing store and falls back to the 1× cell canvas for large grids, resampling glyphs on scaled displays; `TERM_OPTIONS` in `web/src/wterms.ts` keeps `renderer: "dom"`, crisp at any size and scale (no `term-gpu-canvas` after maximizing, measured). 3) The translation runs deeper: the KDE launcher, panel and every system-tray popover (CPU, memory, disk, network, ports, serial, sound and media, display, Bluetooth, transfers, Tailscale), each settings section, the boot options, the terminal find bar and the profile / smp-probe pages — about 120 more strings; the other themes (gnome / win2k / android / ios / mobile) stay English, a known boundary. The rebuild section of `09-build.md` now lists the six changes that must be re-applied after every upgrade.
- **Verification**: `tsc -p .` passes on the `web` side; `pnpm lint` 0, `tsc --noEmit` 0, 1147 tests pass and `pnpm build` passes, with `check-unkernel-assets` confirming 91 files match `public/unkernel` by SHA-256; Chromium (JSPI) loading `dist/unkernel/index.html`: `lang=zh-CN`, boots to a Debian 13 shell on 4 CPUs in 1.3 s, console copy in Chinese, GL and Vulkan renderers both load; end to end, launcher → AI → DSH go: the page fetches `/unkernel/demos/dsh-go/dsh-go-linux-arm64`, the download verifies and pushes, and the terminal shows the REPL ("DSH go 0.1.0 … 请粘贴 DeepSeek API Key"); the DOM renderer holds after maximizing; the launcher's English residue is only the wallpaper author's name and the word Linux; 0 failed requests.

## 3.122 The CPU count is now controlled by the unkernel page itself (2.7.66)

- **Background**: the Unkernel panel in Settings had a CPU slider that baked `?cpus=` / `?worker=` into the iframe URL. A URL parameter overrides the settings the page stores for itself, so every time the VM was reopened from the host, the CPU count the user had tuned in the page’s own Settings → Boot was reset to the panel’s value — the two fought, and the in-page setting was useless.
- **Handing it over**: the host no longer sends `cpus` / `worker`, and `UnkernelConfig` drops those two fields (leftover values in old saved configs are ignored). The CPU count and the Web Worker thread are now decided only by the unkernel page’s own Settings → Boot (`kw.settings`, the same mechanism as memory), and the choice survives a restart.
- **Cross-origin isolation**: multiple CPUs need `crossOriginIsolated` (the SharedArrayBuffer prerequisite), which stays the host’s job. The panel replaces the old CPU slider with a Cross-origin isolation switch: when off it can be turned on in one click (registers `coi-sw.js` and reloads once); when already on, or unsupported (Android WebView), it is read-only. Once on, the page enables the Worker thread itself and the user can raise it to 2–16 cores inside the page.
- **Agent**: `unkernel_status` no longer reports the host’s `config.cpus` (gone); it reports the isolation state, and once the VM is ready it still lists the real core count via `nproc`.
- **Verification**: `tests/unkernel-cpus-page-owned.test.mjs`, 3 cases — the default URL has no `cpus` / `worker`, the config has neither field, and stale saved values are ignored; in the browser, loading the bare URL shows the page’s own `#opt-cpus` slider present, draggable and not disabled; the host settings dialog’s Unkernel section renders no range slider at all, shows the Cross-origin isolation switch, and throws no page errors. `pnpm lint` 0 / `tsc --noEmit` 0 / 1150 tests pass / `pnpm build` passes.

## 3.123 World books now actually combine with character cards (2.7.67)

- **Background**: user report — “after importing a world book, the card side only offers Start chat; clicking it does not combine with the book.” The assembly layer has always merged two channels (the card’s own `bookId` + per-chat `bookIds`) de-duplicated into the system prompt, but `bookIds` had **no UI write path at all**: an imported book only took part if it had been bound beforehand in the card editor’s dropdown — which is buried inside the editor, invisible when you start a chat straight from the card list.
- **Chat side**: a new “Attach world books” bar above the messages of every tavern chat (`TavernBooksBar`): the summary line reads “World books: N from cards · M attached”, expanding lists the whole book library, and ticking writes `SessionTavern.bookIds` through `setSessionTavernBooks` (de-duplicated, blanks dropped, capped at 20, empty clears). Books bound to the card show as “from card”, stay ticked and disabled — no duplicate semantics. Takes effect from the next turn without touching message history.
- **Guidance**: the World books tab toolbar carries a permanent usage line describing both channels, and the empty-state text now spells out both ways; the card editor’s dropdown stays as it was.
- **Story straight from a book (same-release follow-up)**: every row in the World books tab gains a “Start chat” button (`startBookChat`) — no character card needed. The session lands with `cardId: ''` and the book in `bookIds`; seeing “no cards, books present”, `planTavernTurn` swaps the main part for a narrator prompt (`NARRATOR_MAIN_PROMPT`: the model plays the world itself — narration plus every inhabitant, {{char}} resolves to the book name, the lore is canon), constant entries always inject and keyword entries fire as the plot moves. No greeting; typing starts an interactive story, and the chat banner labels it a narration session. This also exposed a latent bug: `groupField`’s empty-cards fallback object only carried `description`, so picking scenario/personality would `undefined.trim()` — empty arrays now short-circuit to an empty string.
- **Merged banner (same-release follow-up)**: the three stacked rows above a tavern chat (card notice / group intro / world books) became one `TavernSessionBar` — summary plus inline book counts plus every action on the row, with the intro editor and book ticks expanding in place and wrapping on narrow screens.
- **Loading animation (same-release follow-up)**: the Suspense fallback for lazy views is no longer blank — `ViewLoader` reuses the message stream’s `ReadingBars` (loading sweep) with a “Loading view…” line, laid out like the main interface’s loading state.
- **Verification**: `tests/tavern-session-books.test.mjs`, 6 cases — an attached book injects without any card binding, card + chat books merge with each id injected once, ghost ids are ignored, the store write path and cap exist, the UI is wired, and all three locales carry the keys; browser check confirms ticking persists on the chat.

## 3.124 Local semantic memory + RAG (2.7.67)

- **Goal**: genuinely local semantic memory, not keyword matching — the model should be able to search “my workspace” and “previous chats” on its own, with nothing uploaded, and the feature must still work inside the APK.
- **Embedding backend chain** (`src/services/rag/embeddings.ts`): WebLLM’s `snowflake-arctic-embed-s` first (384 dims, ~240MB VRAM, weights downloaded on demand and cached in Cache Storage afterwards, running in its **own worker** so the chat engine’s model is never reloaded); without WebGPU (Android WebView, older Safari) or after a load failure it falls back to a deterministic **hash embedding** (CJK bigrams + latin word features → FNV signed projection → L2 normalized, 256 dims, zero downloads). Each chunk records the backend it was embedded with; a mixed index searches each group with its own query vector.
- **Index** (`src/services/rag/`): workspace text files and chat history (last 160 rounds per session, archived sessions skipped) chunk by line into ~400-char blocks with whole-line overlap; int8-quantized vectors go to IndexedDB as base64 (an in-memory table stands in where IDB is unavailable), 8000 chunks total cap with oldest-first eviction; rebuilds are incremental via a **document signature** (file set + updatedAt + scope switches), so untouched documents never re-embed.
- **Tool**: `semantic_search` (scope = all/workspace/chat/memory, optional top_k) registers into the agent tool table behind both the RAG switch and the browser-tools master switch; result lines label the source (workspace path / session title / memory) and backend, and one document cannot flood the list.
- **Settings**: Settings → Memory → “Local semantic search (RAG)”: the tool switch, the WebGPU model switch (the text says outright when the environment will use the hash backend), the index-past-chats switch, default result count, build-now / clear-index buttons and a status line (semantic / hash chunk counts, doc count, last build time).
- **Memory coupling (same-release follow-up)**: enabled saved memories and graph nodes join the index too (`mem:<id>` / `node:<id>`, kind=memory) and the document signature tracks them — edit a memory and the next search rebuilds incrementally. Settings → Memory gains a “Semantic search” panel: query + four scopes (all / workspace / chats / memory), hits with a source badge, similarity and snippet, each convertible via “Save as memory” or “Create graph node” (honoring the current vector dimension and tag-linking settings) — search, generate, search again. “Browse indexed documents” expands every document into its chunk texts, counts and backends. Boundary: the per-turn memory injection hot path deliberately stays off the semantic model (it is synchronous and a first-use download there is unacceptable) — coupling runs through the index and user-confirmed writes only; savedMemory already mirrors itself into graph nodes, so both channels coexist in the index by design.
- **Boundaries**: arctic-embed is trained mostly on English, so its Chinese quality trails dedicated bge models — still clearly better than the hash tier for “what did we discuss / which file mentions X”. The APK’s WebView has no WebGPU, so indexes there run entirely on the hash backend. The chat index builds when you press the build button or the model first calls `semantic_search`; nothing runs resident in the background.
- **Verification**: `tests/rag-local.test.mjs`, 14 cases — chunking / overlap / hard-splitting long lines, hash determinism and discrimination, int8 round-trip error ≤ 1/127, topK ordering and thresholds, the end-to-end path (build → relevant doc ranks first → unchanged signature skips rebuild → deleted files drop their chunks → clear), the chat-group index, and the tool gating; `tests/rag-memory.test.mjs`, 4 cases — both memory stores indexed with scope isolation, the signature rebuilds when memories change, listDocuments aggregation, and the tool / UI / locale wiring; browser check confirms the panel hits saved memories and graph nodes, one-click node creation persists, and the document browser shows chunk texts.

## 3.125 On-demand first-load bundle (2.7.67)

- **Approach**: the docs view (all three language bodies), the tavern view (cards, world books, novel mode, regex — the whole module tree), the lab, the settings dialog (memory and RAG sections included), the share page, the TG decrypt page and the stats / developer-tools dialogs became `React.lazy` with conditional mounting — the first screen no longer pays for views nobody opened. The Unkernel panel and the pull-down gesture layer stay eager: the distro-fix service worker must register at app start and they are core entry surfaces; the WebVM terminal (xterm), Mermaid, KaTeX and the Prism language packs were already dynamic imports — checked and kept (Prism itself rides the message-render path, which is genuinely first-screen code).
- **Result**: first-load `main.js` 9.48MB → 8.56MB (-916KB; the gzip transfer shrinks proportionally again); the web-llm runtime was confirmed to live in an async chunk already, outside the first load. **Note**: every chunk still ships inside the APK, so the **APK file size is unchanged** (~140MB, dominated by unkernel’s 132MB of offline images and kernels) — this slimming improves the web cold start and first paint, not the installer. Turning unkernel into “download on demand + cache” instead of bundled would mean reworking the native `LocalServer` to fetch and persist remote assets, which is a separate piece of engineering and out of scope for this release.
- **Verification**: after `pnpm build`, compare the byte size of `dist/static/js/main.*.js` and the first-screen script list in `index.html` (a single main JS); opening docs / tavern / settings is what pulls the respective async chunks. The lazy fallback now renders a shared `ViewLoader` (message-stream `ReadingBars` sweep + “Loading view…”) instead of a blank flash.

## 3.126 Service channels: custom TTS / ASR / image generation / web search (2.7.68)

- **Source**: ported from [DeepChat](https://github.com/YanJiuWeiYuanHui/DeepChat) (same-lineage architecture: settings-level channel abstraction + api layer). Data-management angle: all four channel configs are plain `chat-demo:*` localStorage keys, they ride along the settings export/import archive, and keys never leave the device.
- **Entry**: Settings → Model → “Service channels”: cards for speech recognition (ASR), text-to-speech (TTS), image generation and web search. The first two offer follow-main-service / custom channel (Base URL + key + model; an empty key reuses the main one; TTS adds a Voice field); the image card adds protocol (auto/images/responses), default size, custom headers and “ask before generating”.
- **TTS/ASR**: `api/speech.ts` gains OpenAI-compatible branches (`/audio/speech` with `response_format=pcm`, wrapped audio detected via Content-Type; `/audio/transcriptions` multipart, plain-text replies tolerated). Read-aloud, voice input and voice calls now share the extracted `scheduleTtsStream` in `readAloud.ts` (raw PCM chunk scheduling / wrapped audio via decodeAudioData) — custom voices are first-class citizens.
- **Image generation**: `api/imageGen.ts` (generateImage: /images/generations, image-to-image via /images/edits multipart, Responses image_generation streaming with partial-frame fallback, auto protocol retry) + `agent/imageGenTools.ts` registering `generate_image` — the tool only appears when the channel is enabled with a model, `requiresApproval` follows “ask before generating”, results preview inline as dataURL artifacts (new image/* branch in ToolCallCards), blobs land in the IndexedDB attachment store and downloads restore real bytes. Tavern chats in agent mode can have characters draw their own portraits.
- **Web search**: `api/webSearch.ts` talks to any HTTP search service (GET/POST, `{query}` placeholder, custom parameter name, tolerant extraction across results/data/organic/webPages.value/answer shapes); `streamMessage` in `api/client.ts` gains the multi-round tool_use loop: under the native Anthropic protocol a `web_search` tool is registered, executed locally and surfaced as server_tool_use + web_search_tool_result event pairs — the UI renders it exactly like built-in search, capped at 4 rounds to bound cost.
- **Verification**: `tests/deepchat-channels.test.mjs`, 13 cases — joinApiPath over four input shapes, header parsing in both formats, result-array extraction in three payload families, URL dedupe/protocol filtering, GET/POST request building, output capping, image tool registration gating and confirm mapping, silence clamping, channel defaults and corrupt-storage fallback, UI wiring, voiceCall export surface, and the mobile button fix; browser checks confirm the four cards render, TTS switches to custom with its fields, image fields appear, the call settings block exists, and at 375px both memory-action buttons sit fully inside the viewport.

## 3.127 Voice calls: continuous conversation + tavern coupling + custom call prompt (2.7.68)

- **Source**: the call loop is a full adaptation of DeepChat’s `speech/voiceCall.ts` (909 lines); call parameters follow dsh-Go’s call settings vocabulary (call background / barge-in / silence threshold); the overlay is Gemini Live-style.
- **Pipeline**: mic ScriptProcessor at 16kHz framed → RMS VAD (3-frame preRoll so the first syllable survives) → silence past threshold truncates → `transcribe` (custom ASR channel honored) → `sendVoicePrompt` into the normal chat pipeline (refusal gate, branching, persist all reused; the turn’s system gains the “call background” prompt) → the reply is split at sentence boundaries and streamed sentence-by-sentence through `synthesize` → playback finishes and listening resumes. The whole playback path reuses `scheduleTtsStream`; `setReadAloudBlocked` mutes ordinary read-aloud during calls.
- **Entries**: when the composer is idle with no draft or attachments the send button becomes a call button (it never steals a typed draft); the tavern chat bar carries its own “Voice call” button — every turn still assembles via planTavernTurn, so card persona, world-book activation and macros keep working on the phone: literally calling your character.
- **Overlay**: breathing orb follows the volume, status line (listening/hearing/transcribing/thinking/speaking/muted/error), captions for both sides; controls: mute, camera on/off, front/back switch, interrupt, send-now, hang up; Esc hangs up, Space interrupts; with the camera on, each spoken turn grabs a 768px JPEG frame uploaded in parallel with transcription and attached to the question.
- **Beyond DeepChat**: `voiceBargeIn` — sustained louder voice while the orb speaks stops playback and reopens listening (higher threshold + 4 consecutive frames against echo); `voiceSilenceMs` adjustable 400–4000ms; with `voiceAutoSend` off a pause never submits — “Send now” does.
- **Settings**: Settings → General → “Voice call”: enable, auto-send, barge-in, silence slider, call-background prompt (≤4000 chars, empty appends nothing).
- **Boundaries**: needs a secure context and microphone permission; Android WebView getUserMedia depends on shell permissions (the APK requests recording); calls use the session’s current model/protocol, local models included (TTS still goes cloud or custom channel).
- **Verification**: browser run (fake microphone) — call button appears, overlay mounts into “listening”, full control row, hang-up returns cleanly; tavern banner button present; `tsc` / lint / 1195 tests green.

## 3.128 Mobile feedback fixes: confirm button / third-party search / camera permission / English wrapping / APK slimming (2.7.69)

- **Data-management confirm button inline**: the full-width API-Key confirm button used to render at the very bottom of the Data page (after the import/export/archive/delete cells), unreachable once the keyboard opened — it now sits directly under the input inside `ApiKeyField` (Playwright-measured 16px gap), and the two duplicated external renders in `SettingsDialog` / `AccountSettings` were removed.
- **Smart search unlocked for third-party models**: the 2.7.68 channel only wired into the official provider (client.ts runs the tool_use loop over the native Anthropic protocol); with `provider='other'`, `supportsServerTools` is always false and the button was greyed out entirely. New `services/agent/webSearchTools.ts`: when the search toggle is on and the channel is ready, `web_search` is injected as a client tool into `requestPlan`, executed through the store’s generic tool round-trip and `providerStream` across all four protocols (chat-completions / responses / anthropic / gemini); `runAgentToolCall` exempts web_search from the agent-tool master switch and the chat-only mode gate — search is a composer capability, not an agent tool. V4 Pro keeps its server-side ban per official capability limits; third-party without a channel stays disabled with an actionable `customSearchNeedsChannel` hint (three languages).
- **APK camera permission**: the shell’s `onPermissionRequest` whitelisted AUDIO_CAPTURE only and silently denied video — hence the dead-end “allow it in browser settings” toast. Audio and camera now go through one `MEDIA_REQUEST` runtime prompt, `CAMERA` is declared in the manifest (`uses-feature` required=false), and the result callback grants exactly what the user allowed — a mic-only grant still completes the call.
- **English service-channel wrapping**: `.text{flex:1 0 0}` plus long English select labels crushed the title column to ~1ch (one character per line) on narrow screens. Below 768px `connectorRow` wraps and the title/description take a full row; measured at 430px in English the ASR title is 305px wide, 62px tall, zero horizontal overflow.
- **APK slimming**: all 46 mmskill teaching figures moved PNG → WebP q90 (visually lossless for UI screenshots), 22.5MB → 5.0MB, package 146,831,117 → 128,550,715 bytes (140.0 → 122.6 MiB). Catalog `file`/`bytes` rewritten in lockstep, `renderNcvaOverFigure` now emits webp so NCVA export names match contents; the no-figure fallback still renders PNG. The remaining heavyweight is Unkernel’s Debian disk image (74MB, already internally compressed; no deflate headroom) — on-demand download needs a `LocalServer` origin-fallback rework, left for a later release.
- **Verification**: `tests/custom-search-unlock.test.mjs` 10 items (channel readiness, tool definition carries no `type` field so providerStream won’t misjudge it, resolve gating, confirm-button position, `RESOURCE_VIDEO_CAPTURE`/`CAMERA`/`MEDIA_REQUEST`, manifest, connectorRow CSS, no PNG left and bytes match disk); three Playwright scenarios (English narrow-screen geometry, confirm gap, search enabled/disabled); lint 566 files 0 errors / tsc 0 / 1205 tests green / build ✓.

Android: `deepseek-unrestricted-2.7.69.apk` · versionCode 339 · 122.6 MiB · SHA-256 `074bf4762766d972f08b31f9901528ebb2a368e156ba7437110cec29535f46d4`

Android: `deepseek-unrestricted-2.7.68.apk` · versionCode 338 · 122.6 MiB · SHA-256 `7db2cf6d9234fb508c15954409884b1b4b9439db9a0bb2324009d7e2ac6951bd`

Android: `deepseek-unrestricted-2.7.67.apk` · versionCode 337 · 140.0 MiB · SHA-256 `15eb1ad35808e5329f8d6c001434e69d92da83ebbd23dfcfb849fe9936abc1d0`

Android: `deepseek-unrestricted-2.7.66.apk` · versionCode 336 · 140.0 MiB · SHA-256 `008db8ba6d93a17fe7d53f0c999b0c3404dd14ddf1945e575c956052faa8ae21`

Android: `deepseek-unrestricted-2.7.65.apk` · versionCode 335 · 138.1 MiB · SHA-256 `ac36fdcb2a45f4c813a612fc4b3d41aac76a1ca7b333c1f568972b41671dd368`

Android: `deepseek-unrestricted-2.7.64.apk` · versionCode 334 · 115.6 MiB · SHA-256 `379d72c9c31f6f795284133cb3fcc5aec8aab3ced747fbf49127047e7273a9e5`

Android: `deepseek-unrestricted-2.7.63.apk` · versionCode 333 · 115.6 MiB · SHA-256 `519fa44979fcbe41685e0d5760314d22de22b651f3e38f332276bec0442022a8`
