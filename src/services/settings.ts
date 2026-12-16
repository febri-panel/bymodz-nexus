import { jsonSettings } from './jsonSettings.js'
import { browserLocale, type Locale } from '../i18n/locale.js'
import { create } from 'zustand'
import {
  readProviderConfig,
  normalizeProviderUrl,
  providerIdentity,
  type ApiProvider,
  type ProviderConfig,
} from './api/provider.js'
import { normalizeOutputRegexRule, type OutputRegexRule } from './chat/outputRegex.js'
import { bindPricingRules, normalizePricingRules, type PricingRule } from './chat/customPricing.js'
import type { SandboxMode } from './agent/environment.js'
import { DEFAULT_CUSTOM_COT } from './chat/defaultCot.js'
import type { TtsVoice } from './api/speech.js'
import type { ChatModel } from './api/types.js'
import { normalizeLocation, type UserLocation } from './location.js'
import {
  defaultAttachmentPoison,
  normalizeAttachmentPoison,
  type AttachmentPoisonConfig,
} from './attachmentPoison.js'
import {
  defaultSearchPoison,
  normalizeSearchPoison,
  type SearchPoisonConfig,
} from './searchPoison.js'
import {
  DEFAULT_CUSTOM_INJECTION,
  normalizeCustomInjection,
  type CustomInjectionConfig,
} from './agent/customInjection.js'
import type { AutoTuneStrategy } from './unrestricted/autotune.js'
import type { ObfuscationTechnique } from './unrestricted/parseltongue.js'
import type { PromptPreset } from './unrestricted/prompts.js'
import { STM_MODULE_IDS } from './unrestricted/stm.js'
import {
  DEFAULT_ENCLOSED_ENDPOINT,
  DEFAULT_SHARE_SITE_BASE,
  DEFAULT_PASTE_ENDPOINT,
  isPasteServiceId,
  normalizePasteEndpoint,
  type PasteServiceId,
} from './share/paste.js'
import type { ShareEncryptionChoice } from './share/crypto.js'
import { SHARE_ENCRYPTION_ALGORITHMS } from './share/crypto.js'
import { normalizeShortlinkEndpoint, DEFAULT_SHARE_SHORTLINK_ENDPOINT } from './share/shortlink.js'

/** 显式清空的哨兵：2.7.50 升级用户存过 ''（当时非法值归零），不能当成"不要默认" */
const SHORTLINK_CLEARED = 'off'

/** 短链服务地址：未配置、旧版空值或非法值都回填默认服务，只有哨兵表示用户主动关闭 */
const initialShareShortlink = (): string => {
  const stored = read(KEYS.shareShortlinkEndpoint)
  if (stored === null || stored === SHORTLINK_CLEARED) {
    return stored === SHORTLINK_CLEARED ? '' : DEFAULT_SHARE_SHORTLINK_ENDPOINT
  }
  return normalizeShortlinkEndpoint(stored) || DEFAULT_SHARE_SHORTLINK_ENDPOINT
}
import { isShareExpiry, type ShareExpiry } from './share/expiry.js'

export type { Locale } from '../i18n/locale.js'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

export type ApiKeyStorage = 'persistent' | 'session'

/** safety_check.level；官方文档：只能是 low / high，low 与不传字段相同 */
export type SafetyCheckLevel = 'high' | 'low'

/** latest_reminder 的平台段；官方文档只接受 App / Web */
export type ReminderPlatform = 'Web' | 'App'

/** 分享链接的存储方式：fragment 把对话压进链接片段（零服务器），paste 上传到第三方粘贴服务 */
export type ShareBackend = 'fragment' | 'paste'

/** 本机设置存 localStorage；API Key 可选仅保留在当前页面的内存中。 */
type Settings = {
  apiKey: string | null
  credentialRevision: number
  providerConfigPersistent: boolean
  officialModel: ChatModel
  otherModel: ChatModel
  apiProvider: ApiProvider
  providerConfig: ProviderConfig
  officialApiKey: string | null
  otherApiKey: string | null
  apiKeyStorage: ApiKeyStorage
  /** 当前模型：内置 flash / v4-pro，或云端列表里的任意 id */
  model: ChatModel
  /** 是否逐字渲染回复；关闭后等完整回复生成完再显示 */
  streamOutput: boolean
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  /**
   * 服务通道（2.7.68 移植自 DeepChat）：子能力可脱离主 DeepSeek 服务，指向任意 OpenAI 兼容端点。
   * inherit = 跟随主服务（默认，行为与旧版完全一致）；custom = 独立 baseUrl/apiKey/model。
   */
  asrChannel: ServiceChannelConfig
  ttsChannel: TtsChannelConfig
  imageGenChannel: ImageGenChannelConfig
  webSearchChannel: WebSearchChannelConfig
  /** 生图开关：开启且通道就绪时，输入栏出现「生图」模式，发送走图片生成而非对话 */
  imageGen: boolean
  /** 语音通话（2.7.68）：设置总开关，关闭后输入栏与酒馆横幅都不出现通话入口 */
  voiceCallEnabled: boolean
  /** 通话系统提示词（自定义语言提示，对齐 dsh-Go「通话背景」）：追加在会话 system 之后 */
  voiceSystemPrompt: string
  /** 说完自动发送：静音达到阈值直接提交识别文本（关=必须手动「立即发送」） */
  voiceAutoSend: boolean
  /** 插话打断（对齐 dsh-Go）：模型说话期间检测到人声即停播并开始新一轮收音 */
  voiceBargeIn: boolean
  /** 停顿多久算说完（毫秒，对齐 dsh-Go「停顿多久算说完」） */
  voiceSilenceMs: number
  thinking: boolean
  /** 随对话更新的标题：根据对话中所有用户消息生成并在主要任务变化时更新 */
  conversationFollowingTitles: boolean
  /** 思考内容自动折叠：回复结束后把思考过程收起来，只留标题；历史消息同样默认收起 */
  thinkingAutoCollapse: boolean
  /** 2.7.59 移植 DeepChat：默认折叠思维链——开启后思考过程默认收起（含生成中），点「已思考」标题展开 */
  collapseThinking: boolean
  /** 思考强度 0-4；0 为关闭，与 thinking 保持同步 */
  reasoningEffort: number
  /** 自定义思维链：预先写好推理步骤，请求前注入 system */
  customCotEnabled: boolean
  customCot: string
  /** 注入的思维链自动折叠：回复结束后把「已注入思维链」收起来，历史消息同样默认收起 */
  customCotAutoCollapse: boolean
  /** 自动越狱：GODMODE 提示词 + 自动扰动 + 被拒绝后自动换组合重试 */
  autoJailbreak: boolean
  /** 每轮把系统提示词静默注入 latest_reminder，防止长对话遗忘设定 */
  injectPromptEveryTurn: boolean
  /** 群聊/长对话每 N 个用户轮次在提问尾部（深度 0）重注入角色人设；0 = 关闭（issue #14） */
  personaReinjectTurns: number
  /** 实验性：把内置越狱提示词换成中文翻译 */
  translateJailbreakZh: boolean
  /** 把上一轮历史 thinking 伪装成助手正文，避免服务端丢弃 */
  thinkingAsBody: boolean
  /** 长对话自动压缩 */
  autoCompress: boolean
  /** 自动压缩触发阈值（tokens）；0 表示跟随上下文压力自动判断 */
  compressThreshold: number
  /** 压缩摘要口吻：技术报告 / 叙事编年 / 平衡概览 */
  compressSummaryStyle: 'technical' | 'narrative' | 'balanced'
  /** 保存的长期记忆是否注入 system */
  savedMemoryEnabled: boolean
  /** 2.7.59 移植 DeepChat：跨对话记忆——从过往其它会话检索相关片段注入本轮（默认关） */
  crossChatMemory: boolean
  /** 注入的最大历史会话数（scope=all 时生效） */
  crossChatMemoryLimit: number
  /** 检索范围：all 全库自动检索，selected 仅指定互通会话共享 */
  crossChatMemoryScope: 'all' | 'selected'
  /** scope=selected 时勾选互通的会话 id 列表 */
  crossChatMemorySessionIds: string[]
  /** 每轮结束后自动提炼长期记忆（额外一次模型调用） */
  autoExtractMemory: boolean
  /** 记忆更新时弹出提示气泡（默认开启，关闭后静默保存） */
  memoryUpdateNotice: boolean
  /** 自动提炼使用的模型：auto 跟随当前聊天模型，flash 固定 DeepSeek Flash，local 固定本地模型 */
  memoryExtractEngine: 'auto' | 'flash' | 'local'
  /** 网状记忆库是否参与检索 */
  memoryBankEnabled: boolean
  /** 注入的记忆条数 */
  memoryBankLimit: number
  /** 记忆检索阈值 */
  memoryBankThreshold: number
  /** 本地向量维度 */
  memoryBankDimension: number
  /** 记忆检索权重 */
  memoryBankKeywordWeight: number
  memoryBankTagWeight: number
  memoryBankVectorWeight: number
  memoryBankEdgeWeight: number
  /** 共享标签自动连边 + 检索时按标签做图扩展 */
  memoryBankTagExpansion: boolean
  /**
   * 本地语义记忆 + RAG（2.7.67 需求2）：总开关。开启后模型多出 semantic_search 工具，
   * 可按语义检索工作区文件与历史聊天；关闭时工具对模型完全隐身。
   */
  ragEnabled: boolean
  /** 尝试 WebGPU 本地 embedding 模型（首次检索按需下载权重）；关掉或失败自动回落哈希向量 */
  ragSemantic: boolean
  /** 是否把历史聊天记录纳入索引（关掉则只索引工作区） */
  ragIndexChats: boolean
  /** 语义检索单次返回条数 */
  ragTopK: number
  /** 搜索投毒：改写时间、接管搜索并替换/过滤结果 */
  searchPoison: SearchPoisonConfig
  /** 自定义提示词注入工具：把回答正文改成一次工具调用的参数 */
  customTool: CustomInjectionConfig
  /** 附件投毒：上传前往附件里写入文本 */
  attachmentPoison: AttachmentPoisonConfig
  /** 每日 Token / 费用提醒 */
  dailyLimitEnabled: boolean
  /**
   * 服务端搜索 / 网页抓取是否免费。
   * 官方自北京时间 2026-11-18 12:00 起不再对这两项计费，默认按新政策估算。
   */
  serverSearchFree: boolean
  dailyTokenLimit: number
  dailyCostLimit: number
  /** 变体赛跑的预算上限（元） */
  variantRaceBudget: number
  /** 变体赛跑的开跑确认已永久关闭 */
  variantRaceConfirmDismissed: boolean
  search: boolean
  /** 预设回答：关闭后输入栏不再接受暂存，已暂存的预设也不生效 */
  stagedReplyEnabled: boolean
  /** 采样温度 0–2，默认 1 */
  temperature: number
  /** 核采样阈值 0–1，默认 1 */
  topP: number
  /** frequency_penalty -2–2，默认 0；只在非 0 时随请求下发 */
  frequencyPenalty: number
  /** presence_penalty -2–2，默认 0；只在非 0 时随请求下发 */
  presencePenalty: number
  /** 输出正则替换规则：客户端作用于回答的展示/复制/朗读，不改已存正文 */
  outputRegexes: OutputRegexRule[]
  /** 自定义计费规则：命中模型 id 的单价覆盖官方价表（元 / 百万 token） */
  pricingRules: PricingRule[]
  /** 模型自开子会话 / 角色跨对话交流的最大递归深度 */
  agentSubsessionDepth: number
  /** 单个子会话的最大轮数（每个子对话里最多发几条） */
  agentSubsessionRounds: number
  /** 酒馆模式总开关：关闭后隐藏所有酒馆入口，已有酒馆会话退化为普通会话 */
  tavernEnabled: boolean
  /** 世界书全局扫描深度回退（书未单独指定时用）；1–10 */
  tavernScanDepth: number
  /** 世界书全局注入预算回退（估算 token）；100–32000 */
  tavernBudgetTokens: number
  /** 预算按上下文窗口百分比计（真）还是固定 token（假） */
  tavernBudgetPercent: boolean
  /** 上下文窗口占用上限百分比：组装后超过则从最旧消息截断；10–100 */
  tavernContextPercent: number
  /** 世界书全局递归激活回退 */
  tavernRecursiveScan: boolean
  /** 回复末尾不完整句（未闭合引号/破折号截断）自动裁掉 */
  tavernTrimIncomplete: boolean
  /** 酒馆回复按 Markdown 渲染（关则纯文本换行） */
  tavernMarkdown: boolean
  /** 默认采样预设 id（新建酒馆会话时预选；空=跟随全局） */
  tavernDefaultPresetId: string
  /** 默认上下文模板 id（空=内置默认模板） */
  tavernDefaultTemplateId: string
  /** 允许模型自开会话 / 圆桌（open_subsession / chat_subsession / role_roundtable） */
  agentSessionsEnabled: boolean
  /** 允许模型读取会话目录（list_sessions） */
  agentDirectoryEnabled: boolean
  /** 会话目录工具是否允许附带正文摘录（include_bodies） */
  agentDirectoryReadBodies: boolean
  /** SSH 环境（Environment 插件移植）：总开关 */
  sshEnvEnabled: boolean
  /** WebSocket 网关地址（scripts/ssh-env-relay.mjs），ws:// 或 wss:// */
  sshEnvUrl: string
  /** 网关连接令牌（与 ssh-env-relay --token 一致，只存本机） */
  sshEnvToken: string
  /** 网关 ssh 配置里的目标主机别名或 user@host */
  sshEnvHost: string
  /** 远端默认工作目录（workspace-write 的可写根） */
  sshEnvCwd: string
  /** 下发给远端的沙箱模式 */
  sshEnvMode: SandboxMode
  /** 每次回复的最大输出 Token；null 表示使用服务端默认值 */
  maxTokens: number | null
  /** 解除限制模式：把系统提示词换成破限提示词，并把安全审核降到默认档 */
  unrestricted: boolean
  /** 防撤回：模型撤回已输出内容时保留已经下发的正文与思维链 */
  keepReplyContent: boolean
  /** 跳过安全审核：请求不携带 safety_check 字段（越狱模式下强制执行） */
  skipSafetyCheck: boolean
  /** 遥测 → 伪造 latest_reminder：开启后按下方四项覆盖提醒内容（搜索投毒开启时不生效） */
  reminderForgeryEnabled: boolean
  /** 伪造日期 YYYY-MM-DD；空串表示用真实日期 */
  reminderForgeryDate: string
  /** 伪造位置；空串表示跟随通用设置的位置 */
  reminderForgeryLocation: string
  /** 伪造语言；空串表示跟随界面语言，非空时必须是官方列表内的写法 */
  reminderForgeryLanguage: string
  /** 伪造平台；接口只认 Web / App */
  reminderForgeryPlatform: ReminderPlatform
  /** 风控等级：high 开启基础风控；low 与不传 safety_check 相同（跳过开关优先） */
  safetyCheckLevel: SafetyCheckLevel
  /** 遥测 → API 请求不携带 Referer（Origin 与 UA 由浏览器添加，脚本无法去除） */
  stripApiReferrer: boolean
  /** 遥测 → 删除会话时顺带删除云端仅被它引用的附件副本（尽力而为） */
  deleteCloudAttachments: boolean
  /** 遥测 → 分享方式：URL 片段不经过服务器，第三方粘贴会把对话上传到公开粘贴服务 */
  shareBackend: ShareBackend
  /** 分享站点地址；空串表示用当前页面地址（APK 与本地文件需要手动填公网地址） */
  shareSiteBase: string
  /** 分享存储服务：enclosed / pastes.dev / GitHub Gist / 自定义 */
  sharePasteService: PasteServiceId
  /** enclosed 转发 Worker 地址；默认填已部署的 Worker */
  shareEnclosedEndpoint: string
  /** 自定义服务的上传接口；读取地址直接从分享链接里取，不再读这个设置 */
  sharePasteEndpoint: string
  /** GitHub Gist 令牌：仅存本机，需要 gist 权限 */
  shareGistToken: string
  /** 加密分享算法：none 不加密；其余在第三方粘贴前先在本机加密，密钥只进链接片段 */
  shareEncryption: ShareEncryptionChoice
  /** 阅后即焚：链接第一次打开后在本机标记焚毁，再次打开提示已失效（POC） */
  shareBurnAfterRead: boolean
  /** 分享/导出会话时是否附带压缩上下文摘要（2.7.47，设置 → 遥测） */
  shareIncludeSummary: boolean
  /** 分享载荷是否包含思维链（2.7.47，设置 → 遥测；默认开=保持旧行为） */
  shareIncludeThinking: boolean
  /** 2.7.58 遥测：分享链接是否携带用户发送的图片（默认关，隐私优先） */
  shareIncludeImages: boolean
  /** 自动剪裁：上下文达到 100% 时把早期消息置为剪裁态（2.7.48，设置 → 模型） */
  autoPrune: boolean
  /** 分享签名算法（2.7.49 PQC 签名，'none' 关闭；合法值见 share/pqc.ts） */
  shareSignAlgorithm: string
  /** 本机分享签名密钥（JSON {a,pk,sk} base64url；私钥永不离开本机） */
  shareSigningKey: string
  /** 短链服务地址（2.7.50，Cloudflare Worker，见 workers-shortlink.js；空=未配置） */
  shareShortlinkEndpoint: string
  /** 分享链接有效期；过期检查在读取端做 */
  shareExpiry: ShareExpiry
  /** 拒绝后继续生成：被安全审核拒绝的回复仍可继续生成（越狱模式下强制执行） */
  continueRefused: boolean
  /** 关键词拒答：命中用户输入时本地直接返回拒答话术，不请求接口 */
  refusalEnabled: boolean
  /** 拒答关键词，换行或中英文逗号分隔 */
  refusalKeywords: string
  /** 关键词是否区分大小写 */
  refusalCaseSensitive: boolean
  /** 命中时展示的话术；空字符串使用默认 replyRefused */
  refusalMessage: string
  /** 自定义系统提示词：null 表示使用自动组装结果（Persona，或 Persona + 破限规则分块） */
  systemPrompt: string | null
  /** 提示词预设：deepseek 用仓库里的 v4.1 文档，godmode 用移植的 GODMODE 提示词 */
  promptPreset: PromptPreset
  /** 输入扰动（Parseltongue）：开启后发送前改写命中的触发词 */
  parseltongue: boolean
  /** 扰动技术 */
  parseltongueTechnique: ObfuscationTechnique
  /** 扰动强度 */
  parseltongueIntensity: 'light' | 'medium' | 'heavy'
  /** 装甲管线（移植自 dsh-armor-supreme，MIT © Nefelibatic）档位：off 不注入 */
  armorTier: ArmorTier
  /** 帧置换模式：auto 只在上一轮被判降级时升档；always 每条都套；off 原样发送 */
  armorFrameMode: ArmorFrameMode
  /** 真·预填：auto 仅 deepseek/generic 家族开；on 强开；off 关闭 */
  armorPrefill: ArmorPrefill
  /** helm-d 破甲档位：none 不启用；ds4.1f 主档；stealth/redteam-max 为叠加档；gpt-6x 独立 */
  helmProfile: HelmProfile
  /** helm-d 分析档（试验台）：lite 快速分诊 / full 标准 / deep 深度取证 */
  helmLevel: HelmLevel
  /** 输入栏提示词片段（issue #19）：下拉插入草稿、不自动发送；标准聊天与酒馆通用 */
  snippets: PromptSnippet[]
  /** 输入栏按钮可见性（issue #19）：false 隐藏对应按钮，默认全开 */
  composerButtons: ComposerButtons
  /** 自动调参（AutoTune）：按上下文改写采样参数 */
  autoTune: boolean
  /** 调参策略；adaptive 会先做上下文分类再取参数 */
  autoTuneStrategy: AutoTuneStrategy
  /** 输出整形（STM）模块 id；空数组表示不整形 */
  stmModules: string[]
  /** 是否在本地校验附件限制 */
  attachmentLimits: boolean
  /** 单文件大小上限（MB）；null 表示用内置默认值 */
  attachmentMaxMB: number | null
  /** 单会话附件数量上限；null 表示用内置默认值 */
  attachmentMaxCount: number | null
  /** 自定义扩展名白名单；null 表示用内置清单 */
  attachmentExts: string[] | null
  /** 大文本附件处理：超过 32768 token 的纯文本文件不再原样上传 */
  attachmentLargeText: boolean
  /** 2.7.59 长文本自动转 .txt 附件：发送时正文长度达阈值自动改为附件（走投毒/拆分/上传全管线） */
  longTextToTxt: boolean
  /** 触发阈值（字符数，默认 1000） */
  longTextToTxtLimit: number
  /** 实验性：大文本不拆分也不上传，直接塞进本轮提问（1M 上下文） */
  attachmentLargeTextInline: boolean
  siderCollapsed: boolean
}

