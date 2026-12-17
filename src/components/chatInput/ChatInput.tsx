import clsx from 'clsx'
import {
  autoJbBadge,
  autoJbTooltip,
  getAutoJbState,
  subscribeAutoJbState,
  type AutoJbState,
} from '../../services/chat/autoJailbreakState.js'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import {
  IconAttachmentOutline22,
  IconBookOutline16,
  IconCameraOutline22,
  IconGalleryOutline22,
  IconGlobeLanguageOutline14,
  IconPaperclipOutline16,
  IconPlusOutline18,
  IconRefreshOutline16,
  IconSendOutline16,
  IconStopFill16,
} from '../base/icons.js'
import {
  matchesRefusalKeyword,
  setAutoJailbreak,
  setSearch,
  useSettings,
} from '../../services/settings.js'
import { peekStagedReply } from '../../services/chat/stagedReply.js'
import { useIsMobile } from '../../app/viewport.js'
import { sendMessage, stopReply, useChatStore } from '../../services/chat/store.js'
import { renderMacro } from '../../services/tavern/macro.js'
import { useTavern } from '../../services/tavern/tavernStore.js'
import {
  addDraftFiles,
  EMPTY_DRAFT,
  getDraft,
  prepareDraftMessage,
  removeDraftAttachment,
  restartDraftAttachment,
  retryDraftAttachment,
  setDraftBetaPrefix,
  setDraftFimSuffix,
  setDraftText,
  syncDraftSidecars,
  useDrafts,
} from '../../services/chat/drafts.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { IconButton } from '../base/IconButton.js'
import { Tooltip } from '../base/Tooltip.js'
import { IconVoiceCall16 } from '../base/icons.js'
import { startVoiceCall } from '../../services/speech/voiceCall.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { isLocalModel } from '../../services/local/catalog.js'
import { supportsServerTools } from '../../services/api/models.js'
import { isAndroidApp } from '../../services/update.js'
import { openStats } from '../session/statsDialogState.js'
import { DragMask, useFileDrop } from './DragMask.js'
import { showToast } from '../base/toastState.js'
import { acceptFilesAttr, useUploads, waitForUploads } from '../../services/attachments.js'
import { DraftAttachments } from './DraftAttachments.js'
import { useVoiceInput } from './useVoiceInput.js'
import { VoiceButton } from './VoiceButton.js'
import { isTelegramApp } from '../../services/telegram/sdk.js'
import { hapticImpact } from '../../services/telegram/actions.js'
import { ParseltongueButton } from './ParseltonguePanel.js'
import { CustomCotButton } from './CustomCotPanel.js'
import { ModelPicker } from './ModelPicker.js'
import { RolePicker } from '../companion/RolePicker.js'
import { ModePicker } from './ModePicker.js'
import { ThinkingSlider } from './ThinkingSlider.js'
import { StagedReplyButton } from './StagedReplyPanel.js'
import { ContextRing } from './ContextRing.js'
import { Spectrum } from './Spectrum.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './ChatInput.module.css'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
export const ChatInput = memo(function ChatInput({ sessionId }: { sessionId: string | null }) {
  // 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
  return <Input key={sessionId === null ? 'new' : `session:${sessionId}`} sessionId={sessionId} />
})