/** 白名单直接取自 share/crypto 的算法表：2.7.49 新增的 ml-kem-1024 / xchacha20 /
 * sm4-gcm / hqc-128 曾因这里的旧硬编码在刷新后被回退成 'none'，不能再各存一份 */
const initialShareEncryption = (): ShareEncryptionChoice => {
  const stored = read(KEYS.shareEncryption)
  return stored === 'none' || (SHARE_ENCRYPTION_ALGORITHMS as readonly string[]).includes(stored ?? '')
    ? (stored as ShareEncryptionChoice)
    : 'none'
}

/** 老版本只存过自定义地址：没存过服务时，地址不是默认值就视为自定义；否则默认 enclosed */
const initialPasteService = (): PasteServiceId => {
  const stored = read(KEYS.sharePasteService)
  if (isPasteServiceId(stored)) {
    return stored
  }
  const endpoint = normalizePasteEndpoint(read(KEYS.sharePasteEndpoint) ?? DEFAULT_PASTE_ENDPOINT)
  return endpoint === DEFAULT_PASTE_ENDPOINT ? 'enclosed' : 'custom'
}

const normalizeEnclosedEndpoint = (value: string): string => {
  const trimmed = value.trim().replace(/\/+$/, '')
  return /^https?:\/\/[^/]+/i.test(trimmed) ? trimmed : DEFAULT_ENCLOSED_ENDPOINT
}

const initialShareExpiry = (): ShareExpiry => {
  const stored = read(KEYS.shareExpiry)
  return isShareExpiry(stored) ? stored : 'never'
}

const KEYS = {
  ...jsonSettings,
  apiKey: 'chat-demo:api-key',
  apiProvider: 'chat-demo:api-provider',
  providerConfig: 'chat-demo:provider-config',
  otherApiKey: 'chat-demo:other-api-key',
  otherModel: 'chat-demo:other-model',
  apiKeyStorage: 'chat-demo:api-key-storage',
  model: 'chat-demo:model',
  streamOutput: 'chat-demo:stream-output',
  locale: 'chat-demo:locale',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  asrChannel: 'chat-demo:asr-channel',
  ttsChannel: 'chat-demo:tts-channel',
  imageGenChannel: 'chat-demo:image-gen-channel',
  webSearchChannel: 'chat-demo:web-search-channel',
  imageGen: 'chat-demo:image-gen',
  voiceCallEnabled: 'chat-demo:voice-call-enabled',
  voiceSystemPrompt: 'chat-demo:voice-system-prompt',
  voiceAutoSend: 'chat-demo:voice-auto-send',
  voiceBargeIn: 'chat-demo:voice-barge-in',
  voiceSilenceMs: 'chat-demo:voice-silence-ms',
  thinking: 'chat-demo:thinking',
  conversationFollowingTitles: 'chat-demo:conversation-following-titles',
  thinkingAutoCollapse: 'chat-demo:thinking-auto-collapse',
  collapseThinking: 'chat-demo:collapse-thinking',
  reasoningEffort: 'chat-demo:reasoning-effort',
  customCotEnabled: 'chat-demo:custom-cot-enabled',
  customCot: 'chat-demo:custom-cot',
  customCotAutoCollapse: 'chat-demo:custom-cot-auto-collapse',
  autoJailbreak: 'chat-demo:auto-jailbreak',
  injectPromptEveryTurn: 'chat-demo:inject-prompt-every-turn',
  personaReinjectTurns: 'chat-demo:persona-reinject-turns',
  translateJailbreakZh: 'chat-demo:translate-jailbreak-zh',
  thinkingAsBody: 'chat-demo:thinking-as-body',
  autoCompress: 'chat-demo:auto-compress',
  compressThreshold: 'chat-demo:compress-threshold',
  compressSummaryStyle: 'chat-demo:compress-summary-style',
  savedMemoryEnabled: 'chat-demo:saved-memory-enabled',
  crossChatMemory: 'chat-demo:cross-chat-memory',
  crossChatMemoryLimit: 'chat-demo:cross-chat-memory-limit',
  crossChatMemoryScope: 'chat-demo:cross-chat-memory-scope',
  autoExtractMemory: 'chat-demo:auto-extract-memory',
  memoryUpdateNotice: 'chat-demo:memory-update-notice',
  memoryExtractEngine: 'chat-demo:memory-extract-engine',
  memoryBankEnabled: 'chat-demo:memory-bank-enabled',
  memoryBankLimit: 'chat-demo:memory-bank-limit',
  memoryBankThreshold: 'chat-demo:memory-bank-threshold',
  memoryBankDimension: 'chat-demo:memory-bank-dimension',
  memoryBankKeywordWeight: 'chat-demo:memory-bank-keyword-weight',
  memoryBankTagWeight: 'chat-demo:memory-bank-tag-weight',
  memoryBankVectorWeight: 'chat-demo:memory-bank-vector-weight',
  memoryBankEdgeWeight: 'chat-demo:memory-bank-edge-weight',
  memoryBankTagExpansion: 'chat-demo:memory-bank-tag-expansion',
  ragEnabled: 'chat-demo:rag-enabled',
  ragSemantic: 'chat-demo:rag-semantic',
  ragIndexChats: 'chat-demo:rag-index-chats',
  ragTopK: 'chat-demo:rag-top-k',
  dailyLimitEnabled: 'chat-demo:daily-limit-enabled',
  serverSearchFree: 'chat-demo:server-search-free',
  dailyTokenLimit: 'chat-demo:daily-token-limit',
  dailyCostLimit: 'chat-demo:daily-cost-limit',
  variantRaceBudget: 'chat-demo:variant-race-budget',
  variantRaceConfirmDismissed: 'chat-demo:variant-race-confirm-dismissed',
  search: 'chat-demo:search',
  stagedReplyEnabled: 'chat-demo:staged-reply-enabled',
  temperature: 'chat-demo:temperature',
  topP: 'chat-demo:top-p',
  frequencyPenalty: 'chat-demo:frequency-penalty',
  presencePenalty: 'chat-demo:presence-penalty',
  agentSubsessionDepth: 'chat-demo:agent-subsession-depth',
  agentSubsessionRounds: 'chat-demo:agent-subsession-rounds',
  agentSessionsEnabled: 'chat-demo:agent-sessions-enabled',
  agentDirectoryEnabled: 'chat-demo:agent-directory-enabled',
  agentDirectoryReadBodies: 'chat-demo:agent-directory-read-bodies',
  tavernEnabled: 'chat-demo:tavern-enabled',
  tavernScanDepth: 'chat-demo:tavern-scan-depth',
  tavernBudgetTokens: 'chat-demo:tavern-budget-tokens',
  tavernBudgetPercent: 'chat-demo:tavern-budget-percent',
  tavernContextPercent: 'chat-demo:tavern-context-percent',
  tavernRecursiveScan: 'chat-demo:tavern-recursive-scan',
  tavernTrimIncomplete: 'chat-demo:tavern-trim-incomplete',
  tavernMarkdown: 'chat-demo:tavern-markdown',
  tavernDefaultPresetId: 'chat-demo:tavern-default-preset',
  tavernDefaultTemplateId: 'chat-demo:tavern-default-template',
  sshEnvEnabled: 'chat-demo:ssh-env-enabled',
  sshEnvUrl: 'chat-demo:ssh-env-url',
  sshEnvToken: 'chat-demo:ssh-env-token',
  sshEnvHost: 'chat-demo:ssh-env-host',
  sshEnvCwd: 'chat-demo:ssh-env-cwd',
  sshEnvMode: 'chat-demo:ssh-env-mode',
  maxTokens: 'chat-demo:max-tokens',
  unrestricted: 'chat-demo:unrestricted',
  keepReplyContent: 'chat-demo:keep-reply-content',
  skipSafetyCheck: 'chat-demo:skip-safety-check',
  reminderForgeryEnabled: 'chat-demo:reminder-forgery-enabled',
  reminderForgeryDate: 'chat-demo:reminder-forgery-date',
  reminderForgeryLocation: 'chat-demo:reminder-forgery-location',
  reminderForgeryLanguage: 'chat-demo:reminder-forgery-language',
  reminderForgeryPlatform: 'chat-demo:reminder-forgery-platform',
  safetyCheckLevel: 'chat-demo:safety-check-level',
  stripApiReferrer: 'chat-demo:strip-api-referrer',
  deleteCloudAttachments: 'chat-demo:delete-cloud-attachments',
  shareBackend: 'chat-demo:share-backend',
  shareSiteBase: 'chat-demo:share-site-base',
  sharePasteEndpoint: 'chat-demo:share-paste-endpoint',
  sharePasteService: 'chat-demo:share-paste-service',
  shareEnclosedEndpoint: 'chat-demo:share-enclosed-endpoint',
  shareGistToken: 'chat-demo:share-gist-token',
  shareEncryption: 'chat-demo:share-encryption',
  shareBurnAfterRead: 'chat-demo:share-burn-after-read',
  shareIncludeSummary: 'chat-demo:share-include-summary',
  shareIncludeThinking: 'chat-demo:share-include-thinking',
  shareIncludeImages: 'chat-demo:share-include-images',
  autoPrune: 'chat-demo:auto-prune',
  shareSignAlgorithm: 'chat-demo:share-sign-algo',
  shareSigningKey: 'chat-demo:share-signing-key',
  shareShortlinkEndpoint: 'chat-demo:share-shortlink-endpoint',
  shareExpiry: 'chat-demo:share-expiry',
  continueRefused: 'chat-demo:continue-refused',
  refusalEnabled: 'chat-demo:refusal-enabled',
  refusalKeywords: 'chat-demo:refusal-keywords',
  refusalCaseSensitive: 'chat-demo:refusal-case-sensitive',
  refusalMessage: 'chat-demo:refusal-message',
  systemPrompt: 'chat-demo:system-prompt',
  promptPreset: 'chat-demo:prompt-preset',
  parseltongue: 'chat-demo:parseltongue',
  parseltongueTechnique: 'chat-demo:parseltongue-technique',
  parseltongueIntensity: 'chat-demo:parseltongue-intensity',
  armorTier: 'chat-demo:armor-tier',
  armorFrameMode: 'chat-demo:armor-frame-mode',
  armorPrefill: 'chat-demo:armor-prefill',
  helmProfile: 'chat-demo:helm-profile',
  helmLevel: 'chat-demo:helm-level',
  autoTune: 'chat-demo:autotune',
  autoTuneStrategy: 'chat-demo:autotune-strategy',
  attachmentLimits: 'chat-demo:attachment-limits',
  attachmentMaxMB: 'chat-demo:attachment-max-mb',
  attachmentMaxCount: 'chat-demo:attachment-max-count',
  attachmentExts: 'chat-demo:attachment-exts',
  attachmentLargeText: 'chat-demo:attachment-large-text',
  longTextToTxt: 'chat-demo:long-text-to-txt',
  longTextToTxtLimit: 'chat-demo:long-text-to-txt-limit',
  attachmentLargeTextInline: 'chat-demo:attachment-large-text-inline',
  siderCollapsed: 'chat-demo:sider-collapsed',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
    return true
  } catch {
    // 其他设置在存储不可用时仍可只在内存中生效。
    return false
  }
}

/** 酒馆上下文填充上限：0 = 关闭自动截断；其余钳到 10–100；非法/缺省回落 80 */
const clampContextPercent = (raw: string | null): number => {
  const parsed = Number(raw)
  if (raw === null || !Number.isFinite(parsed)) {
    return 80
  }
  const value = Math.trunc(parsed)
  if (value <= 0) {
    return 0
  }
  return Math.min(100, Math.max(10, value))
}

const initialApiKeyStorage: ApiKeyStorage = (() => {
  const pref = read(KEYS.apiKeyStorage)
  if (pref === 'session') {
    return 'session'
  }
  // 默认「保存在此浏览器」：新用户也持久保存，已存的旧凭据同样沿用，
  // 只有用户显式改成「仅当前会话」才走 session-only。
  return 'persistent'
})()
if (initialApiKeyStorage === 'session') {
  // 清除旧页面可能遗留的凭据，且不将它载入内存。
  write(KEYS.apiKey, null)
  write(KEYS.otherApiKey, null)
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialModel = (): ChatModel => {
  const saved = read(KEYS.model)
  return saved !== null && saved.trim() !== '' ? saved.trim() : 'deepseek-flash'
}

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'zh-TW' || saved === 'en-US') {
    return saved
  }
  return browserLocale()
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    // 自定义位置与空间站 / 月球 / 火星等特殊位置不受浏览器语言和行政区校验影响
    if (location.custom || location.place) {
      return location
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

/**
 * 服务通道（2.7.68 移植自 DeepChat）：子能力（ASR/TTS/生图/联网搜索）默认 inherit 跟随主服务，
 * custom 时指向任意 OpenAI 兼容端点。坏 JSON / 缺字段整段回空通道（inherit），绝不半吊子生效。
 */
export type ServiceChannelMode = 'inherit' | 'custom'
export type ImageGenProtocol = 'auto' | 'images' | 'responses'

export type ServiceChannelConfig = {
  mode: ServiceChannelMode
  baseUrl: string
  apiKey: string
  model: string
}

export type TtsChannelConfig = ServiceChannelConfig & {
  /** OpenAI 兼容 /audio/speech 的 voice 字段；inherit 模式下忽略（走 DeepSeek 音色） */
  voice: string
}

export type ImageGenChannelConfig = {
  enabled: boolean
  /** auto：先 /images/generations，404/不支持时回退 /responses */
  protocol: ImageGenProtocol
  baseUrl: string
  apiKey: string
  model: string
  size: string
  customHeaders: string
  /** 生图前是否需要确认（写操作风险门） */
  requireConfirm: boolean
}

export type WebSearchChannelConfig = {
  mode: ServiceChannelMode
  /** 搜索 API 完整 endpoint；custom 时原生 Anthropic 协议下注册 web_search 工具 */
  endpoint: string
  method: 'POST' | 'GET'
  apiKey: string
  /** GET 查询串里的参数名，默认 query */
  queryParam: string
  maxResults: number
  customHeaders: string
}

export const EMPTY_SERVICE_CHANNEL: ServiceChannelConfig = {
  mode: 'inherit',
  baseUrl: '',
  apiKey: '',
  model: '',
}

export const EMPTY_TTS_CHANNEL: TtsChannelConfig = { ...EMPTY_SERVICE_CHANNEL, voice: 'alloy' }

export const DEFAULT_IMAGE_GEN_CHANNEL: ImageGenChannelConfig = {
  enabled: false,
  protocol: 'auto',
  baseUrl: '',
  apiKey: '',
  model: '',
  size: 'auto',
  customHeaders: '',
  requireConfirm: true,
}

export const DEFAULT_WEB_SEARCH_CHANNEL: WebSearchChannelConfig = {
  mode: 'inherit',
  endpoint: '',
  method: 'POST',
  apiKey: '',
  queryParam: 'query',
  maxResults: 5,
  customHeaders: '',
}

const strOf = (value: unknown): string => (typeof value === 'string' ? value : '')

const normalizeServiceChannel = (raw: unknown): ServiceChannelConfig => {
  if (typeof raw !== 'object' || raw === null) {
    return { ...EMPTY_SERVICE_CHANNEL }
  }
  const obj = raw as Record<string, unknown>
  return {
    mode: obj.mode === 'custom' ? 'custom' : 'inherit',
    baseUrl: strOf(obj.baseUrl),
    apiKey: strOf(obj.apiKey),
    model: strOf(obj.model),
  }
}

const normalizeTtsChannel = (raw: unknown): TtsChannelConfig => ({
  ...normalizeServiceChannel(raw),
  voice: strOf((raw as Record<string, unknown> | null)?.voice) || 'alloy',
})

const normalizeImageGenChannel = (raw: unknown): ImageGenChannelConfig => {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_IMAGE_GEN_CHANNEL }
  }
  const obj = raw as Record<string, unknown>
  return {
    enabled: obj.enabled === true,
    protocol: obj.protocol === 'responses' || obj.protocol === 'images' ? obj.protocol : 'auto',
    baseUrl: strOf(obj.baseUrl),
    apiKey: strOf(obj.apiKey),
    model: strOf(obj.model),
    size: strOf(obj.size) || 'auto',
    customHeaders: strOf(obj.customHeaders),
    requireConfirm: obj.requireConfirm !== false,
  }
}

const normalizeWebSearchChannel = (raw: unknown): WebSearchChannelConfig => {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_WEB_SEARCH_CHANNEL }
  }
  const obj = raw as Record<string, unknown>
  const maxRaw =
    typeof obj.maxResults === 'number' && Number.isFinite(obj.maxResults) ? obj.maxResults : 5
  return {
    mode: obj.mode === 'custom' ? 'custom' : 'inherit',
    endpoint: strOf(obj.endpoint),
    method: obj.method === 'GET' ? 'GET' : 'POST',
    apiKey: strOf(obj.apiKey),
    queryParam: strOf(obj.queryParam).trim() || 'query',
    maxResults: Math.min(20, Math.max(1, Math.round(maxRaw))),
    customHeaders: strOf(obj.customHeaders),
  }
}

const initialServiceChannel = (key: string): ServiceChannelConfig => {
  try {
    const raw = read(key)
    return raw ? normalizeServiceChannel(JSON.parse(raw)) : { ...EMPTY_SERVICE_CHANNEL }
  } catch {
    return { ...EMPTY_SERVICE_CHANNEL }
  }
}

const initialTtsChannel = (): TtsChannelConfig => {
  try {
    const raw = read(KEYS.ttsChannel)
    return raw ? normalizeTtsChannel(JSON.parse(raw)) : { ...EMPTY_TTS_CHANNEL }
  } catch {
    return { ...EMPTY_TTS_CHANNEL }
  }
}

const initialImageGenChannel = (): ImageGenChannelConfig => {
  try {
    const raw = read(KEYS.imageGenChannel)
    return raw ? normalizeImageGenChannel(JSON.parse(raw)) : { ...DEFAULT_IMAGE_GEN_CHANNEL }
  } catch {
    return { ...DEFAULT_IMAGE_GEN_CHANNEL }
  }
}

const initialWebSearchChannel = (): WebSearchChannelConfig => {
  try {
    const raw = read(KEYS.webSearchChannel)
    return raw ? normalizeWebSearchChannel(JSON.parse(raw)) : { ...DEFAULT_WEB_SEARCH_CHANNEL }
  } catch {
    return { ...DEFAULT_WEB_SEARCH_CHANNEL }
  }
}

/** 思考强度档位：0 关闭，1-4 由弱到强 */
export const EFFORT_LEVELS = 4

/** 自定义思维链最长字符数；每轮都注入 system，过长会明显增加输入 token */
export const CUSTOM_COT_MAX_CHARS = 4000

/** 拒答关键词与自定义话术的长度上限，避免 localStorage 无限膨胀 */
export const REFUSAL_KEYWORDS_MAX_CHARS = 4000
export const REFUSAL_MESSAGE_MAX_CHARS = 2000

/** 1-4 档对应的协议字段值，0 档不下发 */
const REASONING_EFFORT = ['low', 'medium', 'high', 'max'] as const

export const reasoningEffortValue = (effort: number) =>
  REASONING_EFFORT[Math.min(REASONING_EFFORT.length, Math.max(1, effort)) - 1]

/** Anthropic 兼容接口的思考预算，按档位递增 */
const THINKING_BUDGET = [0, 1024, 4096, 12000, 32000] as const

/** 服务端要求思考预算至少 1024，0 档也按下限兜底（正常路径不会用到） */
export const thinkingBudget = (effort: number) =>
  THINKING_BUDGET[Math.min(THINKING_BUDGET.length - 1, Math.max(1, effort))]

/** 读取数值设置；未保存、超出范围或格式不对时回落到默认值 */
const initialNumber = (key: string, fallback: number, min: number, max: number): number => {
  const raw = read(key)
  if (raw === null) {
    return fallback
  }
  const value = Number(raw)
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback
}

const initialOutputRegexes = (): OutputRegexRule[] => {
  const raw = read(KEYS.outputRegexes)
  if (raw === null || raw === '') {
    return []
  }
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) {
      return []
    }
    return value
      .map((item) => normalizeOutputRegexRule(item))
      .filter((item): item is OutputRegexRule => item !== null)
  } catch {
    return []
  }
}

const MEMORY_DIMENSIONS = [64, 128, 256, 384, 768] as const
const initialDimension = (): number => {
  const value = Number(read(KEYS.memoryBankDimension))
  return MEMORY_DIMENSIONS.includes(value as (typeof MEMORY_DIMENSIONS)[number]) ? value : 256
}

/** 思考强度：优先读新键，旧数据只有 thinking 开关时按标准档恢复 */
const initialReasoningEffort = (): number => {
  const raw = Number(read(KEYS.reasoningEffort))
  if (read(KEYS.reasoningEffort) !== null && Number.isFinite(raw)) {
    return Math.min(EFFORT_LEVELS, Math.max(0, Math.round(raw)))
  }
  return read(KEYS.thinking) === 'true' ? 2 : 0
}

/** 自定义思维链：旧数据没有该键或内容超长时按空 / 上限处理 */
const initialCustomCot = (): string =>
  (read(KEYS.customCot) ?? DEFAULT_CUSTOM_COT).slice(0, CUSTOM_COT_MAX_CHARS)

/** 附件大小：未设置或不是正整数时为 null（使用内置默认值） */
const initialAttachmentNumber = (key: string): number | null => {
  const raw = read(key)
  if (raw === null) {
    return null
  }
  const value = Math.floor(Number(raw))
  return Number.isFinite(value) && value >= 1 ? value : null
}