const Input = ({ sessionId }: { sessionId: string | null }) => {
  const t = useTranslate()
  const draft = useDrafts((state) => state.drafts.get(sessionId) ?? EMPTY_DRAFT)
  const { text, attachments } = draft
  const betaPrefix = draft.betaPrefix ?? ''
  const fimSuffix = draft.fimSuffix ?? ''
  const setText = (value: string) => setDraftText(sessionId, value)
  // Beta 模式：未建会话时取侧栏「Beta」的待用模式，建会话后取会话上的 betaMode
  const betaMode = useChatStore((state) =>
    sessionId === null ? state.pendingBetaMode : (state.sessionCache[sessionId]?.betaMode ?? null)
  )
  const beta = betaMode !== null
  const localModel = useSettings((state) => isLocalModel(state.model))
  const draftReady = useUploads(
    (state) => prepareDraftMessage(draft, state.tasks, localModel) !== null
  )
  const streaming = useChatStore(
    (state) => sessionId !== null && Object.hasOwn(state.streaming, sessionId)
  )
  const importingHistory = useChatStore((state) => state.importingHistory)
  const isMobile = useIsMobile()
  const search = useSettings((state) => state.search)
  const model = useSettings((state) => state.model)
  const apiProvider = useSettings((state) => state.apiProvider)
  const webSearchChannel = useSettings((state) => state.webSearchChannel)
  // 联网搜索可用性（2.7.68 反馈修复）：
  // - 官方 DeepSeek 且非 V4 Pro：服务端搜索可用；
  // - 第三方自定义模型（provider='other'）：配好自定义搜索通道即可用（客户端工具代执行）；
  // - V4 Pro 无服务端搜索、第三方未配通道：置灰。
  const customSearchOn =
    apiProvider === 'other' &&
    webSearchChannel.mode === 'custom' &&
    webSearchChannel.endpoint.trim() !== ''
  const searchAvailable = supportsServerTools(model) || customSearchOn
  // 置灰时的提示文案：第三方缺通道 vs V4 Pro 缺服务端能力，分别给可操作指引
  const searchUnavailableKey =
    apiProvider === 'other' ? 'customSearchNeedsChannel' : 'serverToolsUnsupported'
  const autoJailbreak = useSettings((state) => state.autoJailbreak)
  // issue #19：输入栏按钮可见性 + 提示词片段
  const composerButtons = useSettings((state) => state.composerButtons)
  const snippets = useSettings((state) => state.snippets)
  const attachmentPoisonEnabled = useSettings((state) => state.attachmentPoison.enabled)
  const attachmentPoisonSidecar = useSettings((state) =>
    state.attachmentPoison.methods.includes('sidecar')
  )
  // 只跟随启用状态与伴随附件开关，避免在设置里每敲一个字都重传伴随附件
  const sidecarMode = `${attachmentPoisonEnabled ? 1 : 0}:${attachmentPoisonSidecar ? 1 : 0}`
  const lastSidecarMode = useRef(sidecarMode)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  // 只有安卓壳里才把回形针换成「+」拍照 / 相册 / 文件面板，桌面网页保持原样
  const androidApp = isAndroidApp()
  const [plusOpen, setPlusOpen] = useState(false)

  /** 其他提供商没有附件 / 语音链路（官方专属接口），入口直接给出可读提示 */
  const officialOnlyBlocked = () => {
    const state = useSettings.getState()
    if (state.apiProvider === 'other') {
      showToast({ key: 'apiOfficialOnly', type: 'error' })
      return true
    }
    return false
  }

  /** 选附件前先确认可用的 API Key；本地模型不需要 */
  const canPickFiles = () =>
    !officialOnlyBlocked() && (isLocalModel(useSettings.getState().model) || ensureApiKey())

  const acceptFiles = (files: File[]) => {
    // 本地模型不需要 API Key：文本附件在发送时由页面直接读取
    const needsKey = !isLocalModel(useSettings.getState().model)
    if (
      files.length === 0 ||
      useChatStore.getState().importingHistory ||
      (needsKey && officialOnlyBlocked()) ||
      (needsKey && !ensureApiKey())
    ) {
      return
    }
    // 大文本附件要读文件再拆分，所以是异步的；期间用户可以继续输入
    void addDraftFiles(sessionId, files, useSettings.getState().apiKey ?? '').then(
      (error) => {
        if (error) {
          showToast(error)
        }
      },
      () => undefined
    )
  }
  const retryFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory && ensureApiKey()) {
        retryDraftAttachment(sessionId, id, useSettings.getState().apiKey ?? '')
      }
    },
    [sessionId]
  )
  const removeFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory) {
        removeDraftAttachment(sessionId, id)
      }
    },
    [sessionId]
  )
  const dragging = useFileDrop(acceptFiles)

  /** 转写结果插入到光标处，并把光标移到插入内容之后 */
  const voice = useVoiceInput((transcript) => {
    const textarea = textareaRef.current
    const current = getDraft(sessionId).text
    const start = textarea?.selectionStart ?? current.length
    const end = textarea?.selectionEnd ?? current.length
    setText(current.slice(0, start) + transcript + current.slice(end))
    requestAnimationFrame(() => {
      textarea?.focus({ preventScroll: true })
      textarea?.setSelectionRange(start + transcript.length, start + transcript.length)
    })
  }, sessionId)

  // 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音；订阅开始事件也覆盖快速完成的导入。
  const cancelVoice = voice.cancel
  useEffect(
    () =>
      useChatStore.subscribe((state, previous) => {
        if (state.importingHistory && !previous.importingHistory) {
          cancelVoice()
        }
      }),
    [cancelVoice]
  )

  // 移动端录音时用频谱替代输入框内容
  const recording = voice.status === 'recording'

  // 附件投毒启用状态或伴随附件开关变化时：同步伴随附件，并按当前配置重新上传原附件
  useEffect(() => {
    if (lastSidecarMode.current === sidecarMode) {
      return
    }
    lastSidecarMode.current = sidecarMode
    const apiKey = useSettings.getState().apiKey ?? ''
    syncDraftSidecars(sessionId, apiKey)
    for (const attachment of getDraft(sessionId).attachments) {
      if (!attachment.generated) {
        restartDraftAttachment(sessionId, attachment.id, apiKey)
      }
    }
  }, [sessionId, sidecarMode])

  // 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
  const canSend = !importingHistory && !streaming && voice.status === 'idle' && draftReady
  // 语音通话入口（2.7.68 移植 DeepChat）：设置开启 + 空闲 + 输入框干净时替换发送键位置；
  // 有草稿/附件时不出现，避免误触把想打的字吞进通话
  const voiceCallEnabled = useSettings((state) => state.voiceCallEnabled)
  const showVoiceCall =
    voiceCallEnabled &&
    !streaming &&
    !importingHistory &&
    voice.status === 'idle' &&
    text.trim() === '' &&
    attachments.length === 0

  const send = () => {
    if (useChatStore.getState().importingHistory || voice.status !== 'idle') {
      return
    }
    // 2.7.59 长文本自动转 .txt 附件：正文达阈值先转成附件（完整走投毒 / 大文本拆分 / 上传管线），
    // 上传收敛后自动发送；本地关键词拒答命中时不转换，保持原有拦截语义。
    const draftNow = getDraft(sessionId)
    const settingsNow = useSettings.getState()
    const body = draftNow.text.trim()
    if (
      settingsNow.longTextToTxt &&
      body.length >= settingsNow.longTextToTxtLimit &&
      !matchesRefusalKeyword(body) &&
      !peekStagedReply(sessionId)
    ) {
      void convertLongTextAndSend(body)
      return
    }
    if (!prepareDraftMessage(draftNow, useUploads.getState().tasks, localModel)) {
      return
    }
    // 文本与上传完成态由提交动作读取最新快照，不使用上一次渲染的草稿。
    // 关键词拒答与本地模型（WebLLM / MLC-LLM）都在本地或自建服务上生成，不需要 API Key。
    const needsApiKey =
      !peekStagedReply(sessionId) &&
      !matchesRefusalKeyword(text) &&
      !isLocalModel(useSettings.getState().model)
    if ((needsApiKey && !ensureApiKey()) || !sendMessage(sessionId)) {
      return
    }
    // 2.7.56 TMA：发送成功给一次中等触感（非容器内静默）
    hapticImpact('medium')
    stopReadAloud()
    if (isMobile) {
      textareaRef.current?.blur()
    } else {
      textareaRef.current?.focus()
    }
  }

  /** 长文本 → .txt 附件 → 等上传 → 发送；失败/超时时附件留在草稿可手动重试 */
  const convertLongTextAndSend = async (body: string) => {
    const settingsState = useSettings.getState()
    const local = isLocalModel(settingsState.model)
    if (!local && !ensureApiKey()) {
      return
    }
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
    const file = new File([body], `long-text-${stamp}.txt`, { type: 'text/plain' })
    const before = new Set(getDraft(sessionId).attachments.map((attachment) => attachment.id))
    const error = await addDraftFiles(sessionId, [file], settingsState.apiKey ?? '')
    if (error) {
      showToast(error)
      return
    }
    setDraftText(sessionId, '')
    const added = getDraft(sessionId).attachments.filter(
      (attachment) => !before.has(attachment.id) && !attachment.inline
    )
    const result = local ? 'done' : await waitForUploads(added.map((attachment) => attachment.id))
    if (result !== 'done') {
      showToast({
        key: result === 'timeout' ? 'longTextToTxtTimeout' : 'longTextToTxtFailed',
        type: 'error',
      })
      return
    }
    if (!sendMessage(sessionId)) {
      showToast({ key: 'longTextToTxtBlocked', type: 'error' })
      return
    }
    hapticImpact('medium')
    stopReadAloud()
  }

  // 酒馆快捷回复（2.7.45 深度移植）：点击按当前角色卡 / 用户名渲染宏后作为用户消息发送
  const tavernMeta = useChatStore((state) =>
    sessionId === null ? undefined : state.sessionCache[sessionId]?.tavern
  )
  const tavernCards = useTavern((state) => state.cards)
  const tavernUserName = useTavern((state) => state.userName)
  const quickReplies = tavernMeta?.quickReplies ?? []
  const sendQuickReply = (rawText: string) => {
    if (!canSend) {
      return
    }
    const ids = tavernMeta?.cardIds?.length ? tavernMeta.cardIds : [tavernMeta?.cardId ?? '']
    const charName =
      ids
        .map((cardId) => tavernCards.find((card) => card.id === cardId)?.name)
        .filter((name): name is string => Boolean(name))
        .join('、') || 'Char'
    setText(renderMacro(rawText, { charName, userName: tavernUserName || 'User' }))
    send()
  }

  /*
   * 思维链 / 智能搜索 / 深度思考三个开关。
   * 桌面端接在模式胶囊后面（同一排），手机端放进 .advanced 单独一排并显示文字标签，
   * 这样窄屏也能一眼看到功能名，而不是只看到一个无文字的圆图标。
   */
  // 2.7.52 helm-d 融合：自动越狱恢复态角标（phase/attempt），null 时零渲染
  const [autoJbState, setAutoJbStateLocal] = useState<AutoJbState>(() =>
    sessionId === null ? null : getAutoJbState(sessionId)
  )
  useEffect(() => {
    if (sessionId === null) {
      setAutoJbStateLocal(null)
      return
    }
    setAutoJbStateLocal(getAutoJbState(sessionId))
    return subscribeAutoJbState(sessionId, setAutoJbStateLocal)
  }, [sessionId])
  const jailbreakBadge = autoJbBadge(autoJbState)
  // issue #19：把片段文本追加到当前草稿（不自动发送），并把光标移到末尾
  const insertSnippet = (snippetText: string) => {
    const current = text
    const sep = current === '' || /\s$/.test(current) ? '' : ' '
    setText(current + sep + snippetText)
    window.requestAnimationFrame(() => {
      const el = textareaRef.current
      if (el) {
        el.focus({ preventScroll: true })
        el.setSelectionRange(el.value.length, el.value.length)
      }
    })
  }

  const jailbreakToggle = composerButtons.autoJailbreak ? (
    <Tooltip content={autoJbTooltip(autoJbState) ?? t('autoJailbreakTooltip')}>
      <button
        type="button"
        className={clsx(styles.toggle, styles.wideToggle, autoJailbreak && styles.selected)}
        aria-label={t('autoJailbreak')}
        aria-pressed={autoJailbreak}
        onClick={() => setAutoJailbreak(!autoJailbreak)}
      >
        <IconRefreshOutline16 />
        <span className={styles.toggleLabel}>{t('autoJailbreak')}</span>
        {jailbreakBadge ? (
          <span
            data-autojb-badge
            style={{
              marginLeft: 4,
              padding: '1px 6px',
              borderRadius: 8,
              fontSize: 11,
              background: 'rgb(255 122 61 / 18%)',
              color: '#ff7a3d',
              whiteSpace: 'nowrap',
            }}
          >
            {jailbreakBadge}
          </span>
        ) : null}
      </button>
    </Tooltip>
  ) : null

  const parseltongueToggle = composerButtons.perturb ? (
    <Tooltip content={t('parseltongueToggleTooltip')}>
      <ParseltongueButton
        text={text}
        triggerClassName={clsx(styles.toggle, styles.wideToggle)}
        selectedClassName={styles.selected}
        labelClassName={styles.toggleLabel}
      />
    </Tooltip>
  ) : null

  const advanced = (
    <>
      {composerButtons.cot ? (
        <CustomCotButton
          triggerClassName={styles.toggle}
          selectedClassName={styles.selected}
          labelClassName={styles.toggleLabel}
        />
      ) : null}
      {composerButtons.snippets && snippets.length > 0 ? (
        // 图标 + 文案是展示层，原生 select 铺满整颗芯片保证可点与无障碍语义
        <label className={clsx(styles.toggle, styles.snippetChip)}>
          <IconBookOutline16 />
          <span className={styles.toggleLabel}>{t('chatSnippets')}</span>
          <select
            className={styles.snippetNative}
            aria-label={t('chatSnippetPicker')}
            value=""
            onChange={(event) => {
              const snippet = snippets.find((item) => item.id === event.target.value)
              if (snippet) {
                insertSnippet(snippet.text)
              }
              event.currentTarget.value = ''
            }}
          >
            <option value="" disabled>
              {t('chatSnippets')}
            </option>
            {snippets.map((snippet) => (
              <option key={snippet.id} value={snippet.id}>
                {snippet.label.trim() === '' ? t('chatSnippetUntitled') : snippet.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {composerButtons.search ? (
        <Tooltip
          content={searchAvailable ? t('deactivatedSearchTooltip') : t(searchUnavailableKey)}
        >
          <button
            type="button"
            className={clsx(
              styles.toggle,
              search && searchAvailable && styles.selected,
              !searchAvailable && styles.unavailable
            )}
            aria-label={t('search')}
            aria-pressed={search && searchAvailable}
            data-unavailable={!searchAvailable || undefined}
            onClick={() => {
              if (!searchAvailable) {
                showToast({ key: searchUnavailableKey })
                return
              }
              setSearch(!search)
            }}
          >
            <IconGlobeLanguageOutline14 />
            <span className={styles.toggleLabel}>{t('search')}</span>
          </button>
        </Tooltip>
      ) : null}
      {composerButtons.deepThink ? <ThinkingSlider /> : null}
      {composerButtons.presetReply ? (
        <StagedReplyButton
          sessionId={sessionId}
          triggerClassName={styles.toggle}
          selectedClassName={styles.selected}
          labelClassName={styles.toggleLabel}
        />
      ) : null}
    </>
  )

  // issue #19 后续（ApofisDark）：工具 chip 全部合入同一个 flex-wrap 流后，
  // 分隔线只在右侧确实还有可见 chip 时才渲染，避免隐藏全部按钮后
  // 模型选择器后面孤零零挂着一根竖线。
  const hasAdvancedChips =
    composerButtons.cot ||
    composerButtons.search ||
    composerButtons.deepThink ||
    composerButtons.presetReply ||
    (composerButtons.snippets && snippets.length > 0)
  const dividerVisible =
    betaMode === 'prefix' ||
    (!beta &&
      (composerButtons.autoJailbreak ||
        composerButtons.perturb ||
        composerButtons.mode ||
        hasAdvancedChips))
  // 手机端第二排（自动越狱/扰动/带标签开关）：整排都隐藏时不再渲染空行，省一截纵向空间
  const mobileSecondRow =
    !beta && (composerButtons.autoJailbreak || composerButtons.perturb || hasAdvancedChips)

  return (
    <div
      className={clsx(styles.wrapper, sessionId === null ? styles.home : styles.session)}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          textareaRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      {beta ? null : (
        <DraftAttachments items={attachments} onRetry={retryFile} onRemove={removeFile} />
      )}
      {!beta && quickReplies.length && !streaming ? (
        <div className={styles.quickReplies}>
          {quickReplies.map((quick) => (
            <button
              key={quick.id}
              type="button"
              className={styles.quickReply}
              disabled={!canSend}
              onClick={() => sendQuickReply(quick.text)}
            >
              {quick.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className={styles.textareaWrapper}>
        <textarea
          ref={textareaRef}
          className={clsx(styles.textarea, recording && isMobile && styles.textareaHidden)}
          placeholder={
            betaMode === 'fim' ? t('betaFimPromptPlaceholder') : t('chatInputPlaceholderChat')
          }
          rows={2}
          // 移动端不自动聚焦，避免一打开就弹出键盘
          autoFocus={!isMobile}
          disabled={importingHistory}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onMouseDown={(event) => {
            // 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。
            if (isMobile && event.button === 0 && document.activeElement !== event.currentTarget) {
              event.preventDefault()
              event.currentTarget.focus({ preventScroll: true })
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files)
            if (files.length > 0) {
              event.preventDefault()
              if (beta) {
                showToast({ key: 'betaNoAttachments', type: 'error' })
                return
              }
              acceptFiles(files)
            }
          }}
        />
        {recording && isMobile ? <Spectrum getAnalyser={voice.getAnalyser} /> : null}
        <div className={styles.mirror} aria-hidden>
          {`${text}\n`}
        </div>
      </div>
      {betaMode === 'prefix' ? (
        <div className={styles.betaRow}>
          <span className={styles.betaLabel}>{t('betaPrefixLabel')}</span>
          <input
            className={styles.betaInput}
            aria-label={t('betaPrefixLabel')}
            placeholder={t('betaPrefixPlaceholder')}
            value={betaPrefix}
            spellCheck={false}
            onChange={(event) => setDraftBetaPrefix(sessionId, event.target.value)}
          />
          {betaPrefix.trim() !== '' ? (
            <span className={styles.betaHint}>{t('betaPrefixNoThinkingHint')}</span>
          ) : null}
        </div>
      ) : null}
      {betaMode === 'fim' ? (
        <div className={styles.betaRow}>
          <span className={styles.betaLabel}>{t('betaSuffixLabel')}</span>
          <textarea
            className={clsx(styles.betaInput, styles.betaTextarea)}
            rows={2}
            aria-label={t('betaSuffixLabel')}
            placeholder={t('betaSuffixPlaceholder')}
            value={fimSuffix}
            spellCheck={false}
            onChange={(event) => setDraftFimSuffix(sessionId, event.target.value)}
          />
        </div>
      ) : null}
      <div className={styles.functionRow}>
        {/*
          issue #19 后续：桌面端不再有「强制换行」的第二排——模型 / 角色 / 越狱 / 扰动 /
          模式 / 思维链 / 智能搜索 / 深度思考 / 预设回答 / 片段全部流进同一个
          flex-wrap 容器，隐藏用不到的按钮时工具条自动收拢成更少的行。
          手机端仍是滚动第一排（模型 / 模式）+ 带文字标签的第二排；
          第二排整体隐藏时直接不渲染（见 mobileSecondRow）。
        */}
        <div className={styles.toggles}>
          {betaMode ? (
            <span className={styles.betaBadge}>
              {t(betaMode === 'fim' ? 'betaModeFimBadge' : 'betaModePrefixBadge')}
            </span>
          ) : null}
          <ModelPicker />
          {beta ? null : <RolePicker sessionId={sessionId} />}
          {dividerVisible ? <span className={styles.toolbarDivider} aria-hidden /> : null}
          {isMobile || beta ? null : (
            <>
              {jailbreakToggle}
              {parseltongueToggle}
            </>
          )}
          {/* 前缀续写支持深度思考（官方 Chat Completions），FIM 无思考参数 */}
          {betaMode === 'prefix' ? <ThinkingSlider /> : null}
          {beta || !composerButtons.mode ? null : (
            <ModePicker
              triggerClassName={styles.toggle}
              selectedClassName={styles.selected}
              labelClassName={styles.toggleLabel}
            />
          )}
          {isMobile || beta ? null : advanced}
        </div>
        {isMobile && mobileSecondRow ? (
          <div className={styles.advanced}>
            {jailbreakToggle}
            {parseltongueToggle}
            {advanced}
          </div>
        ) : null}
        <div className={styles.right}>
          <ContextRing sessionId={sessionId} streaming={streaming} onOpen={openStats} />
          {isTelegramApp() ? null : (
          <VoiceButton
            status={voice.status}
            disabled={!voice.available}
            seconds={voice.seconds}
            onClick={() => {
              if (voice.status === 'idle' && officialOnlyBlocked()) {
                return
              }
              if (
                voice.status !== 'idle' ||
                (!useChatStore.getState().importingHistory && ensureApiKey())
              ) {
                void voice.toggle()
              }
            }}
          />
          )}
          {beta ? null : androidApp ? (
            <Tooltip content={t('chatInputMoreActions')}>
              <button
                type="button"
                className={clsx(styles.plusButton, plusOpen && styles.plusOpen)}
                aria-label={t('chatInputMoreActions')}
                aria-expanded={plusOpen}
                disabled={importingHistory}
                onClick={() => setPlusOpen((value) => !value)}
              >
                <span className={styles.plusIcon}>
                  <IconPlusOutline18 />
                </span>
              </button>
            </Tooltip>
          ) : (
            <IconButton
              size="m"
              tone="primary"
              icon={<IconPaperclipOutline16 />}
              tooltip={t('uploadFile')}
              disabled={importingHistory}
              onClick={() => canPickFiles() && fileInputRef.current?.click()}
            />
          )}
          {androidApp ? (
            <>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(event) => {
                  acceptFiles(Array.from(event.target.files ?? []))
                  event.target.value = ''
                  setPlusOpen(false)
                }}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                  acceptFiles(Array.from(event.target.files ?? []))
                  event.target.value = ''
                  setPlusOpen(false)
                }}
              />
            </>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={acceptFilesAttr()}
            onChange={(event) => {
              acceptFiles(Array.from(event.target.files ?? []))
              event.target.value = ''
              setPlusOpen(false)
            }}
          />
          {streaming && sessionId ? (
            <button
              type="button"
              className={styles.sendButton}
              aria-label={t('chatInputStopButtonTooltip')}
              onClick={() => {
                stopReadAloud()
                stopReply(sessionId)
              }}
            >
              <IconStopFill16 />
            </button>
          ) : showVoiceCall ? (
            <Tooltip
              content={voice.available ? t('voiceCallStart') : t('voiceInputRequiresHttps')}
            >
              <button
                type="button"
                className={clsx(styles.sendButton, !voice.available && styles.disabled)}
                aria-label={t('voiceCallStart')}
                aria-disabled={!voice.available}
                onClick={() => {
                  if (voice.available && ensureApiKey()) {
                    startVoiceCall(sessionId)
                  }
                }}
              >
                <IconVoiceCall16 />
              </button>
            </Tooltip>
          ) : (
            <button
              type="button"
              className={clsx(styles.sendButton, !canSend && styles.disabled)}
              aria-label={t('send')}
              aria-disabled={!canSend}
              onClick={send}
            >
              <IconSendOutline16 />
            </button>
          )}
        </div>
      </div>
      {androidApp ? (
        <div
          className={clsx(styles.moreTray, plusOpen && styles.moreTrayOpen)}
          aria-hidden={!plusOpen}
        >
          <div className={styles.moreTrayInner}>
            <div className={styles.moreGrid}>
              <button
                type="button"
                className={styles.moreCard}
                tabIndex={plusOpen ? 0 : -1}
                disabled={importingHistory}
                onClick={() => canPickFiles() && cameraInputRef.current?.click()}
              >
                <IconCameraOutline22 />
                <span>{t('chatInputTakePhoto')}</span>
              </button>
              <button
                type="button"
                className={styles.moreCard}
                tabIndex={plusOpen ? 0 : -1}
                disabled={importingHistory}
                onClick={() => canPickFiles() && galleryInputRef.current?.click()}
              >
                <IconGalleryOutline22 />
                <span>{t('chatInputPhotoLibrary')}</span>
              </button>
              <button
                type="button"
                className={styles.moreCard}
                tabIndex={plusOpen ? 0 : -1}
                disabled={importingHistory}
                onClick={() => canPickFiles() && fileInputRef.current?.click()}
              >
                <IconAttachmentOutline22 />
                <span>{t('chatInputPickFiles')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {dragging ? <DragMask /> : null}
    </div>
  )
}