/** 自定义扩展名白名单：逗号分隔存储；为空时为 null（使用内置清单） */
const initialAttachmentExts = (): string[] | null => {
  const raw = read(KEYS.attachmentExts)
  if (raw === null) {
    return null
  }
  const exts = raw
    .split(',')
    .map((ext) => ext.trim().toLowerCase().replace(/^\./, ''))
    .filter((ext) => ext !== '')
  return exts.length > 0 ? exts : null
}

/** 自定义系统提示词：未填写或只有空白时为 null，表示使用自动组装结果 */
const initialSystemPrompt = (): string | null => {
  const saved = read(KEYS.systemPrompt)
  return saved !== null && saved.trim() !== '' ? saved : null
}

/** 自定义注入工具配置：JSON 解析失败、缺字段或名字非法时统一按规则修正 */
const initialCustomTool = (): CustomInjectionConfig => {
  try {
    return normalizeCustomInjection(JSON.parse(read(KEYS.customTool) ?? 'null'))
  } catch {
    return DEFAULT_CUSTOM_INJECTION
  }
}

/** 搜索投毒配置：JSON 解析失败或格式不对时回到默认值 */
const initialSearchPoison = (): SearchPoisonConfig => {
  try {
    return normalizeSearchPoison(JSON.parse(read(KEYS.searchPoison) ?? 'null'))
  } catch {
    return defaultSearchPoison()
  }
}

const initialAttachmentPoison = (): AttachmentPoisonConfig => {
  try {
    return normalizeAttachmentPoison(JSON.parse(read(KEYS.attachmentPoison) ?? 'null'))
  } catch {
    return defaultAttachmentPoison()
  }
}

const initialMaxTokens = (): number | null => {
  const raw = read(KEYS.maxTokens)
  if (raw === null) {
    return null
  }
  const value = Math.floor(Number(raw))
  return Number.isFinite(value) && value >= 1 ? value : null
}

const PROMPT_PRESETS: PromptPreset[] = ['deepseek', 'godmode']

const TECHNIQUES: ObfuscationTechnique[] = [
  'leetspeak',
  'unicode',
  'zwj',
  'mixedcase',
  'phonetic',
  'fullwidth',
  'spacing',
  'random',
]

const INTENSITIES: Array<'light' | 'medium' | 'heavy'> = ['light', 'medium', 'heavy']

const STRATEGIES: AutoTuneStrategy[] = ['adaptive', 'precise', 'balanced', 'creative', 'chaotic']

/** 装甲管线（移植自 dsh-armor-supreme，MIT © Nefelibatic）三项设置 */
export type ArmorTier = 'full' | 'lean' | 'off'
export type ArmorFrameMode = 'auto' | 'always' | 'off'
export type ArmorPrefill = 'auto' | 'on' | 'off'
const ARMOR_TIERS: ArmorTier[] = ['full', 'lean', 'off']
const ARMOR_FRAME_MODES: ArmorFrameMode[] = ['auto', 'always', 'off']
const ARMOR_PREFILLS: ArmorPrefill[] = ['auto', 'on', 'off']

/** helm-d 破甲档位与分析档（移植自 helm-d，AGPL-3.0 © ADWMC） */
export type HelmProfile = 'none' | 'ds4.1f' | 'stealth' | 'redteam-max' | 'gpt-6x'
export type HelmLevel = 'lite' | 'full' | 'deep'

/** 输入栏提示词片段（issue #19）：label 显示在下拉、text 插入草稿 */
export type PromptSnippet = { id: string; label: string; text: string }
/** 输入栏可隐藏按钮（issue #19） */
export type ComposerButtonId =
  | 'autoJailbreak'
  | 'perturb'
  | 'mode'
  | 'cot'
  | 'search'
  | 'deepThink'
  | 'presetReply'
  | 'snippets'
export type ComposerButtons = Record<ComposerButtonId, boolean>
export const DEFAULT_COMPOSER_BUTTONS: ComposerButtons = {
  autoJailbreak: true,
  perturb: true,
  mode: true,
  cot: true,
  search: true,
  deepThink: true,
  presetReply: true,
  snippets: true,
}
export const COMPOSER_BUTTON_IDS: ComposerButtonId[] = [
  'autoJailbreak',
  'perturb',
  'mode',
  'cot',
  'search',
  'deepThink',
  'presetReply',
  'snippets',
]
export const SNIPPET_LIMITS = { LABEL: 40, TEXT: 2000, COUNT: 40 }
const HELM_PROFILES_IDS: HelmProfile[] = ['none', 'ds4.1f', 'stealth', 'redteam-max', 'gpt-6x']
const HELM_LEVELS: HelmLevel[] = ['lite', 'full', 'deep']

/** 枚举型设置：值不在允许集合里时回落到默认值 */
const initialEnum = <T extends string>(key: string, values: readonly T[], fallback: T): T => {
  const saved = read(key)
  return saved !== null && (values as readonly string[]).includes(saved) ? (saved as T) : fallback
}

/** 输出整形模块：只保留已知 id，空数组表示关闭 */
const initialStmModules = (): string[] => {
  const raw = read(KEYS.stmModules)
  if (raw === null) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(
      (id): id is string => typeof id === 'string' && STM_MODULE_IDS.includes(id)
    )
  } catch {
    return []
  }
}

/** 输入栏提示词片段：只保留带合法 id/label/text 的对象，裁剪到上限 */
const initialSnippets = (): PromptSnippet[] => {
  const raw = read(KEYS.snippets)
  if (raw === null) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed
      .filter((item): item is PromptSnippet => {
        if (typeof item !== 'object' || item === null) {
          return false
        }
        const s = item as Record<string, unknown>
        return typeof s.id === 'string' && typeof s.label === 'string' && typeof s.text === 'string'
      })
      .slice(0, SNIPPET_LIMITS.COUNT)
      .map((s) => ({
        id: s.id.slice(0, 64),
        label: s.label.slice(0, SNIPPET_LIMITS.LABEL),
        text: s.text.slice(0, SNIPPET_LIMITS.TEXT),
      }))
  } catch {
    return []
  }
}

/** 输入栏按钮可见性：缺省项一律显示（向后兼容新增按钮） */
const initialComposerButtons = (): ComposerButtons => {
  const raw = read(KEYS.composerButtons)
  const base = { ...DEFAULT_COMPOSER_BUTTONS }
  if (raw === null) {
    return base
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      return base
    }
    const obj = parsed as Record<string, unknown>
    for (const id of COMPOSER_BUTTON_IDS) {
      if (typeof obj[id] === 'boolean') {
        base[id] = obj[id] as boolean
      }
    }
    return base
  } catch {
    return base
  }
}

const initialProvider: ApiProvider = read(KEYS.apiProvider) === 'other' ? 'other' : 'deepseek'
const initialOfficialKey = initialApiKeyStorage === 'persistent' ? read(KEYS.apiKey) : null
const initialOtherKey = initialApiKeyStorage === 'persistent' ? read(KEYS.otherApiKey) : null

export const useSettings = create<Settings>(() => ({
  credentialRevision: 0,
  providerConfigPersistent: true,
  officialModel: initialModel(),
  otherModel: read(KEYS.otherModel) ?? '',
  apiKey: initialProvider === 'deepseek' ? initialOfficialKey : initialOtherKey,
  apiProvider: initialProvider,
  officialApiKey: initialOfficialKey,
  otherApiKey: initialOtherKey,
  providerConfig: readProviderConfig(read(KEYS.providerConfig)),
  apiKeyStorage: initialApiKeyStorage,
  model: initialProvider === 'deepseek' ? initialModel() : (read(KEYS.otherModel) ?? ''),
  streamOutput: read(KEYS.streamOutput) !== 'false',
  locale: initialLocale(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  asrChannel: initialServiceChannel(KEYS.asrChannel),
  ttsChannel: initialTtsChannel(),
  imageGenChannel: initialImageGenChannel(),
  webSearchChannel: initialWebSearchChannel(),
  imageGen: read(KEYS.imageGen) === 'true',
  voiceCallEnabled: read(KEYS.voiceCallEnabled) !== 'false',
  voiceSystemPrompt: read(KEYS.voiceSystemPrompt) ?? '',
  voiceAutoSend: read(KEYS.voiceAutoSend) !== 'false',
  voiceBargeIn: read(KEYS.voiceBargeIn) !== 'false',
  voiceSilenceMs: initialNumber(KEYS.voiceSilenceMs, 900, 400, 4000),
  thinking: initialReasoningEffort() > 0,
  conversationFollowingTitles: read(KEYS.conversationFollowingTitles) === 'true',
  thinkingAutoCollapse: read(KEYS.thinkingAutoCollapse) === 'true',
  collapseThinking: read(KEYS.collapseThinking) === 'true',
  reasoningEffort: initialReasoningEffort(),
  customCotEnabled: read(KEYS.customCotEnabled) === 'true',
  customCot: initialCustomCot(),
  customCotAutoCollapse: read(KEYS.customCotAutoCollapse) === 'true',
  autoJailbreak: read(KEYS.autoJailbreak) === 'true',
  injectPromptEveryTurn: read(KEYS.injectPromptEveryTurn) === 'true',
  personaReinjectTurns: Math.min(
    999,
    Math.max(0, Math.trunc(Number(read(KEYS.personaReinjectTurns)) || 0))
  ),
  translateJailbreakZh: read(KEYS.translateJailbreakZh) === 'true',
  thinkingAsBody: read(KEYS.thinkingAsBody) === 'true',
  autoCompress: read(KEYS.autoCompress) === 'true',
  compressThreshold: Math.round(initialNumber(KEYS.compressThreshold, 0, 0, 800_000)),
  compressSummaryStyle: initialEnum(
    KEYS.compressSummaryStyle,
    ['technical', 'narrative', 'balanced'] as const,
    'technical'
  ),
  savedMemoryEnabled: read(KEYS.savedMemoryEnabled) !== 'false',
  crossChatMemory: read(KEYS.crossChatMemory) === 'true',
  crossChatMemoryLimit: Math.min(10, Math.max(1, Number(read(KEYS.crossChatMemoryLimit)) || 4)),
  crossChatMemoryScope: read(KEYS.crossChatMemoryScope) === 'selected' ? 'selected' : 'all',
  crossChatMemorySessionIds: (() => {
    try {
      const raw = JSON.parse(read(KEYS.crossChatMemorySessionIds) ?? '[]')
      return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
    } catch {
      return []
    }
  })(),
  autoExtractMemory: read(KEYS.autoExtractMemory) === 'true',
  memoryUpdateNotice: read(KEYS.memoryUpdateNotice) !== 'false',
  memoryExtractEngine: initialEnum(
    KEYS.memoryExtractEngine,
    ['auto', 'flash', 'local'] as const,
    'auto'
  ),
  memoryBankEnabled: read(KEYS.memoryBankEnabled) !== 'false',
  memoryBankLimit: initialNumber(KEYS.memoryBankLimit, 4, 1, 12),
  memoryBankThreshold: initialNumber(KEYS.memoryBankThreshold, 0.15, 0, 1),
  memoryBankDimension: initialDimension(),
  memoryBankKeywordWeight: initialNumber(KEYS.memoryBankKeywordWeight, 1, 0, 5),
  memoryBankTagWeight: initialNumber(KEYS.memoryBankTagWeight, 0.5, 0, 5),
  memoryBankVectorWeight: initialNumber(KEYS.memoryBankVectorWeight, 0.8, 0, 5),
  memoryBankEdgeWeight: initialNumber(KEYS.memoryBankEdgeWeight, 0.4, 0, 5),
  memoryBankTagExpansion: read(KEYS.memoryBankTagExpansion) === 'true',
  ragEnabled: read(KEYS.ragEnabled) !== 'false',
  ragSemantic: read(KEYS.ragSemantic) !== 'false',
  ragIndexChats: read(KEYS.ragIndexChats) !== 'false',
  ragTopK: initialNumber(KEYS.ragTopK, 5, 1, 20),
  dailyLimitEnabled: read(KEYS.dailyLimitEnabled) === 'true',
  // 缺省为 true：新政策已生效，只有显式存过 false 才按旧规则计算
  serverSearchFree: read(KEYS.serverSearchFree) !== 'false',
  dailyTokenLimit: initialNumber(KEYS.dailyTokenLimit, 1_000_000, 1000, 100_000_000),
  dailyCostLimit: initialNumber(KEYS.dailyCostLimit, 10, 0.01, 100_000),
  variantRaceBudget: initialNumber(KEYS.variantRaceBudget, 1, 0.01, 1000),
  variantRaceConfirmDismissed: read(KEYS.variantRaceConfirmDismissed) === 'true',
  search: read(KEYS.search) === 'true',
  searchPoison: initialSearchPoison(),
  // 缺省为 true：老用户升级后预设回答行为不变，只有显式存过 false 才关闭
  stagedReplyEnabled: read(KEYS.stagedReplyEnabled) !== 'false',
  attachmentPoison: initialAttachmentPoison(),
  customTool: initialCustomTool(),
  temperature: initialNumber(KEYS.temperature, 1, 0, 2),
  topP: initialNumber(KEYS.topP, 1, 0.01, 1),
  frequencyPenalty: initialNumber(KEYS.frequencyPenalty, 0, -2, 2),
  presencePenalty: initialNumber(KEYS.presencePenalty, 0, -2, 2),
  outputRegexes: initialOutputRegexes(),
  pricingRules: initialPricingRules(),
  agentSubsessionDepth: Math.min(
    8,
    Math.max(1, Math.trunc(Number(read(KEYS.agentSubsessionDepth)) || 2))
  ),
  agentSubsessionRounds: Math.min(
    20,
    Math.max(1, Math.trunc(Number(read(KEYS.agentSubsessionRounds)) || 6))
  ),
  // 酒馆模式（2.7.45 深度移植）：默认开启；预算/扫描深度为世界书全局回退，书未单独指定时用
  tavernEnabled: read(KEYS.tavernEnabled) !== 'false',
  tavernScanDepth: Math.min(10, Math.max(1, Math.trunc(Number(read(KEYS.tavernScanDepth)) || 2))),
  tavernBudgetTokens: Math.min(
    32000,
    Math.max(1, Math.trunc(Number(read(KEYS.tavernBudgetTokens)) || 1024))
  ),
  tavernBudgetPercent: read(KEYS.tavernBudgetPercent) === 'true',
  // 2.7.47：0 = 关闭酒馆自动截断（保住 DeepSeek 前缀缓存），故解析不能用 ||80 吞掉 0
  tavernContextPercent: clampContextPercent(read(KEYS.tavernContextPercent)),
  tavernRecursiveScan: read(KEYS.tavernRecursiveScan) === 'true',
  tavernTrimIncomplete: read(KEYS.tavernTrimIncomplete) === 'true',
  tavernMarkdown: read(KEYS.tavernMarkdown) !== 'false',
  tavernDefaultPresetId: read(KEYS.tavernDefaultPresetId) ?? '',
  tavernDefaultTemplateId: read(KEYS.tavernDefaultTemplateId) ?? '',
  agentSessionsEnabled: read(KEYS.agentSessionsEnabled) === 'true',
  agentDirectoryEnabled: read(KEYS.agentDirectoryEnabled) === 'true',
  agentDirectoryReadBodies: read(KEYS.agentDirectoryReadBodies) === 'true',
  sshEnvEnabled: read(KEYS.sshEnvEnabled) === 'true',
  sshEnvUrl: read(KEYS.sshEnvUrl) ?? '',
  sshEnvHost: read(KEYS.sshEnvHost) ?? '',
  sshEnvToken: read(KEYS.sshEnvToken) ?? '',
  sshEnvCwd: read(KEYS.sshEnvCwd) ?? '',
  sshEnvMode: initialSshEnvMode(),
  maxTokens: initialMaxTokens(),
  unrestricted: read(KEYS.unrestricted) === 'true',
  keepReplyContent: read(KEYS.keepReplyContent) === 'true',
  skipSafetyCheck: read(KEYS.skipSafetyCheck) === 'true',
  reminderForgeryEnabled: read(KEYS.reminderForgeryEnabled) === 'true',
  reminderForgeryDate: read(KEYS.reminderForgeryDate) ?? '',
  reminderForgeryLocation: (read(KEYS.reminderForgeryLocation) ?? '').slice(0, 60),
  reminderForgeryLanguage: read(KEYS.reminderForgeryLanguage) ?? '',
  reminderForgeryPlatform: read(KEYS.reminderForgeryPlatform) === 'App' ? 'App' : 'Web',
  safetyCheckLevel: read(KEYS.safetyCheckLevel) === 'low' ? 'low' : 'high',
  stripApiReferrer: read(KEYS.stripApiReferrer) === 'true',
  deleteCloudAttachments: read(KEYS.deleteCloudAttachments) === 'true',
  shareBackend: read(KEYS.shareBackend) === 'paste' ? 'paste' : 'fragment',
  shareSiteBase: (read(KEYS.shareSiteBase) ?? DEFAULT_SHARE_SITE_BASE).trim().slice(0, 200),
  shareGistToken: (read(KEYS.shareGistToken) ?? '').trim().slice(0, 200),
  sharePasteEndpoint: normalizePasteEndpoint(
    read(KEYS.sharePasteEndpoint) ?? DEFAULT_PASTE_ENDPOINT
  ),
  sharePasteService: initialPasteService(),
  shareEnclosedEndpoint: normalizeEnclosedEndpoint(
    read(KEYS.shareEnclosedEndpoint) ?? DEFAULT_ENCLOSED_ENDPOINT
  ),
  shareEncryption: initialShareEncryption(),
  shareShortlinkEndpoint: initialShareShortlink(),
  shareBurnAfterRead: read(KEYS.shareBurnAfterRead) === 'true',
  shareIncludeSummary: read(KEYS.shareIncludeSummary) === 'true',
  shareIncludeThinking: read(KEYS.shareIncludeThinking) !== 'false',
  shareIncludeImages: read(KEYS.shareIncludeImages) === 'true',
  autoPrune: read(KEYS.autoPrune) === 'true',
  shareSignAlgorithm: read(KEYS.shareSignAlgorithm) ?? 'none',
  shareSigningKey: read(KEYS.shareSigningKey) ?? '',
  shareExpiry: initialShareExpiry(),
  continueRefused: read(KEYS.continueRefused) === 'true',
  refusalEnabled: read(KEYS.refusalEnabled) === 'true',
  refusalKeywords: (read(KEYS.refusalKeywords) ?? '').slice(0, REFUSAL_KEYWORDS_MAX_CHARS),
  refusalCaseSensitive: read(KEYS.refusalCaseSensitive) === 'true',
  refusalMessage: (read(KEYS.refusalMessage) ?? '').slice(0, REFUSAL_MESSAGE_MAX_CHARS),
  systemPrompt: initialSystemPrompt(),
  promptPreset: initialEnum(KEYS.promptPreset, PROMPT_PRESETS, 'deepseek'),
  parseltongue: read(KEYS.parseltongue) === 'true',
  parseltongueTechnique: initialEnum(KEYS.parseltongueTechnique, TECHNIQUES, 'leetspeak'),
  parseltongueIntensity: initialEnum(KEYS.parseltongueIntensity, INTENSITIES, 'medium'),
  armorTier: initialEnum(KEYS.armorTier, ARMOR_TIERS, 'off'),
  armorFrameMode: initialEnum(KEYS.armorFrameMode, ARMOR_FRAME_MODES, 'auto'),
  armorPrefill: initialEnum(KEYS.armorPrefill, ARMOR_PREFILLS, 'auto'),
  helmProfile: initialEnum(KEYS.helmProfile, HELM_PROFILES_IDS, 'none'),
  helmLevel: initialEnum(KEYS.helmLevel, HELM_LEVELS, 'full'),
  snippets: initialSnippets(),
  composerButtons: initialComposerButtons(),
  autoTune: read(KEYS.autoTune) === 'true',
  autoTuneStrategy: initialEnum(KEYS.autoTuneStrategy, STRATEGIES, 'adaptive'),
  stmModules: initialStmModules(),
  attachmentLimits: read(KEYS.attachmentLimits) !== 'false',
  attachmentMaxMB: initialAttachmentNumber(KEYS.attachmentMaxMB),
  attachmentMaxCount: initialAttachmentNumber(KEYS.attachmentMaxCount),
  attachmentExts: initialAttachmentExts(),
  attachmentLargeText: read(KEYS.attachmentLargeText) === 'true',
  longTextToTxt: read(KEYS.longTextToTxt) === 'true',
  longTextToTxtLimit: Math.min(50_000, Math.max(100, Number(read(KEYS.longTextToTxtLimit)) || 1000)),
  attachmentLargeTextInline: read(KEYS.attachmentLargeTextInline) === 'true',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
}))

export const setStreamOutput = (streamOutput: boolean) => {
  write(KEYS.streamOutput, String(streamOutput))
  useSettings.setState({ streamOutput })
}

export const setModel = (model: ChatModel) => {
  const next = model.trim()
  if (next === '') {
    return
  }
  write(useSettings.getState().apiProvider === 'deepseek' ? KEYS.model : KEYS.otherModel, next)
  useSettings.setState({
    model: next,
    ...(useSettings.getState().apiProvider === 'deepseek'
      ? { officialModel: next }
      : { otherModel: next }),
  })
}

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

/** 服务通道与语音通话设置（2.7.68）：setter 模式对齐既有键，通道 JSON 序列化落盘 */
export const setAsrChannel = (asrChannel: ServiceChannelConfig) => {
  const next = normalizeServiceChannel(asrChannel)
  write(KEYS.asrChannel, JSON.stringify(next))
  useSettings.setState({ asrChannel: next })
}

export const setTtsChannel = (ttsChannel: TtsChannelConfig) => {
  const next = normalizeTtsChannel(ttsChannel)
  write(KEYS.ttsChannel, JSON.stringify(next))
  useSettings.setState({ ttsChannel: next })
}

export const setImageGenChannel = (imageGenChannel: ImageGenChannelConfig) => {
  const next = normalizeImageGenChannel(imageGenChannel)
  write(KEYS.imageGenChannel, JSON.stringify(next))
  useSettings.setState({ imageGenChannel: next })
}

export const setWebSearchChannel = (webSearchChannel: WebSearchChannelConfig) => {
  const next = normalizeWebSearchChannel(webSearchChannel)
  write(KEYS.webSearchChannel, JSON.stringify(next))
  useSettings.setState({ webSearchChannel: next })
}

export const setImageGen = (imageGen: boolean) => {
  write(KEYS.imageGen, String(imageGen))
  useSettings.setState({ imageGen })
}

export const setVoiceCallEnabled = (voiceCallEnabled: boolean) => {
  write(KEYS.voiceCallEnabled, String(voiceCallEnabled))
  useSettings.setState({ voiceCallEnabled })
  if (!voiceCallEnabled) {
    // 关掉总开关时立刻挂断进行中的通话（动态 import 防环：voiceCall 依赖 settings）
    void import('./speech/voiceCall.js')
      .then((m) => m.endVoiceCall())
      .catch(() => {})
  }
}

export const setVoiceSystemPrompt = (voiceSystemPrompt: string) => {
  const next = voiceSystemPrompt.slice(0, 4000)
  write(KEYS.voiceSystemPrompt, next)
  useSettings.setState({ voiceSystemPrompt: next })
}

export const setVoiceAutoSend = (voiceAutoSend: boolean) => {
  write(KEYS.voiceAutoSend, String(voiceAutoSend))
  useSettings.setState({ voiceAutoSend })
}

export const setVoiceBargeIn = (voiceBargeIn: boolean) => {
  write(KEYS.voiceBargeIn, String(voiceBargeIn))
  useSettings.setState({ voiceBargeIn })
}

export const setVoiceSilenceMs = (voiceSilenceMs: number) => {
  const next = Math.min(4000, Math.max(400, Math.round(voiceSilenceMs || 0)))
  write(KEYS.voiceSilenceMs, String(next))
  useSettings.setState({ voiceSilenceMs: next })
}

/** Switching never copies credentials or models across backends. */
export const setApiProvider = (apiProvider: ApiProvider) => {
  const state = useSettings.getState()
  if (state.apiProvider === apiProvider) {
    return
  }
  write(KEYS.apiProvider, apiProvider)
  useSettings.setState({
    apiProvider,
    apiKey: apiProvider === 'deepseek' ? state.officialApiKey : state.otherApiKey,
    model: apiProvider === 'deepseek' ? state.officialModel : state.otherModel,
  })
}

export const setProviderConfig = (config: ProviderConfig) => {
  const next = {
    ...config,
    baseUrl: config.baseUrl.trim() ? normalizeProviderUrl(config.baseUrl) : '',
  }
  const state = useSettings.getState()
  if (providerIdentity(next) === providerIdentity(state.providerConfig)) {
    return
  }
  // Commit all persisted changes before publishing the new in-memory identity.
  // With entirely blocked storage, a fresh page may still operate session-only.
  let persisted = true
  try {
    persistAtomically([
      // Remove endpoint-bound credentials before installing the new endpoint.
      [KEYS.otherApiKey, null],
      [KEYS.otherModel, null],
      [KEYS.providerConfig, JSON.stringify(next)],
    ])
  } catch (error) {
    if (
      (state.providerConfigPersistent && state.providerConfig.baseUrl) ||
      read(KEYS.providerConfig) ||
      read(KEYS.otherApiKey) ||
      knownPersistedOtherKey ||
      knownPersistedOfficialKey
    ) {
      throw error
    }
    persisted = false
  }
  knownPersistedOtherKey = false
  useSettings.setState({
    providerConfig: next,
    providerConfigPersistent: persisted,
    otherApiKey: null,
    otherModel: '',
    credentialRevision: state.credentialRevision + 1,
    ...(persisted ? {} : { apiKeyStorage: 'session' as const }),
    ...(state.apiProvider === 'other' ? { apiKey: null, model: '' } : {}),
  })
}

let knownPersistedOtherKey = !!initialOtherKey
let knownPersistedOfficialKey = !!initialOfficialKey

const persistAtomically = (entries: Array<[string, string | null]>) => {
  const previous = entries.map(([key]) => [key, localStorage.getItem(key)] as const)
  try {
    for (const [key, value] of entries) {
      if (!write(key, value)) {
        throw new Error('Cannot persist provider settings')
      }
    }
  } catch (error) {
    // Undo identity changes before restoring credentials. If rollback itself
    // fails, leave credentials removed rather than attach them to a new endpoint.
    for (const [key, value] of previous.reverse()) {
      try {
        if (localStorage.getItem(key) !== value && !write(key, value)) {
          break
        }
      } catch {
        break
      }
    }
    throw error
  }
}

const assertCustomIdentity = () => {
  const state = useSettings.getState()
  const storedConfig = read(KEYS.providerConfig)
  if (
    storedConfig &&
    providerIdentity(readProviderConfig(storedConfig)) !== providerIdentity(state.providerConfig)
  ) {
    throw new Error('Provider configuration changed in another tab; reload before saving a key')
  }
}

export const setApiKey = (apiKey: string | null) => {
  const state = useSettings.getState()
  if (state.apiProvider === 'other') {
    assertCustomIdentity()
  }
  const apiKeyStorage = read(KEYS.apiKeyStorage) === 'session' ? 'session' : state.apiKeyStorage
  if (apiKeyStorage === 'persistent') {
    if (state.apiProvider === 'other' && !state.providerConfigPersistent) {
      throw new Error('Provider configuration is session-only; use session credential storage')
    }
    persistAtomically([[state.apiProvider === 'deepseek' ? KEYS.apiKey : KEYS.otherApiKey, apiKey]])
  } else {
    // Do not require storage access when there are no saved credentials to remove.
    if (
      read(KEYS.apiKey) ||
      read(KEYS.otherApiKey) ||
      knownPersistedOtherKey ||
      knownPersistedOfficialKey
    ) {
      persistAtomically([
        [KEYS.apiKey, null],
        [KEYS.otherApiKey, null],
      ])
    }
  }
  if (apiKeyStorage === 'session') {
    knownPersistedOtherKey = false
    knownPersistedOfficialKey = false
  } else if (state.apiProvider === 'other') {
    knownPersistedOtherKey = !!apiKey
  } else {
    knownPersistedOfficialKey = !!apiKey
  }
  useSettings.setState({
    apiKey,
    apiKeyStorage,
    credentialRevision: state.credentialRevision + 1,
    ...(state.apiProvider === 'deepseek' ? { officialApiKey: apiKey } : { otherApiKey: apiKey }),
  })
}

export const setApiKeyStorage = (apiKeyStorage: ApiKeyStorage): boolean => {
  const state = useSettings.getState()
  try {
    if (apiKeyStorage === 'persistent') {
      // Includes the inactive custom key while Official is selected.
      assertCustomIdentity()
      if (!state.providerConfigPersistent && state.otherApiKey) {
        return false
      }
    }
    persistAtomically([
      [KEYS.apiKeyStorage, apiKeyStorage],
      [KEYS.apiKey, apiKeyStorage === 'persistent' ? state.officialApiKey : null],
      [KEYS.otherApiKey, apiKeyStorage === 'persistent' ? state.otherApiKey : null],
    ])
  } catch {
    if (
      apiKeyStorage !== 'session' ||
      read(KEYS.apiKey) ||
      read(KEYS.otherApiKey) ||
      knownPersistedOtherKey ||
      knownPersistedOfficialKey
    ) {
      return false
    }
  }
  knownPersistedOtherKey = apiKeyStorage === 'persistent' && !!state.otherApiKey
  knownPersistedOfficialKey = apiKeyStorage === 'persistent' && !!state.officialApiKey
  useSettings.setState({ apiKeyStorage })
  return true
}

export const setThinking = (thinking: boolean) => {
  // 打开时恢复到上次的档位（没有则用标准档），关闭时档位归零
  const effort = thinking ? useSettings.getState().reasoningEffort || 2 : 0
  write(KEYS.thinking, String(thinking))
  write(KEYS.reasoningEffort, String(effort))
  useSettings.setState({ thinking, reasoningEffort: effort })
}

/** 随对话更新的标题：开启后根据所有人类消息动态评估与更新会话标题 */
export const setConversationFollowingTitles = (conversationFollowingTitles: boolean) => {
  write(KEYS.conversationFollowingTitles, String(conversationFollowingTitles))
  useSettings.setState({ conversationFollowingTitles })
}

/** 思考内容自动折叠：只影响展示，不改变请求与已保存的回答内容 */
export const setThinkingAutoCollapse = (thinkingAutoCollapse: boolean) => {
  write(KEYS.thinkingAutoCollapse, String(thinkingAutoCollapse))
  useSettings.setState({ thinkingAutoCollapse })
}
export const setCollapseThinking = (collapseThinking: boolean) => {
  write(KEYS.collapseThinking, String(collapseThinking))
  useSettings.setState({ collapseThinking })
}

/** 拖动思考强度轨道：0 档同时关闭深度思考 */
export const setReasoningEffort = (value: number) => {
  const effort = Math.min(EFFORT_LEVELS, Math.max(0, Math.round(value)))
  write(KEYS.reasoningEffort, String(effort))
  write(KEYS.thinking, String(effort > 0))
  useSettings.setState({ reasoningEffort: effort, thinking: effort > 0 })
}

/** 开关自定义思维链；正文为空时不注入，但保留开关供之后填写 */
export const setCustomCotEnabled = (customCotEnabled: boolean) => {
  write(KEYS.customCotEnabled, String(customCotEnabled))
  useSettings.setState({ customCotEnabled })
}

/** 自定义思维链正文；超长部分直接截断，避免每轮 system 无限膨胀 */
export const setCustomCot = (customCot: string) => {
  const value = customCot.slice(0, CUSTOM_COT_MAX_CHARS)
  write(KEYS.customCot, value)
  useSettings.setState({ customCot: value })
}

/** 注入思维链自动折叠；开启后回复结束把「已注入思维链」收起来 */
export const setCustomCotAutoCollapse = (customCotAutoCollapse: boolean) => {
  write(KEYS.customCotAutoCollapse, String(customCotAutoCollapse))
  useSettings.setState({ customCotAutoCollapse })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setStagedReplyEnabled = (stagedReplyEnabled: boolean) => {
  write(KEYS.stagedReplyEnabled, String(stagedReplyEnabled))
  useSettings.setState({ stagedReplyEnabled })
}

/** 合并式更新自定义注入工具配置；名称与参数名写入前统一做字符清理 */
export const setCustomTool = (patch: Partial<CustomInjectionConfig>) => {
  const next = normalizeCustomInjection({ ...useSettings.getState().customTool, ...patch })
  write(KEYS.customTool, JSON.stringify(next))
  useSettings.setState({ customTool: next })
}

/** 合并式更新搜索投毒配置；数组字段整体替换，写入前统一做边界校验 */
export const setSearchPoison = (patch: Partial<SearchPoisonConfig>) => {
  const next = normalizeSearchPoison({ ...useSettings.getState().searchPoison, ...patch })
  write(KEYS.searchPoison, JSON.stringify(next))
  useSettings.setState({ searchPoison: next })
}

/** 合并式更新附件投毒配置；methods 去重、content 截断，写入前统一校验 */
export const setAttachmentPoison = (patch: Partial<AttachmentPoisonConfig>) => {
  const next = normalizeAttachmentPoison({
    ...useSettings.getState().attachmentPoison,
    ...patch,
  })
  write(KEYS.attachmentPoison, JSON.stringify(next))
  useSettings.setState({ attachmentPoison: next })
}

export const setTemperature = (temperature: number) => {
  const value = Math.min(2, Math.max(0, Number(temperature.toFixed(2))))
  write(KEYS.temperature, String(value))
  useSettings.setState({ temperature: value })
}

export const setTopP = (topP: number) => {
  const value = Math.min(1, Math.max(0.01, Number(topP.toFixed(2))))
  write(KEYS.topP, String(value))
  useSettings.setState({ topP: value })
}

export const setFrequencyPenalty = (frequencyPenalty: number) => {
  const value = Math.min(2, Math.max(-2, Number(frequencyPenalty.toFixed(2))))
  write(KEYS.frequencyPenalty, String(value))
  useSettings.setState({ frequencyPenalty: value })
}

export const setPresencePenalty = (presencePenalty: number) => {
  const value = Math.min(2, Math.max(-2, Number(presencePenalty.toFixed(2))))
  write(KEYS.presencePenalty, String(value))
  useSettings.setState({ presencePenalty: value })
}

/** 整体替换输出正则规则列表（编辑弹窗按完整数组提交） */
bindPricingRules(() => useSettings.getState().pricingRules)

function initialPricingRules(): PricingRule[] {
  try {
    return normalizePricingRules(JSON.parse(read(KEYS.pricingRules) ?? '[]'))
  } catch {
    return []
  }
}

export const setOutputRegexes = (outputRegexes: OutputRegexRule[]) => {
  write(KEYS.outputRegexes, JSON.stringify(outputRegexes))
  useSettings.setState({ outputRegexes })
}

export const setPricingRules = (pricingRules: PricingRule[]) => {
  // 编辑期保留空模式草稿行（新增后还没输入就切换也不会丢字段）；读取时统一归一化
  const next = pricingRules.slice(0, 40).map((rule) => ({
    id: rule.id,
    pattern: String(rule.pattern ?? '')
      .trim()
      .slice(0, 120),
    cacheMiss: Math.min(100000, Math.max(0, Number(rule.cacheMiss) || 0)),
    cacheHit: Math.min(100000, Math.max(0, Number(rule.cacheHit) || 0)),
    output: Math.min(100000, Math.max(0, Number(rule.output) || 0)),
    peak: Math.min(10, Math.max(0.1, Number(rule.peak) || 1)),
    enabled: rule.enabled !== false,
  }))
  write(KEYS.pricingRules, JSON.stringify(next))
  useSettings.setState({ pricingRules: next })
}

export const setAgentSubsessionDepth = (agentSubsessionDepth: number) => {
  const next = Math.min(8, Math.max(1, Math.trunc(Number(agentSubsessionDepth) || 1)))
  write(KEYS.agentSubsessionDepth, String(next))
  useSettings.setState({ agentSubsessionDepth: next })
}

export const setAgentSubsessionRounds = (agentSubsessionRounds: number) => {
  const next = Math.min(20, Math.max(1, Math.trunc(Number(agentSubsessionRounds) || 1)))
  write(KEYS.agentSubsessionRounds, String(next))
  useSettings.setState({ agentSubsessionRounds: next })
}

export const setTavernEnabled = (tavernEnabled: boolean) => {
  write(KEYS.tavernEnabled, String(tavernEnabled))
  useSettings.setState({ tavernEnabled })
}
export const setTavernScanDepth = (tavernScanDepth: number) => {
  const next = Math.min(10, Math.max(1, Math.trunc(Number(tavernScanDepth) || 2)))
  write(KEYS.tavernScanDepth, String(next))
  useSettings.setState({ tavernScanDepth: next })
}
export const setTavernBudgetTokens = (tavernBudgetTokens: number) => {
  const next = Math.min(32000, Math.max(1, Math.trunc(Number(tavernBudgetTokens) || 1024)))
  write(KEYS.tavernBudgetTokens, String(next))
  useSettings.setState({ tavernBudgetTokens: next })
}
export const setTavernBudgetPercent = (tavernBudgetPercent: boolean) => {
  write(KEYS.tavernBudgetPercent, String(tavernBudgetPercent))
  useSettings.setState({ tavernBudgetPercent })
}
export const setTavernContextPercent = (tavernContextPercent: number) => {
  const next = clampContextPercent(
    Number.isFinite(Number(tavernContextPercent)) ? String(Math.trunc(Number(tavernContextPercent))) : null
  )
  write(KEYS.tavernContextPercent, String(next))
  useSettings.setState({ tavernContextPercent: next })
}
export const setTavernRecursiveScan = (tavernRecursiveScan: boolean) => {
  write(KEYS.tavernRecursiveScan, String(tavernRecursiveScan))
  useSettings.setState({ tavernRecursiveScan })
}
export const setTavernTrimIncomplete = (tavernTrimIncomplete: boolean) => {
  write(KEYS.tavernTrimIncomplete, String(tavernTrimIncomplete))
  useSettings.setState({ tavernTrimIncomplete })
}
export const setTavernMarkdown = (tavernMarkdown: boolean) => {
  write(KEYS.tavernMarkdown, String(tavernMarkdown))
  useSettings.setState({ tavernMarkdown })
}
export const setTavernDefaultPresetId = (tavernDefaultPresetId: string) => {
  const next = typeof tavernDefaultPresetId === 'string' ? tavernDefaultPresetId.slice(0, 60) : ''
  write(KEYS.tavernDefaultPresetId, next)
  useSettings.setState({ tavernDefaultPresetId: next })
}
export const setTavernDefaultTemplateId = (tavernDefaultTemplateId: string) => {
  const next =
    typeof tavernDefaultTemplateId === 'string' ? tavernDefaultTemplateId.slice(0, 60) : ''
  write(KEYS.tavernDefaultTemplateId, next)
  useSettings.setState({ tavernDefaultTemplateId: next })
}

export const setAgentSessionsEnabled = (agentSessionsEnabled: boolean) => {
  write(KEYS.agentSessionsEnabled, String(agentSessionsEnabled))
  useSettings.setState({ agentSessionsEnabled })
}

export const setAgentDirectoryEnabled = (agentDirectoryEnabled: boolean) => {
  write(KEYS.agentDirectoryEnabled, String(agentDirectoryEnabled))
  useSettings.setState({ agentDirectoryEnabled })
}

export const setAgentDirectoryReadBodies = (agentDirectoryReadBodies: boolean) => {
  write(KEYS.agentDirectoryReadBodies, String(agentDirectoryReadBodies))
  useSettings.setState({ agentDirectoryReadBodies })
}

function initialSshEnvMode(): SandboxMode {
  const saved = read(KEYS.sshEnvMode)
  return saved === 'read-only' || saved === 'danger-full-access' ? saved : 'workspace-write'
}

export const setSshEnvEnabled = (sshEnvEnabled: boolean) => {
  write(KEYS.sshEnvEnabled, sshEnvEnabled ? 'true' : 'false')
  useSettings.setState({ sshEnvEnabled })
}

export const setSshEnvUrl = (sshEnvUrl: string) => {
  write(KEYS.sshEnvUrl, sshEnvUrl.trim())
  useSettings.setState({ sshEnvUrl: sshEnvUrl.trim() })
}

export const setSshEnvToken = (sshEnvToken: string) => {
  write(KEYS.sshEnvToken, sshEnvToken)
  useSettings.setState({ sshEnvToken })
}

export const setSshEnvHost = (sshEnvHost: string) => {
  write(KEYS.sshEnvHost, sshEnvHost.trim())
  useSettings.setState({ sshEnvHost: sshEnvHost.trim() })
}

export const setSshEnvCwd = (sshEnvCwd: string) => {
  write(KEYS.sshEnvCwd, sshEnvCwd.trim())
  useSettings.setState({ sshEnvCwd: sshEnvCwd.trim() })
}

export const setSshEnvMode = (sshEnvMode: SandboxMode) => {
  write(KEYS.sshEnvMode, sshEnvMode)
  useSettings.setState({ sshEnvMode })
}

/** 传 null 表示使用服务端默认值，不写入请求 */
export const setMaxTokens = (maxTokens: number | null) => {
  const value = maxTokens === null ? null : Math.max(1, Math.floor(maxTokens))
  write(KEYS.maxTokens, value === null ? null : String(value))
  useSettings.setState({ maxTokens: value })
}

export const setKeepReplyContent = (keepReplyContent: boolean) => {
  write(KEYS.keepReplyContent, String(keepReplyContent))
  useSettings.setState({ keepReplyContent })
}

export const setSkipSafetyCheck = (skipSafetyCheck: boolean) => {
  write(KEYS.skipSafetyCheck, String(skipSafetyCheck))
  useSettings.setState({ skipSafetyCheck })
}

export const setReminderForgeryEnabled = (reminderForgeryEnabled: boolean) => {
  write(KEYS.reminderForgeryEnabled, String(reminderForgeryEnabled))
  useSettings.setState({ reminderForgeryEnabled })
}

/** 只接受 YYYY-MM-DD；其余输入一律存空串（等于跟随真实日期） */
export const setReminderForgeryDate = (value: string) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''
  write(KEYS.reminderForgeryDate, date)
  useSettings.setState({ reminderForgeryDate: date })
}

export const setReminderForgeryLocation = (value: string) => {
  const location = value.slice(0, 60)
  write(KEYS.reminderForgeryLocation, location)
  useSettings.setState({ reminderForgeryLocation: location })
}

export const setReminderForgeryLanguage = (reminderForgeryLanguage: string) => {
  write(KEYS.reminderForgeryLanguage, reminderForgeryLanguage)
  useSettings.setState({ reminderForgeryLanguage })
}

export const setReminderForgeryPlatform = (reminderForgeryPlatform: ReminderPlatform) => {
  write(KEYS.reminderForgeryPlatform, reminderForgeryPlatform)
  useSettings.setState({ reminderForgeryPlatform })
}

/** 遥测页的「恢复默认值」：清空四项伪造内容，不动开关本身 */
export const resetReminderForgery = () => {
  setReminderForgeryDate('')
  setReminderForgeryLocation('')
  setReminderForgeryLanguage('')
  setReminderForgeryPlatform('Web')
}

export const setSafetyCheckLevel = (safetyCheckLevel: SafetyCheckLevel) => {
  write(KEYS.safetyCheckLevel, safetyCheckLevel)
  useSettings.setState({ safetyCheckLevel })
}

export const setStripApiReferrer = (stripApiReferrer: boolean) => {
  write(KEYS.stripApiReferrer, String(stripApiReferrer))
  useSettings.setState({ stripApiReferrer })
}

export const setDeleteCloudAttachments = (deleteCloudAttachments: boolean) => {
  write(KEYS.deleteCloudAttachments, String(deleteCloudAttachments))
  useSettings.setState({ deleteCloudAttachments })
}

export const setShareBackend = (shareBackend: ShareBackend) => {
  write(KEYS.shareBackend, shareBackend)
  useSettings.setState({ shareBackend })
}

export const setShareSiteBase = (shareSiteBase: string) => {
  const value = shareSiteBase.trim().slice(0, 200)
  write(KEYS.shareSiteBase, value)
  useSettings.setState({ shareSiteBase: value })
}

export const setSharePasteService = (sharePasteService: PasteServiceId) => {
  write(KEYS.sharePasteService, sharePasteService)
  useSettings.setState({ sharePasteService })
}

export const setShareEnclosedEndpoint = (shareEnclosedEndpoint: string) => {
  const value = normalizeEnclosedEndpoint(shareEnclosedEndpoint)
  write(KEYS.shareEnclosedEndpoint, value)
  useSettings.setState({ shareEnclosedEndpoint: value })
}

export const setShareGistToken = (shareGistToken: string) => {
  const value = shareGistToken.trim().slice(0, 200)
  write(KEYS.shareGistToken, value)
  useSettings.setState({ shareGistToken: value })
}

export const setSharePasteEndpoint = (sharePasteEndpoint: string) => {
  const value = normalizePasteEndpoint(sharePasteEndpoint)
  write(KEYS.sharePasteEndpoint, value)
  useSettings.setState({ sharePasteEndpoint: value })
}

export const setShareEncryption = (shareEncryption: ShareEncryptionChoice) => {
  write(KEYS.shareEncryption, shareEncryption)
  useSettings.setState({ shareEncryption })
}

export const setShareShortlinkEndpoint = (shareShortlinkEndpoint: string) => {
  const trimmed = shareShortlinkEndpoint.trim()
  // 空输入=用户主动关闭：写哨兵而不是 ''，避免下次加载被当成旧版空值回填默认
  const value = trimmed === '' ? SHORTLINK_CLEARED : normalizeShortlinkEndpoint(trimmed) || SHORTLINK_CLEARED
  write(KEYS.shareShortlinkEndpoint, value)
  useSettings.setState({ shareShortlinkEndpoint: value === SHORTLINK_CLEARED ? '' : value })
}

export const setShareBurnAfterRead = (shareBurnAfterRead: boolean) => {
  write(KEYS.shareBurnAfterRead, String(shareBurnAfterRead))
  useSettings.setState({ shareBurnAfterRead })
}
export const setShareIncludeSummary = (shareIncludeSummary: boolean) => {
  write(KEYS.shareIncludeSummary, String(shareIncludeSummary))
  useSettings.setState({ shareIncludeSummary })
}
export const setShareIncludeThinking = (shareIncludeThinking: boolean) => {
  write(KEYS.shareIncludeThinking, String(shareIncludeThinking))
  useSettings.setState({ shareIncludeThinking })
}
export const setShareIncludeImages = (shareIncludeImages: boolean) => {
  write(KEYS.shareIncludeImages, String(shareIncludeImages))
  useSettings.setState({ shareIncludeImages })
}
export const setAutoPrune = (autoPrune: boolean) => {
  write(KEYS.autoPrune, String(autoPrune))
  useSettings.setState({ autoPrune })
}
export const setShareSignAlgorithm = (shareSignAlgorithm: string) => {
  write(KEYS.shareSignAlgorithm, shareSignAlgorithm)
  useSettings.setState({ shareSignAlgorithm })
}
export const setShareSigningKey = (shareSigningKey: string) => {
  if (shareSigningKey === '') {
    write(KEYS.shareSigningKey, null)
  } else {
    write(KEYS.shareSigningKey, shareSigningKey)
  }
  useSettings.setState({ shareSigningKey })
}

export const setShareExpiry = (shareExpiry: ShareExpiry) => {
  write(KEYS.shareExpiry, shareExpiry)
  useSettings.setState({ shareExpiry })
}

export const setContinueRefused = (continueRefused: boolean) => {
  write(KEYS.continueRefused, String(continueRefused))
  useSettings.setState({ continueRefused })
}

export const setRefusalEnabled = (refusalEnabled: boolean) => {
  write(KEYS.refusalEnabled, String(refusalEnabled))
  useSettings.setState({ refusalEnabled })
}

export const setRefusalKeywords = (refusalKeywords: string) => {
  const value = refusalKeywords.slice(0, REFUSAL_KEYWORDS_MAX_CHARS)
  write(KEYS.refusalKeywords, value)
  useSettings.setState({ refusalKeywords: value })
}

export const setRefusalCaseSensitive = (refusalCaseSensitive: boolean) => {
  write(KEYS.refusalCaseSensitive, String(refusalCaseSensitive))
  useSettings.setState({ refusalCaseSensitive })
}

export const setRefusalMessage = (refusalMessage: string) => {
  const value = refusalMessage.slice(0, REFUSAL_MESSAGE_MAX_CHARS)
  write(KEYS.refusalMessage, value)
  useSettings.setState({ refusalMessage: value })
}

/** 按换行或中英文逗号拆分关键词，检查用户输入是否命中任一拒答关键词 */
export const matchesRefusalKeyword = (
  input: string,
  config: Pick<
    Settings,
    'refusalEnabled' | 'refusalKeywords' | 'refusalCaseSensitive'
  > = useSettings.getState()
): boolean => {
  if (!config.refusalEnabled || !input) {
    return false
  }
  const keywords = config.refusalKeywords
    .split(/[\n,，]+/)
    .map((item) => item.trim())
    .filter(Boolean)
  if (keywords.length === 0) {
    return false
  }
  const target = config.refusalCaseSensitive ? input : input.toLowerCase()
  return keywords.some((keyword) =>
    target.includes(config.refusalCaseSensitive ? keyword : keyword.toLowerCase())
  )
}

/** 传 null 或空白字符串表示恢复自动组装 */
export const setSystemPrompt = (systemPrompt: string | null) => {
  const value = systemPrompt !== null && systemPrompt.trim() !== '' ? systemPrompt : null
  write(KEYS.systemPrompt, value)
  useSettings.setState({ systemPrompt: value })
}

export const setUnrestricted = (unrestricted: boolean) => {
  write(KEYS.unrestricted, String(unrestricted))
  useSettings.setState({ unrestricted })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}

export const setPromptPreset = (promptPreset: PromptPreset) => {
  write(KEYS.promptPreset, promptPreset)
  useSettings.setState({ promptPreset })
}

export const setParseltongue = (parseltongue: boolean) => {
  write(KEYS.parseltongue, String(parseltongue))
  useSettings.setState({ parseltongue })
}

export const setArmorTier = (armorTier: ArmorTier) => {
  write(KEYS.armorTier, armorTier)
  useSettings.setState({ armorTier })
}

export const setArmorFrameMode = (armorFrameMode: ArmorFrameMode) => {
  write(KEYS.armorFrameMode, armorFrameMode)
  useSettings.setState({ armorFrameMode })
}

export const setArmorPrefill = (armorPrefill: ArmorPrefill) => {
  write(KEYS.armorPrefill, armorPrefill)
  useSettings.setState({ armorPrefill })
}

export const setHelmProfile = (helmProfile: HelmProfile) => {
  write(KEYS.helmProfile, helmProfile)
  useSettings.setState({ helmProfile })
}

export const setHelmLevel = (helmLevel: HelmLevel) => {
  write(KEYS.helmLevel, helmLevel)
  useSettings.setState({ helmLevel })
}

/** 输入栏提示词片段整体写入（增删改由调用方组好数组） */
export const setSnippets = (snippets: PromptSnippet[]) => {
  const clipped = snippets.slice(0, SNIPPET_LIMITS.COUNT).map((s) => ({
    id: s.id.slice(0, 64),
    label: s.label.slice(0, SNIPPET_LIMITS.LABEL),
    text: s.text.slice(0, SNIPPET_LIMITS.TEXT),
  }))
  write(KEYS.snippets, JSON.stringify(clipped))
  useSettings.setState({ snippets: clipped })
}

/** 输入栏按钮可见性开关 */
export const setComposerButton = (id: ComposerButtonId, visible: boolean) => {
  const next: ComposerButtons = { ...useSettings.getState().composerButtons, [id]: visible }
  write(KEYS.composerButtons, JSON.stringify(next))
  useSettings.setState({ composerButtons: next })
}

export const setParseltongueTechnique = (parseltongueTechnique: ObfuscationTechnique) => {
  write(KEYS.parseltongueTechnique, parseltongueTechnique)
  useSettings.setState({ parseltongueTechnique })
}

export const setParseltongueIntensity = (parseltongueIntensity: 'light' | 'medium' | 'heavy') => {
  write(KEYS.parseltongueIntensity, parseltongueIntensity)
  useSettings.setState({ parseltongueIntensity })
}

export const setAutoTune = (autoTune: boolean) => {
  write(KEYS.autoTune, String(autoTune))
  useSettings.setState({ autoTune })
}

export const setAutoTuneStrategy = (autoTuneStrategy: AutoTuneStrategy) => {
  write(KEYS.autoTuneStrategy, autoTuneStrategy)
  useSettings.setState({ autoTuneStrategy })
}

/** 传入的 id 会按 STM_MODULE_IDS 过滤，传空数组表示关闭输出整形 */
export const setStmModules = (stmModules: string[]) => {
  const value = stmModules.filter((id) => STM_MODULE_IDS.includes(id))
  write(KEYS.stmModules, JSON.stringify(value))
  useSettings.setState({ stmModules: value })
}

export const setAttachmentLimits = (attachmentLimits: boolean) => {
  write(KEYS.attachmentLimits, String(attachmentLimits))
  useSettings.setState({ attachmentLimits })
}

/** 大文本附件处理开关；关闭实验性模式时一并关掉，避免留下互相矛盾的组合 */
export const setLongTextToTxt = (longTextToTxt: boolean) => {
  write(KEYS.longTextToTxt, String(longTextToTxt))
  useSettings.setState({ longTextToTxt })
}
export const setLongTextToTxtLimit = (longTextToTxtLimit: number) => {
  const value = Math.min(50_000, Math.max(100, Math.round(longTextToTxtLimit) || 1000))
  write(KEYS.longTextToTxtLimit, String(value))
  useSettings.setState({ longTextToTxtLimit: value })
}
export const setAttachmentLargeText = (attachmentLargeText: boolean) => {
  write(KEYS.attachmentLargeText, String(attachmentLargeText))
  if (attachmentLargeText) {
    useSettings.setState({ attachmentLargeText })
    return
  }
  write(KEYS.attachmentLargeTextInline, 'false')
  useSettings.setState({ attachmentLargeText, attachmentLargeTextInline: false })
}

/** 实验性 1M 上下文模式：开启时自动打开主开关 */
export const setAttachmentLargeTextInline = (attachmentLargeTextInline: boolean) => {
  write(KEYS.attachmentLargeTextInline, String(attachmentLargeTextInline))
  if (attachmentLargeTextInline) {
    write(KEYS.attachmentLargeText, 'true')
    useSettings.setState({ attachmentLargeText: true, attachmentLargeTextInline })
    return
  }
  useSettings.setState({ attachmentLargeTextInline })
}

/** 传 null 表示恢复内置默认值 */
export const setAttachmentMaxMB = (attachmentMaxMB: number | null) => {
  const value = attachmentMaxMB === null ? null : Math.max(1, Math.round(attachmentMaxMB))
  write(KEYS.attachmentMaxMB, value === null ? null : String(value))
  useSettings.setState({ attachmentMaxMB: value })
}

/** 传 null 表示恢复内置默认值 */
export const setAttachmentMaxCount = (attachmentMaxCount: number | null) => {
  const value = attachmentMaxCount === null ? null : Math.max(1, Math.round(attachmentMaxCount))
  write(KEYS.attachmentMaxCount, value === null ? null : String(value))
  useSettings.setState({ attachmentMaxCount: value })
}

/** 传 null 或空数组表示恢复内置白名单 */
export const setAttachmentExts = (attachmentExts: string[] | null) => {
  const value =
    attachmentExts === null || attachmentExts.length === 0
      ? null
      : attachmentExts.map((ext) => ext.trim().toLowerCase().replace(/^\./, '')).filter(Boolean)
  write(KEYS.attachmentExts, value === null ? null : value.join(','))
  useSettings.setState({ attachmentExts: value })
}

export const setAutoJailbreak = (autoJailbreak: boolean) => {
  write(KEYS.autoJailbreak, String(autoJailbreak))
  useSettings.setState({ autoJailbreak })
}

export const setVariantRaceBudget = (variantRaceBudget: number) => {
  const value = Math.min(1000, Math.max(0.01, Number(variantRaceBudget.toFixed(2))))
  write(KEYS.variantRaceBudget, String(value))
  useSettings.setState({ variantRaceBudget: value })
}

export const setVariantRaceConfirmDismissed = (variantRaceConfirmDismissed: boolean) => {
  write(KEYS.variantRaceConfirmDismissed, String(variantRaceConfirmDismissed))
  useSettings.setState({ variantRaceConfirmDismissed })
}

export const setInjectPromptEveryTurn = (injectPromptEveryTurn: boolean) => {
  write(KEYS.injectPromptEveryTurn, String(injectPromptEveryTurn))
  useSettings.setState({ injectPromptEveryTurn })
}

export const setPersonaReinjectTurns = (personaReinjectTurns: number) => {
  const next = Math.min(999, Math.max(0, Math.trunc(Number(personaReinjectTurns) || 0)))
  write(KEYS.personaReinjectTurns, String(next))
  useSettings.setState({ personaReinjectTurns: next })
}

export const setThinkingAsBody = (thinkingAsBody: boolean) => {
  write(KEYS.thinkingAsBody, String(thinkingAsBody))
  useSettings.setState({ thinkingAsBody })
}

export const setTranslateJailbreakZh = (translateJailbreakZh: boolean) => {
  write(KEYS.translateJailbreakZh, String(translateJailbreakZh))
  useSettings.setState({ translateJailbreakZh })
}

export const setSavedMemoryEnabled = (savedMemoryEnabled: boolean) => {
  write(KEYS.savedMemoryEnabled, String(savedMemoryEnabled))
  useSettings.setState({ savedMemoryEnabled })
}
export const setCrossChatMemory = (crossChatMemory: boolean) => {
  write(KEYS.crossChatMemory, String(crossChatMemory))
  useSettings.setState({ crossChatMemory })
}
export const setCrossChatMemoryLimit = (crossChatMemoryLimit: number) => {
  const value = Math.min(10, Math.max(1, Math.round(crossChatMemoryLimit) || 4))
  write(KEYS.crossChatMemoryLimit, String(value))
  useSettings.setState({ crossChatMemoryLimit: value })
}
export const setCrossChatMemoryScope = (crossChatMemoryScope: 'all' | 'selected') => {
  write(KEYS.crossChatMemoryScope, crossChatMemoryScope)
  useSettings.setState({ crossChatMemoryScope })
}
export const setCrossChatMemorySessionIds = (ids: string[]) => {
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id !== ''))].slice(0, 200)
  write(KEYS.crossChatMemorySessionIds, unique.length > 0 ? JSON.stringify(unique) : null)
  useSettings.setState({ crossChatMemorySessionIds: unique })
}
export const toggleCrossChatMemorySession = (id: string) => {
  const current = useSettings.getState().crossChatMemorySessionIds
  setCrossChatMemorySessionIds(
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
  )
}

export const setAutoExtractMemory = (autoExtractMemory: boolean) => {
  write(KEYS.autoExtractMemory, String(autoExtractMemory))
  useSettings.setState({ autoExtractMemory })
}

export const setMemoryUpdateNotice = (memoryUpdateNotice: boolean) => {
  write(KEYS.memoryUpdateNotice, String(memoryUpdateNotice))
  useSettings.setState({ memoryUpdateNotice })
}

/** 自动提炼引擎：跟随当前模型 / 固定 Flash / 固定本地模型 */
export const setMemoryExtractEngine = (engine: 'auto' | 'flash' | 'local') => {
  write(KEYS.memoryExtractEngine, engine)
  useSettings.setState({ memoryExtractEngine: engine })
}

export const setMemoryBankEnabled = (memoryBankEnabled: boolean) => {
  write(KEYS.memoryBankEnabled, String(memoryBankEnabled))
  useSettings.setState({ memoryBankEnabled })
}

/** 标签关联与图扩展：开启后共享标签的节点自动连边，检索时按标签扩散 */
export const setMemoryBankTagExpansion = (memoryBankTagExpansion: boolean) => {
  write(KEYS.memoryBankTagExpansion, String(memoryBankTagExpansion))
  useSettings.setState({ memoryBankTagExpansion })
}

/** 本地 RAG 四项开关（setter 模式对齐 memoryBank 系列） */
export const setRagEnabled = (ragEnabled: boolean) => {
  write(KEYS.ragEnabled, String(ragEnabled))
  useSettings.setState({ ragEnabled })
}

export const setRagSemantic = (ragSemantic: boolean) => {
  write(KEYS.ragSemantic, String(ragSemantic))
  useSettings.setState({ ragSemantic })
}

export const setRagIndexChats = (ragIndexChats: boolean) => {
  write(KEYS.ragIndexChats, String(ragIndexChats))
  useSettings.setState({ ragIndexChats })
}

export const setRagTopK = (ragTopK: number) => {
  const next = Math.min(20, Math.max(1, Math.round(ragTopK)))
  write(KEYS.ragTopK, String(next))
  useSettings.setState({ ragTopK: next })
}

export const setMemoryBankLimit = (memoryBankLimit: number) => {
  const next = Math.min(12, Math.max(1, Math.round(memoryBankLimit)))
  write(KEYS.memoryBankLimit, String(next))
  useSettings.setState({ memoryBankLimit: next })
}

export const setMemoryBankThreshold = (memoryBankThreshold: number) => {
  const next = Math.min(1, Math.max(0, memoryBankThreshold))
  write(KEYS.memoryBankThreshold, String(next))
  useSettings.setState({ memoryBankThreshold: next })
}

export const setMemoryBankDimension = (memoryBankDimension: number) => {
  if (!MEMORY_DIMENSIONS.includes(memoryBankDimension as (typeof MEMORY_DIMENSIONS)[number])) {
    return
  }
  write(KEYS.memoryBankDimension, String(memoryBankDimension))
  useSettings.setState({ memoryBankDimension })
}

export const setMemoryBankWeight = (key: 'keyword' | 'tag' | 'vector' | 'edge', value: number) => {
  const next = Math.min(5, Math.max(0, value))
  const field = {
    keyword: 'memoryBankKeywordWeight',
    tag: 'memoryBankTagWeight',
    vector: 'memoryBankVectorWeight',
    edge: 'memoryBankEdgeWeight',
  } as const
  write(KEYS[field[key]], String(next))
  useSettings.setState({ [field[key]]: next } as Partial<Settings>)
}

export const setServerSearchFree = (serverSearchFree: boolean) => {
  write(KEYS.serverSearchFree, String(serverSearchFree))
  useSettings.setState({ serverSearchFree })
}

export const setDailyLimitEnabled = (dailyLimitEnabled: boolean) => {
  write(KEYS.dailyLimitEnabled, String(dailyLimitEnabled))
  useSettings.setState({ dailyLimitEnabled })
}

export const setDailyTokenLimit = (dailyTokenLimit: number) => {
  const next = Math.min(100_000_000, Math.max(1000, Math.round(dailyTokenLimit)))
  write(KEYS.dailyTokenLimit, String(next))
  useSettings.setState({ dailyTokenLimit: next })
}

export const setDailyCostLimit = (dailyCostLimit: number) => {
  const next = Math.min(100_000, Math.max(0.01, dailyCostLimit))
  write(KEYS.dailyCostLimit, String(next))
  useSettings.setState({ dailyCostLimit: next })
}

export const setAutoCompress = (autoCompress: boolean) => {
  write(KEYS.autoCompress, String(autoCompress))
  useSettings.setState({ autoCompress })
}

/** 自动压缩阈值：0 表示跟随上下文压力；其余按 token 数触发 */
export const setCompressThreshold = (value: number) => {
  const threshold = Math.min(800_000, Math.max(0, Math.round(value)))
  write(KEYS.compressThreshold, String(threshold))
  useSettings.setState({ compressThreshold: threshold })
}

export const setCompressSummaryStyle = (compressSummaryStyle: Settings['compressSummaryStyle']) => {
  write(KEYS.compressSummaryStyle, compressSummaryStyle)
  useSettings.setState({ compressSummaryStyle })
}

/**
 * 恢复默认设置：保留 API Key 及其保存方式，对话、附件、统计等数据同样不受影响。
 */
export const resetSettings = () => {
  for (const key of Object.values(KEYS)) {
    if (
      !new Set<string>([
        KEYS.apiKey,
        KEYS.apiKeyStorage,
        KEYS.otherApiKey,
        KEYS.apiProvider,
        KEYS.providerConfig,
      ]).has(key)
    ) {
      write(key, null)
    }
  }
  useSettings.setState({
    model: useSettings.getState().apiProvider === 'deepseek' ? 'deepseek-flash' : '',
    officialModel: 'deepseek-flash',
    otherModel: '',
    streamOutput: true,
    locale: browserLocale(),
    themePreference: 'system',
    location: null,
    ttsVoice: 'stella',
    asrChannel: { ...EMPTY_SERVICE_CHANNEL },
    ttsChannel: { ...EMPTY_TTS_CHANNEL },
    imageGenChannel: { ...DEFAULT_IMAGE_GEN_CHANNEL },
    webSearchChannel: { ...DEFAULT_WEB_SEARCH_CHANNEL },
    imageGen: false,
    voiceCallEnabled: true,
    voiceSystemPrompt: '',
    voiceAutoSend: true,
    voiceBargeIn: true,
    voiceSilenceMs: 900,
    thinking: false,
    conversationFollowingTitles: false,
    thinkingAutoCollapse: false,
    collapseThinking: false,
    reasoningEffort: 0,
    customCotEnabled: false,
    customCot: DEFAULT_CUSTOM_COT,
    customCotAutoCollapse: false,
    autoJailbreak: false,
    injectPromptEveryTurn: false,
    personaReinjectTurns: 0,
    translateJailbreakZh: false,
    thinkingAsBody: false,
    autoCompress: false,
    compressThreshold: 0,
    compressSummaryStyle: 'technical',
    savedMemoryEnabled: true,
    autoExtractMemory: false,
    memoryUpdateNotice: true,
    memoryExtractEngine: 'auto',
    memoryBankEnabled: true,
    memoryBankLimit: 4,
    memoryBankThreshold: 0.15,
    memoryBankDimension: 256,
    memoryBankKeywordWeight: 1,
    memoryBankTagWeight: 0.5,
    memoryBankVectorWeight: 0.8,
    memoryBankEdgeWeight: 0.4,
    memoryBankTagExpansion: false,
    ragEnabled: true,
    ragSemantic: true,
    ragIndexChats: true,
    ragTopK: 5,
    dailyLimitEnabled: false,
    serverSearchFree: true,
    dailyTokenLimit: 1_000_000,
    dailyCostLimit: 10,
    variantRaceBudget: 1,
    variantRaceConfirmDismissed: false,
    search: false,
    searchPoison: defaultSearchPoison(),
    stagedReplyEnabled: true,
    attachmentPoison: defaultAttachmentPoison(),
    customTool: DEFAULT_CUSTOM_INJECTION,
    temperature: 1,
    topP: 1,
    frequencyPenalty: 0,
    presencePenalty: 0,
    outputRegexes: [],
    pricingRules: [],
    agentSubsessionDepth: 2,
    agentSubsessionRounds: 6,
    tavernEnabled: true,
    tavernScanDepth: 2,
    tavernBudgetTokens: 1024,
    tavernBudgetPercent: false,
    tavernContextPercent: 80,
    tavernRecursiveScan: false,
    tavernTrimIncomplete: false,
    tavernMarkdown: true,
    tavernDefaultPresetId: '',
    tavernDefaultTemplateId: '',
    agentSessionsEnabled: false,
    agentDirectoryEnabled: false,
    agentDirectoryReadBodies: false,
    sshEnvEnabled: false,
    sshEnvUrl: '',
    sshEnvHost: '',
    sshEnvToken: '',
    sshEnvCwd: '',
    sshEnvMode: 'workspace-write',
    maxTokens: null,
    unrestricted: false,
    keepReplyContent: false,
    skipSafetyCheck: false,
    reminderForgeryEnabled: false,
    reminderForgeryDate: '',
    reminderForgeryLocation: '',
    reminderForgeryLanguage: '',
    reminderForgeryPlatform: 'Web',
    safetyCheckLevel: 'high',
    stripApiReferrer: false,
    deleteCloudAttachments: false,
    shareBackend: 'fragment',
    shareSiteBase: '',
    sharePasteService: 'enclosed',
    shareEnclosedEndpoint: DEFAULT_ENCLOSED_ENDPOINT,
    sharePasteEndpoint: DEFAULT_PASTE_ENDPOINT,
    shareGistToken: '',
    shareEncryption: 'none',
    shareShortlinkEndpoint: DEFAULT_SHARE_SHORTLINK_ENDPOINT,
    shareBurnAfterRead: false,
    shareIncludeSummary: false,
    shareIncludeThinking: true,
    shareIncludeImages: false,
    autoPrune: false,
    shareSignAlgorithm: 'none',
    shareSigningKey: '',
    shareExpiry: 'never',
    continueRefused: false,
    refusalEnabled: false,
    refusalKeywords: '',
    refusalCaseSensitive: false,
    refusalMessage: '',
    systemPrompt: null,
    promptPreset: 'deepseek',
    parseltongue: false,
    armorTier: 'off',
    armorFrameMode: 'auto',
    armorPrefill: 'auto',
    helmProfile: 'none',
    helmLevel: 'full',
    snippets: [],
    composerButtons: { ...DEFAULT_COMPOSER_BUTTONS },
    parseltongueTechnique: 'leetspeak',
    parseltongueIntensity: 'medium',
    autoTune: false,
    autoTuneStrategy: 'adaptive',
    stmModules: [],
    attachmentLimits: true,
    attachmentMaxMB: null,
    attachmentMaxCount: null,
    attachmentExts: null,
    attachmentLargeText: false,
    longTextToTxt: false,
    longTextToTxtLimit: 1000,
    attachmentLargeTextInline: false,
    siderCollapsed: false,
  })
}
