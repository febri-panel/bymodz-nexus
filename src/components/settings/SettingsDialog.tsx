import { placeTW } from '../../i18n/placesTW.js'
import clsx from 'clsx'
import { useEffect, useRef, useState, useMemo, type ReactNode } from 'react'
import {
  IconBranchOutline16,
  IconBrowseOutline16,
  IconChevronRightOutline14,
  IconCustomCotOutline16,
  IconDarkOutline16,
  IconDataOutline16,
  IconDownloadOutline16,
  IconEditOutline16,
  IconFollowsystemOutline16,
  IconLightOutline16,
  IconLinkOutline16,
  IconPaperclipOutline16,
  IconRefreshOutline16,
  IconSearchWarningOutline16,
  IconChartOutline16,
  IconChipOutline16,
  IconTavernOutline16,
  IconRobotOutline16,
  IconWalletOutline16,
  IconBackOutline20,
  IconSettingsOutline16,
  IconTerminalOutline16,
  IconTelemetryOutline16,
  IconThinkOutline16,
  IconTrashOutline16,
  IconUploadOutline14,
} from '../base/icons.js'
import {
  BackupError,
  clearHistory,
  exportHistory,
  importHistory,
  mergeHistory,
  type ImportProgress,
} from '../../services/chat/backup.js'
import {
  defaultImportOptions,
  toImportOptions,
  type ImportOptionState,
} from './importOptions.js'
import {
  auditStorageDomains,
  repairStorageDomains,
  auditZipFile,
  repairZipFile,
  type DomainReport,
  type DomainAudit,
  type ZipAudit,
} from '../../services/storageAudit.js'
import { formatBytes } from '../../services/unkernel/files.js'
import { useIsMobile } from '../../app/viewport.js'
import { modelLabel } from '../../services/api/models.js'
import { MemorySettings } from './MemorySettings.js'
import { ServiceChannelsSetting, VoiceCallSetting } from './ChannelSettings.js'
import { SearchPoisonSettings } from './SearchPoisonSettings.js'
import { AttachmentPoisonSettings } from './AttachmentPoisonSettings.js'
import { LARGE_TEXT_TOKEN_LIMIT } from '../../services/attachmentLargeText.js'
import { archiveAllSessions, useChatStore } from '../../services/chat/store.js'
import {
  regionCodes,
  getRegionName,
  provinces,
  specialPlaces,
  specialPlaceName,
  type SpecialPlace,
} from '../../services/location.js'
import {
  isChineseBrowser,
  CUSTOM_COT_MAX_CHARS,
  setApiKeyStorage,
  setAttachmentExts,
  setAutoJailbreak,
  setAttachmentLargeText,
  setLongTextToTxt,
  setLongTextToTxtLimit,
  setAttachmentLargeTextInline,
  setAttachmentLimits,
  setAttachmentMaxCount,
  setAttachmentMaxMB,
  setAutoCompress,
  setAutoPrune,
  setAutoTune,
  setCompressThreshold,
  setCompressSummaryStyle,
  setConversationFollowingTitles,
  setAutoTuneStrategy,
  setCustomCot,
  setCustomCotAutoCollapse,
  setCustomCotEnabled,
  setInjectPromptEveryTurn,
  setPersonaReinjectTurns,
  setContinueRefused,
  setRefusalCaseSensitive,
  setRefusalEnabled,
  setRefusalKeywords,
  setRefusalMessage,
  setDailyCostLimit,
  setDailyLimitEnabled,
  setDailyTokenLimit,
  setParseltongue,
  setParseltongueIntensity,
  setArmorTier,
  setArmorFrameMode,
  setArmorPrefill,
  setHelmProfile,
  setParseltongueTechnique,
  setPromptPreset,
  setStmModules,
  setStreamOutput,
  setThinkingAsBody,
  setThinkingAutoCollapse,
  setCollapseThinking,
  setTranslateJailbreakZh,
  setKeepReplyContent,
  setLocale,
  setLocation,
  setMaxTokens,
  setSkipSafetyCheck,
  setReminderForgeryEnabled,
  setReminderForgeryDate,
  setReminderForgeryLocation,
  setReminderForgeryLanguage,
  setReminderForgeryPlatform,
  resetReminderForgery,
  setSafetyCheckLevel,
  setStripApiReferrer,
  setDeleteCloudAttachments,
  setShareBackend,
  setShareSiteBase,
  setSharePasteEndpoint,
  setShareEncryption,
  setShareBurnAfterRead,
  setShareExpiry,
  setShareIncludeSummary,
  setShareIncludeThinking,
  setShareIncludeImages,
  setShareSignAlgorithm,
  setShareSigningKey,
  setShareShortlinkEndpoint,
  setSharePasteService,
  setShareEnclosedEndpoint,
  setShareGistToken,
  setSystemPrompt,
  setTemperature,
  setThemePreference,
  setTopP,
  setFrequencyPenalty,
  setPresencePenalty,
  setOutputRegexes,
  setTtsVoice,
  setUnrestricted,
  setSnippets,
  setComposerButton,
  COMPOSER_BUTTON_IDS,
  SNIPPET_LIMITS,
  useSettings,
  type ReminderPlatform,
  type SafetyCheckLevel,
  type ShareBackend,
  type ThemePreference,
  type PromptSnippet,
  type ComposerButtonId,
} from '../../services/settings.js'
import { FORGERY_LANGUAGES, createLatestReminder } from '../../services/chat/latestReminder.js'
import type { ShareEncryptionChoice } from '../../services/share/crypto.js'
import {
  SHARE_SIGN_ALGORITHMS,
  generateSigningKey,
  isExperimentalSign,
  keyFingerprint,
  parseSigningKey,
  type ShareSignAlgorithm,
} from '../../services/share/pqc.js'
import { SHARE_SIGN_LABELS } from '../share/labels.js'
import type { ShareExpiry } from '../../services/share/expiry.js'
import type { PasteServiceId } from '../../services/share/paste.js'
import { SHARE_ENCRYPTION_LABELS } from '../share/labels.js'
import { SignatureIdentity } from '../share/SignatureIdentity.js'
import {
  resetDailyUsage,
  syncDailyUsageDate,
  useDailyUsage,
} from '../../services/chat/dailyUsage.js'
import { formatMoney, formatTokens } from '../../services/chat/sessionStats.js'
import type { AutoTuneStrategy } from '../../services/unrestricted/autotune.js'
import type { ObfuscationTechnique } from '../../services/unrestricted/parseltongue.js'
import type { PromptPreset } from '../../services/unrestricted/prompts.js'
import { ARMOR_PREVIEW_CHARS } from '../../services/armor/assemble.js'
import { clearArmorMemory, loadArmorMemory } from '../../services/armor/memory.js'
import { ensureRoom, mcpEndpointUrl, mcpStaticToken, resetRoom, setMcpBridge, useMcpBridge } from '../../services/mcpBridge/store.js'
import { stopBridge, syncBridge } from '../../services/mcpBridge/executor.js'
import { copyText } from '../../utils/clipboard.js'
import { useFeedback } from '../../services/chat/feedbackStore.js'
import { composeSystemPrompt } from '../../services/chat/systemPrompt.js'
import { formatCustomCotContext } from '../../services/chat/customCot.js'
import { DEFAULT_CUSTOM_COT } from '../../services/chat/defaultCot.js'
import {
  translate,
  useTranslate,
  type TranslationKey,
  type TranslationMessage,
} from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import { Switch } from '../base/Switch.js'
import { showToast } from '../base/toastState.js'
import { ParamControl } from './ParamControls.js'
import { createId } from '../../utils/id.js'
import type { OutputRegexRule } from '../../services/chat/outputRegex.js'
import { StatsSettings } from './StatsSettings.js'
import { AgentToolsSetting } from './AgentToolsSetting.js'
import { TavernSettings } from './TavernSettings.js'
import { WorkspaceSetting } from './WorkspaceSetting.js'
import { UpdateCard } from './UpdateCard.js'
import { NanoVMConsole } from '../nanovm/NanoVMConsole.js'
import { exportSnapshot, importSnapshot } from '../../services/snapshot.js'
import { TgVmNotice } from '../telegram/TgBits.js'
import { isTelegramApp } from '../../services/telegram/sdk.js'
import { addToHomeScreen, hapticImpact, saveFileViaTelegram } from '../../services/telegram/actions.js'
import { WebVMConsole } from '../webvm/WebVMConsole.js'
import { UnkernelConsole } from '../unkernel/UnkernelConsole.js'
import { LocalModelSettings } from '../local/LocalModelSettings.js'
import { RolesSettings } from './RolesSettings.js'
import { AccountSettings } from './AccountSettings.js'
import { ProfileCard } from './ProfileCard.js'
import { PromptPresetBar } from './PromptPresetBar.js'
import { StagedReplySetting } from './StagedReplySetting.js'
import {
  ensurePromptPresetsMigrated,
  updatePresetContent,
  usePromptPresets,
} from '../../services/promptPresets.js'
import { resetAllSettings } from '../../services/resetAll.js'
import paramStyles from './ParamControls.module.css'
import { ApiKeyField, useApiKeyEditor } from './ApiKeyField.js'
import {
  closeSettings,
  setSettingsSection,
  useSettingsDialog,
  type SettingsSection,
} from './settingsDialogState.js'
import styles from './Settings.module.css'

/**
 * 设置弹窗：分「通用设置」（主题、语言、朗读音色、位置）与「数据管理」（API Key、导入、导出、删除）。
 * 桌面端为居中弹窗、左侧导航；移动端为底部弹层、导航横排在内容上方
 */
export const SettingsDialog = () => {
  const open = useSettingsDialog((state) => state.open)
  return open ? <SettingsContent /> : null
}

const sections: { value: SettingsSection; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'general',
    label: 'settingDialogAsideGeneralOptionLabel',
    icon: <IconSettingsOutline16 />,
  },
  { value: 'model', label: 'settingDialogAsideModelOptionLabel', icon: <IconThinkOutline16 /> },
  { value: 'roles', label: 'settingDialogAsideRolesOptionLabel', icon: <IconRobotOutline16 /> },
  {
    value: 'local',
    label: 'settingDialogAsideLocalOptionLabel',
    icon: <IconChipOutline16 />,
  },
  { value: 'prompt', label: 'settingDialogAsidePromptOptionLabel', icon: <IconEditOutline16 /> },
  { value: 'cot', label: 'settingDialogAsideCotOptionLabel', icon: <IconCustomCotOutline16 /> },
  {
    value: 'poison',
    label: 'settingDialogAsidePoisonOptionLabel',
    icon: <IconSearchWarningOutline16 />,
  },
  {
    value: 'memory',
    label: 'settingDialogAsideMemoryOptionLabel',
    icon: <IconBranchOutline16 />,
  },
  {
    value: 'attachments',
    label: 'settingDialogAsideAttachmentsOptionLabel',
    icon: <IconPaperclipOutline16 />,
  },
  {
    value: 'agentTools',
    label: 'settingDialogAsideAgentToolsOptionLabel',
    icon: <IconRobotOutline16 />,
  },
  {
    value: 'workspace',
    label: 'settingDialogAsideWorkspaceOptionLabel',
    icon: <IconBrowseOutline16 />,
  },
  {
    value: 'nanovm',
    label: 'settingDialogAsideNanoVMOptionLabel',
    icon: <IconTerminalOutline16 />,
  },
  {
    value: 'unkernel',
    label: 'settingDialogAsideUnkernelOptionLabel',
    icon: <IconChipOutline16 />,
  },
  {
    value: 'tavern',
    label: 'settingDialogAsideTavernOptionLabel',
    icon: <IconTavernOutline16 />,
  },
  { value: 'stats', label: 'settingDialogAsideStatsOptionLabel', icon: <IconChartOutline16 /> },
  {
    value: 'telemetry',
    label: 'settingDialogAsideTelemetryOptionLabel',
    icon: <IconTelemetryOutline16 />,
  },
  {
    value: 'account',
    label: 'settingDialogAsideAccountOptionLabel',
    icon: <IconWalletOutline16 />,
  },
  { value: 'data', label: 'settingDialogAsideDataOptionLabel', icon: <IconDataOutline16 /> },
  { value: 'about', label: 'settingDialogAsideAboutOptionLabel', icon: <IconLinkOutline16 /> },
  {
    value: 'changelog',
    label: 'settingDialogAsideChangelogOptionLabel',
    icon: <IconRefreshOutline16 />,
  },
]

/** 手机端一级设置页：fakeseek 同款分组卡片列表，点行进二级页，标题栏左侧圆形返回钮 */
const homeGroups: {
  label: TranslationKey
  items: { value: SettingsSection; summary?: 'theme' | 'model' }[]
}[] = [
  {
    label: 'settingsGroupApp',
    items: [
      { value: 'general', summary: 'theme' },
      { value: 'model', summary: 'model' },
      { value: 'roles' },
      { value: 'cot' },
      { value: 'local' },
    ],
  },
  {
    label: 'settingsGroupPrivacy',
    items: [
      { value: 'prompt' },
      { value: 'poison' },
      { value: 'attachments' },
      { value: 'memory' },
      { value: 'telemetry' },
    ],
  },
  {
    label: 'settingsGroupTools',
    items: [
      { value: 'agentTools' },
      { value: 'workspace' },
      { value: 'nanovm' },
      { value: 'unkernel' },
      { value: 'tavern' },
    ],
  },
  {
    label: 'settingsGroupAccount',
    items: [{ value: 'account' }, { value: 'stats' }, { value: 'data' }],
  },
  {
    label: 'settingsGroupAbout',
    items: [{ value: 'about' }, { value: 'changelog' }],
  },
]

const SettingsHome = ({
  themeLabel,
  modelLabel: modelText,
}: {
  themeLabel: string
  modelLabel: string
}) => {
  const t = useTranslate()
  return (
    <div className={styles.settingsHome}>
      {homeGroups.map((group) => (
        <div key={group.label} className={styles.settingsGroup}>
          <div className={styles.groupLabel}>{t(group.label)}</div>
          <div className={styles.settingsCard}>
            {group.items.map((item) => {
              const meta = sections.find((section) => section.value === item.value)
              if (!meta) {
                return null
              }
              return (
                <button
                  key={item.value}
                  type="button"
                  className={styles.navRow}
                  onClick={() => setSettingsSection(item.value)}
                >
                  <span className={styles.navRowIcon}>{meta.icon}</span>
                  <span className={styles.navRowLabel}>{t(meta.label)}</span>
                  {item.summary === 'theme' ? (
                    <span className={styles.navRowValue}>{themeLabel}</span>
                  ) : item.summary === 'model' ? (
                    <span className={styles.navRowValue}>{modelText}</span>
                  ) : null}
                  <span className={styles.navRowChevron}>
                    <IconChevronRightOutline14 />
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

const SettingsContent = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  // 打开时按调用方指定的分组选中，之后在弹窗内切换
  const section = useSettingsDialog((state) => state.section)
  const themePreference = useSettings((state) => state.themePreference)
  const modelForHome = useSettings((state) => state.model)
  // 手机端二级设置：home 是一级分组列表；桌面端没有 home，等同「通用设置」
  const effectiveSection = !isMobile && section === 'home' ? 'general' : section
  // 旧的自定义提示词 / 思维链各收进一个预设，之后可以克隆多套
  useEffect(() => {
    ensurePromptPresetsMigrated()
  }, [])
  const navigationRef = useRef<HTMLDivElement>(null)
  // issue #20：数据页「导入全部数据」快捷入口——直接喂给全量快照导入器
  const snapshotImportRef = useRef<HTMLInputElement>(null)
  const [snapshotImportBusy, setSnapshotImportBusy] = useState(false)
  const [snapshotImportError, setSnapshotImportError] = useState('')
  // 手机端导航横向滚动：打开较后的分组时把选中项滚到可视区域
  useEffect(() => {
    navigationRef.current
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [effectiveSection])
  // 切换分组不丢失正在输入的 API Key 与导入状态
  const apiKeyEditor = useApiKeyEditor()
  const historyImport = useHistoryImport('replace')
  const historyMerge = useHistoryImport('merge')
  const historyDelete = useHistoryDelete()
  const unarchivedCount = useChatStore((state) =>
    state.sessions.reduce((count, session) => (session.archived ? count : count + 1), 0)
  )
  const [archiveAllOpen, setArchiveAllOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  // 手机端退出设置先播一段收场动画再真正关闭
  const [closing, setClosing] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const previousSectionRef = useRef(section)

  useEffect(() => {
    const el = contentRef.current
    const previous = previousSectionRef.current
    previousSectionRef.current = section
    if (!el || previous === section) {
      return
    }
    // 两级动画只属于手机端：桌面端是侧栏标签直达，滑入效果反而像文字漂移
    if (!isMobile) {
      return
    }
    // 一级→二级从右侧滑入，二级→一级从左侧滑入，二级横切淡入
    const direction = section === 'home' ? 'back' : previous === 'home' ? 'forward' : 'swap'
    el.setAttribute('data-anim', direction)
    const timer = window.setTimeout(() => el.removeAttribute('data-anim'), 240)
    return () => window.clearTimeout(timer)
  }, [section, isMobile])

  const renderSectionBody = (value: SettingsSection) => {
    if (value === 'general') {
      return (
        <>
          <ProfileCard />
          <ThemeSetting />
          <LocaleSetting />
          <TtsVoiceSetting />
          <VoiceCallSetting />
          <LocationSetting />
          <ConversationFollowingTitleSetting />
          <ReplyDisplaySetting />
          <DailyUsageSetting />
          <ComposerSetting />
        </>
      )
    }
    if (value === 'model') {
      return (
        <>
          <ModelSettings />
          <ServiceChannelsSetting />
        </>
      )
    }
    if (value === 'roles') {
      return <RolesSettings />
    }
    if (value === 'local') {
      return <LocalModelSettings />
    }
    if (value === 'prompt') {
      return <UnrestrictedSetting />
    }
    if (value === 'cot') {
      return <CustomCotSetting />
    }
    if (value === 'poison') {
      return <SearchPoisonSettings />
    }
    if (value === 'memory') {
      return <MemorySettings />
    }
    if (value === 'attachments') {
      return <AttachmentsSetting />
    }
    if (value === 'agentTools') {
      return <AgentToolsSetting />
    }
    if (value === 'workspace') {
      return <WorkspaceSetting />
    }
    if (value === 'nanovm') {
      return (
        <>
          <NanoVMConsole />
          {isTelegramApp() ? <TgVmNotice vm="webvm" /> : <WebVMConsole />}
        </>
      )
    }
    if (value === 'unkernel') {
      return isTelegramApp() ? <TgVmNotice vm="unkernel" /> : <UnkernelConsole />
    }
    if (value === 'tavern') {
      return <TavernSettings />
    }
    if (value === 'stats') {
      return <StatsSettings />
    }
    if (value === 'telemetry') {
      return <TelemetrySettings />
    }
    if (value === 'account') {
      return <AccountSettings editor={apiKeyEditor} />
    }
    if (value === 'about') {
      return <AboutSetting />
    }
    if (value === 'changelog') {
      return <ChangelogSetting />
    }
    return (
      <>

              <ApiKeyField editor={apiKeyEditor} />
              <GeminiConnectorSection />
              {isTelegramApp() ? (
                <SettingCell
                  label={t('tgAddToHomeScreen')}
                  status={null}
                  action={
                    <Button
                      variant="outlined"
                      size="m"
                      className={styles.cellButton}
                      onClick={() => {
                        hapticImpact('light')
                        addToHomeScreen()
                      }}
                    >
                      {t('tgAddToHomeScreen')}
                    </Button>
                  }
                />
              ) : null}
              <ApiKeyGuide />
              <ApiKeyStorageSetting />
              <ImportHistory mode="merge" historyImport={historyMerge} disabled={historyBusy} />
              <ImportHistory mode="replace" historyImport={historyImport} disabled={historyBusy} />
              <ExportHistory disabled={historyBusy} />
              <BackupSnapshotSection disabled={historyBusy} />
              <StorageAuditSection disabled={historyBusy} />
              <input
                ref={snapshotImportRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) {
                    return
                  }
                  setSnapshotImportBusy(true)
                  setSnapshotImportError('')
                  void importSnapshot(file)
                    .then(() => {
                      window.setTimeout(() => window.location.reload(), 600)
                    })
                    .catch((error: unknown) => {
                      setSnapshotImportBusy(false)
                      setSnapshotImportError(error instanceof Error ? error.message : String(error))
                    })
                }}
              />
              <SettingCell
                label={t('importAllLabel')}
                description={t('importAllDescription')}
                status={null}
                action={
                  <Button
                    variant="outlined"
                    size="m"
                    className={styles.cellButton}
                    disabled={historyBusy || snapshotImportBusy}
                    onClick={() => snapshotImportRef.current?.click()}
                  >
                    {snapshotImportBusy ? t('snapshotImportBusy') : t('importAllLabel')}
                  </Button>
                }
              />
              {snapshotImportError ? (
                <p className={styles.providerHint} data-import-all-error>
                  {t('snapshotImportFailed', { message: snapshotImportError })}
                </p>
              ) : null}
              <SettingCell
                label={t('settingsResetAll')}
                description={t('settingsResetAllDescription')}
                status={null}
                action={
                  <Button
                    variant="dangerOutlined"
                    size="m"
                    className={styles.cellButton}
                    disabled={historyBusy}
                    onClick={() => setResetOpen(true)}
                  >
                    {t('resetSettings')}
                  </Button>
                }
              />
              <SettingCell
                label={t('archiveAllSessions')}
                description={t('archiveAllSessionsDescription')}
                status={null}
                action={
                  <Button
                    variant="dangerOutlined"
                    size="m"
                    className={styles.cellButton}
                    disabled={historyBusy || unarchivedCount === 0}
                    onClick={() => setArchiveAllOpen(true)}
                  >
                    {t('archiveAllSessionsButton')}
                  </Button>
                }
              />
              <SettingCell
                label={t('deleteAllSessions')}
                status={null}
                action={
                  <Button
                    variant="dangerOutlined"
                    size="m"
                    className={styles.cellButton}
                    disabled={historyBusy}
                    onClick={historyDelete.open}
                  >
                    {t('delete')}
                  </Button>
                }
              />
                  </>
    )
  }

  const beginClose = () => {
    if (historyDelete.busy) {
      return
    }
    if (isMobile && section !== 'home') {
      setSettingsSection('home')
      return
    }
    if (isMobile && !closing) {
      setClosing(true)
      window.setTimeout(() => closeSettings(), 170)
      return
    }
    closeSettings()
  }
  const replacingHistory = useChatStore((state) => state.importingHistory)
  const historyBusy =
    historyImport.busy || historyMerge.busy || historyDelete.busy || replacingHistory
  return (
    <>
      <Modal
        title={
          isMobile ? (
            <div className={styles.pageTitle}>
              <button
                type="button"
                className={styles.backButton}
                aria-label={t('settingsBack')}
                onClick={beginClose}
              >
                <IconBackOutline20 />
              </button>
              <span className={styles.pageTitleText}>
                {section === 'home'
                  ? t('settings')
                  : t(sections.find((item) => item.value === section)?.label ?? 'settings')}
              </span>
            </div>
          ) : (
            t('settings')
          )
        }
        closable={!isMobile}
        className={clsx(styles.dialog, closing && styles.dialogClosing)}
        mainClassName={styles.dialogMain}
        titleClassName={styles.dialogTitle}
        onClose={beginClose}
      >
        {isMobile ? null : (
          <div ref={navigationRef} role="tablist" className={styles.navigation}>
            {sections.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={section === item.value}
                className={clsx(styles.navItem, section === item.value && styles.navItemActive)}
                onClick={() => setSettingsSection(item.value)}
              >
                {item.icon}
                {t(item.label)}
              </button>
            ))}
          </div>
        )}
        <div ref={contentRef} role="tabpanel" className={styles.content}>
          {isMobile && section === 'home' ? (
            <SettingsHome
              themeLabel={t(
                themePreference === 'light'
                  ? 'avatarMenuSettingsDialogThemeSelectLightOption'
                  : themePreference === 'dark'
                    ? 'avatarMenuSettingsDialogThemeSelectDarkOption'
                    : 'avatarMenuSettingsDialogThemeSelectSystemOption'
              )}
              modelLabel={modelLabel(modelForHome)}
            />
          ) : (
            renderSectionBody(effectiveSection)
          )}
        </div>
      </Modal>
      {historyMerge.file ? <ImportConfirm mode="merge" historyImport={historyMerge} /> : null}
      {historyImport.file ? <ImportConfirm mode="replace" historyImport={historyImport} /> : null}
      {historyDelete.opened ? <DeleteAllConfirm historyDelete={historyDelete} /> : null}
      {archiveAllOpen ? (
        <ArchiveAllConfirm
          count={unarchivedCount}
          onCancel={() => setArchiveAllOpen(false)}
          onConfirm={() => {
            setArchiveAllOpen(false)
            const n = archiveAllSessions()
            showToast({ key: 'archiveAllDone', params: { n } })
          }}
        />
      ) : null}
      {resetOpen ? (
        <ResetSettingsConfirm
          onCancel={() => setResetOpen(false)}
          onConfirm={() => {
            // 一处联动：设置项、提示词预设、本地模型、三个虚拟机的参数与账号登录态一起回默认
            resetAllSettings()
            setResetOpen(false)
            showToast({ key: 'resetSettingsDone' })
          }}
        />
      ) : null}
    </>
  )
}

const ApiKeyStorageSetting = () => {
  const t = useTranslate()
  const apiKeyStorage = useSettings((state) => state.apiKeyStorage)
  return (
    <SettingCell
      label={t('apiKeyStorage')}
      description={t('apiKeyStorageDescription')}
      status={null}
      action={
        <Select
          ariaLabel={t('apiKeyStorage')}
          value={apiKeyStorage}
          options={[
            { value: 'persistent', label: t('apiKeyStoragePersistent') },
            { value: 'session', label: t('apiKeyStorageSession') },
          ]}
          onChange={(value) => {
            if (value !== apiKeyStorage && !setApiKeyStorage(value)) {
              showToast({ key: 'apiKeyStorageFailed', type: 'error' })
            }
          }}
        />
      }
    />
  )
}

/** 恢复默认设置确认：API Key、保存方式与对话数据保留。 */
const ResetSettingsConfirm = ({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void
  onConfirm: () => void
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('resetSettingsModalTitle')}
      className={styles.deleteConfirm}
      onClose={onCancel}
      footer={
        <div className={styles.deleteActions}>
          <Button variant="outlined" autoFocus onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {t('resetSettings')}
          </Button>
        </div>
      }
    >
      <div className={styles.resetBody} data-reset-body>
        <p className={styles.resetParagraph}>{t('resetSettingsModalDescription')}</p>
        <p className={styles.resetCovers}>{t('resetSettingsCovers')}</p>
        <p className={styles.resetKeeps}>{t('resetSettingsKeeps')}</p>
      </div>
    </Modal>
  )
}

/** 归档所有会话确认：红色按钮，一次归档工作区全部未归档会话，不改内容与时间。 */
const ArchiveAllConfirm = ({
  count,
  onCancel,
  onConfirm,
}: {
  count: number
  onCancel: () => void
  onConfirm: () => void
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('archiveAllSessionsModalTitle')}
      className={styles.deleteConfirm}
      onClose={onCancel}
      footer={
        <div className={styles.deleteActions}>
          <Button variant="outlined" autoFocus onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {t('archiveAllSessionsButton')}
          </Button>
        </div>
      }
    >
      {t('archiveAllSessionsModalDescription', { n: count })}
    </Modal>
  )
}

/** 删除确认保留在设置之上；失败可重试，成功只关闭确认弹窗。 */
const DeleteAllConfirm = ({
  historyDelete,
}: {
  historyDelete: ReturnType<typeof useHistoryDelete>
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('deleteAllSessionsModalTitle')}
      className={styles.deleteConfirm}
      onClose={historyDelete.cancel}
      footer={
        <div className={styles.deleteActions} aria-busy={historyDelete.busy}>
          <Button
            variant="outlined"
            autoFocus
            disabled={historyDelete.busy}
            onClick={historyDelete.cancel}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={historyDelete.busy}
            onClick={() => void historyDelete.confirm()}
          >
            {t(historyDelete.busy ? 'historyDeleting' : 'deleteAllSessions')}
          </Button>
        </div>
      }
    >
      {t('deleteAllSessionsModalDescription')}
    </Modal>
  )
}

const useHistoryDelete = () => {
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const deleting = useRef(false)

  const confirm = async () => {
    if (deleting.current) {
      return
    }
    deleting.current = true
    setBusy(true)
    try {
      await clearHistory()
      setOpened(false)
      showToast({ key: 'historyDeleted' })
    } catch {
      showToast({ key: 'historyDeleteFailed', type: 'error' })
    } finally {
      deleting.current = false
      setBusy(false)
    }
  }

  return {
    opened,
    busy,
    open: () => setOpened(true),
    cancel: () => {
      if (!deleting.current) {
        setOpened(false)
      }
    },
    confirm,
  }
}

/**
 * 通用设置 → 回复展示：思考内容自动折叠。
 * 开启后回复结束就把推理过程收起来（只留「已思考（用时 N 秒）」标题，点标题可展开），
 * 历史消息同样默认收起；生成过程中仍然展开，方便看实时推理。
 */
const ReplyDisplaySetting = () => {
  const t = useTranslate()
  const autoCollapse = useSettings((state) => state.thinkingAutoCollapse)
  const collapseThinking = useSettings((state) => state.collapseThinking)
  return (
    <>
      <div className={styles.groupTitle}>{t('replyDisplaySection')}</div>
      <SettingCell
        label={t('thinkingAutoCollapseLabel')}
        description={t('thinkingAutoCollapseDesc')}
        status={null}
        action={
          <Switch
            checked={autoCollapse}
            onChange={setThinkingAutoCollapse}
            label={t('thinkingAutoCollapseLabel')}
          />
        }
      />
      <SettingCell
        label={t('collapseThinkingLabel')}
        description={t('collapseThinkingDesc')}
        status={null}
        action={
          <Switch
            checked={collapseThinking}
            onChange={setCollapseThinking}
            label={t('collapseThinkingLabel')}
          />
        }
      />
    </>
  )
}

const DailyUsageSetting = () => {
  const t = useTranslate()
  const enabled = useSettings((state) => state.dailyLimitEnabled)
  const tokenLimit = useSettings((state) => state.dailyTokenLimit)
  const costLimit = useSettings((state) => state.dailyCostLimit)
  const usage = useDailyUsage()
  useEffect(() => {
    syncDailyUsageDate()
  }, [])
  return (
    <>
      <div className={styles.groupTitle}>{t('dailyUsageSection')}</div>
      <SettingCell
        label={t('dailyLimitEnabledLabel')}
        description={t('dailyLimitEnabledDesc')}
        status={null}
        action={
          <Switch
            checked={enabled}
            onChange={setDailyLimitEnabled}
            label={t('dailyLimitEnabledLabel')}
          />
        }
      />
      <SettingCell
        label={t('dailyUsageTitle')}
        description={
          usage.totalTokens > usage.billedTokens
            ? `${t('dailyUsageText', {
                tokens: formatTokens(usage.totalTokens),
                cost: formatMoney(usage.cost),
              })}\n${t('dailyUsageLocalNote')}`
            : t('dailyUsageText', {
                tokens: formatTokens(usage.totalTokens),
                cost: formatMoney(usage.cost),
              })
        }
        status={null}
        action={
          <Button
            variant="outlined"
            size="m"
            disabled={usage.totalTokens === 0 && usage.cost === 0}
            onClick={() => {
              resetDailyUsage()
              showToast({ key: 'dailyResetToast' })
            }}
          >
            {t('dailyResetButton')}
          </Button>
        }
      />
      {enabled ? (
        <>
          <SettingCell
            label={t('dailyTokenLimitLabel')}
            status={null}
            action={
              <ParamControl
                label={t('dailyTokenLimitLabel')}
                value={tokenLimit}
                min={1000}
                max={100_000_000}
                step={1000}
                onChange={(value) => setDailyTokenLimit(value ?? 1_000_000)}
              />
            }
          />
          <SettingCell
            label={t('dailyCostLimitLabel')}
            status={null}
            action={
              <ParamControl
                label={t('dailyCostLimitLabel')}
                value={costLimit}
                min={0.01}
                max={1000}
                step={0.1}
                onChange={(value) => setDailyCostLimit(value ?? 10)}
              />
            }
          />
        </>
      ) : null}
    </>
  )
}

const LocationSetting = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const location = useSettings((state) => state.location)
  const province =
    location?.region === 'CN'
      ? provinces.find((item) => item.code === location.province)
      : undefined
  const [customDraft, setCustomDraft] = useState(location?.custom ?? '')
  // Esc 取消时不要触发失焦保存
  const skipCustomCommit = useRef(false)

  // 选择行政区、特殊位置或清除后，自定义输入框跟随设置值同步
  useEffect(() => {
    setCustomDraft(location?.custom ?? '')
  }, [location?.custom])

  const commitCustom = (value: string) => {
    const next = value.trim()
    if (next !== '') {
      if (next !== location?.custom) {
        setLocation({ region: 'CN', custom: next })
      }
      return
    }
    if (location?.custom) {
      setLocation(null)
    }
  }

  return (
    <SettingCell
      label={t('settingsLocation')}
      status={null}
      className={styles.locationCell}
      action={
        <div className={styles.locationSelectors}>
          {isChineseBrowser() ? (
            <>
              <Select
                ariaLabel={t('settingsLocationProvince')}
                className={styles.provinceSelect}
                value={province?.code ?? ''}
                placeholder={t('settingsLocationProvince')}
                options={provinces.map((item) => ({ value: item.code, label: locale === 'zh-TW' ? placeTW(item.name) : item.name }))}
                onChange={(value) => {
                  if (value !== province?.code) {
                    setLocation({ region: 'CN', province: value })
                  }
                }}
              />
              <Select
                ariaLabel={t('settingsLocationCity')}
                className={styles.citySelect}
                value={province ? (location?.city ?? '') : ''}
                disabled={!province?.cities.length}
                placeholder={t('settingsLocationCity')}
                options={
                  province?.cities.map((item) => ({ value: item.code, label: locale === 'zh-TW' ? placeTW(item.name) : item.name })) ?? []
                }
                onChange={(value) => {
                  if (province) {
                    setLocation({ region: 'CN', province: province.code, city: value })
                  }
                }}
              />
            </>
          ) : (
            <Select
              ariaLabel={t('settingsLocationRegion')}
              className={styles.regionSelect}
              value={location?.place ? '' : (location?.region ?? '')}
              placeholder={t('settingsLocationRegion')}
              options={regionCodes
                .map((code) => ({ value: code, label: getRegionName(code, locale) }))
                .sort((a, b) => a.label.localeCompare(b.label, locale))}
              onChange={(value) => setLocation({ region: value })}
            />
          )}
          <Select<string>
            ariaLabel={t('settingsLocationSpecial')}
            className={styles.specialSelect}
            value={location?.place ?? ''}
            placeholder={t('settingsLocationSpecial')}
            options={[
              { value: '', label: t('settingsLocationNone') },
              ...specialPlaces.map((item) => ({
                value: item.id,
                label: specialPlaceName(item.id, locale),
              })),
            ]}
            onChange={(value) => {
              setLocation(value === '' ? null : { region: 'CN', place: value as SpecialPlace })
            }}
          />
          <div className={styles.locationCustomRow}>
            <input
              className={styles.locationCustomInput}
              aria-label={t('settingsLocationCustom')}
              placeholder={t('settingsLocationCustomPlaceholder')}
              maxLength={120}
              value={customDraft}
              onChange={(event) => setCustomDraft(event.target.value)}
              onBlur={(event) => {
                if (skipCustomCommit.current) {
                  skipCustomCommit.current = false
                  return
                }
                commitCustom(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                } else if (event.key === 'Escape') {
                  skipCustomCommit.current = true
                  setCustomDraft(location?.custom ?? '')
                  event.currentTarget.blur()
                }
              }}
            />
            {location ? (
              <Button variant="outlined" size="s" onClick={() => setLocation(null)}>
                {t('settingsLocationClear')}
              </Button>
            ) : null}
          </div>
        </div>
      }
    />
  )
}

/** 随对话更新的标题（移植自 DSH session-titles-bundle）：默认关闭，开启后随对话主题变化动态更新 */
const ConversationFollowingTitleSetting = () => {
  const t = useTranslate()
  const enabled = useSettings((state) => state.conversationFollowingTitles)
  return (
    <SettingCell
      label={t('conversationFollowingTitlesLabel')}
      description={t('conversationFollowingTitlesDesc')}
      status={null}
      action={
        <Switch
          checked={enabled}
          onChange={setConversationFollowingTitles}
          label={t('conversationFollowingTitlesLabel')}
        />
      }
    />
  )
}

const LocaleSetting = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  return (
    <SettingCell
      label={t('settingsLocalePreference')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsLocalePreference')}
          value={locale}
          options={[
            { value: 'zh-CN', label: t('settingsLocaleZhCN'), lang: 'zh-CN' },
            { value: 'zh-TW', label: t('settingsLocaleZhTW'), lang: 'zh-TW' },
            { value: 'en-US', label: t('settingsLocaleEnUS'), lang: 'en' },
          ]}
          onChange={setLocale}
        />
      }
    />
  )
}

/** 朗读音色：stella（海星，女声）/ tide（暗潮，男声） */
const TtsVoiceSetting = () => {
  const t = useTranslate()
  const ttsVoice = useSettings((state) => state.ttsVoice)
  return (
    <SettingCell
      label={t('settingsTtsVoice')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsTtsVoice')}
          value={ttsVoice}
          options={[
            { value: 'stella', label: t('settingsTtsVoiceStella') },
            { value: 'tide', label: t('settingsTtsVoiceTide') },
          ]}
          onChange={setTtsVoice}
        />
      }
    />
  )
}

/** 关于：项目简介、仓库与演示地址、上游项目。 */
const AboutSetting = () => {
  const t = useTranslate()
  const version =
    document.querySelector('meta[name="application-version"]')?.getAttribute('content') ?? ''
  const links: { label: TranslationKey; href: string }[] = [
    {
      label: 'aboutRepositoryLabel',
      href: 'https://github.com/xiaohuangbo/chat-demo-unrestricted',
    },
    { label: 'aboutDemoLabel', href: 'https://chat-unrestricted.fur0.com/' },
    { label: 'aboutUpstreamLabel', href: 'https://github.com/deepseek-ai/chat-demo' },
  ]
  return (
    <div className={styles.about}>
      <div className={styles.aboutTitle}>
        {t('aboutProjectName')}
        {version ? <span className={styles.aboutVersion}>v{version}</span> : null}
      </div>
      <div className={styles.aboutDescription}>{t('aboutDescription')}</div>
      {links.map((link) => (
        <a
          key={link.href}
          className={styles.aboutLink}
          href={link.href}
          target="_blank"
          rel="noreferrer"
        >
          <span className={styles.aboutLinkLabel}>{t(link.label)}</span>
          {link.href}
        </a>
      ))}
      <UpdateCard />
    </div>
  )
}

/** 数据管理 → API Key 引导：告诉用户去哪里拿 Key（本工具不代管账号，也不收集任何信息） */
const ApiKeyGuide = () => {
  const t = useTranslate()
  const provider = useSettings((state) => state.apiProvider)
  if (provider === 'other') {
    return null
  }
  return (
    <div className={clsx(styles.cell, styles.row)}>
      <div className={styles.text}>
        <div className={styles.label}>{t('apiKeyGuideTitle')}</div>
        <div className={styles.description}>{t('apiKeyGuideDesc')}</div>
        <a
          className={styles.aboutLink}
          href="https://platform.deepseek.com/api_keys"
          target="_blank"
          rel="noreferrer"
        >
          <span className={styles.aboutLinkLabel}>{t('apiKeyGuideLinkLabel')}</span>
          https://platform.deepseek.com
        </a>
      </div>
    </div>
  )
}

/**
 * 遥测分区：latest_reminder 伪造（设置 → 遥测，官方格式 guides/latest_reminder）、
 * 风控等级（guides/safety）、API Referer 开关与云端附件清理。
 * 默认全部维持既有行为，恢复默认设置会连这些项一起回默认。
 */
const TelemetrySettings = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const location = useSettings((state) => state.location)
  const forgeryEnabled = useSettings((state) => state.reminderForgeryEnabled)
  const forgeryDate = useSettings((state) => state.reminderForgeryDate)
  const forgeryLocation = useSettings((state) => state.reminderForgeryLocation)
  const forgeryLanguage = useSettings((state) => state.reminderForgeryLanguage)
  const forgeryPlatform = useSettings((state) => state.reminderForgeryPlatform)
  const safetyLevel = useSettings((state) => state.safetyCheckLevel)
  const skipSafetyCheck = useSettings((state) => state.skipSafetyCheck)
  const unrestricted = useSettings((state) => state.unrestricted)
  const stripApiReferrer = useSettings((state) => state.stripApiReferrer)
  const deleteCloudAttachments = useSettings((state) => state.deleteCloudAttachments)
  const shareBackend = useSettings((state) => state.shareBackend)
  const shareSiteBase = useSettings((state) => state.shareSiteBase)
  const sharePasteEndpoint = useSettings((state) => state.sharePasteEndpoint)
  const shareEncryption = useSettings((state) => state.shareEncryption)
  const shareBurnAfterRead = useSettings((state) => state.shareBurnAfterRead)
  const shareExpiry = useSettings((state) => state.shareExpiry)
  const shareIncludeSummary = useSettings((state) => state.shareIncludeSummary)
  const shareIncludeThinking = useSettings((state) => state.shareIncludeThinking)
  const shareIncludeImages = useSettings((state) => state.shareIncludeImages)
  const shareSignAlgorithm = useSettings((state) => state.shareSignAlgorithm)
  const shareSigningKey = useSettings((state) => state.shareSigningKey)
  const shareShortlinkEndpoint = useSettings((state) => state.shareShortlinkEndpoint)
  // 草稿态：onChange 立即归一化会把输入中途（裸 https://、带路径、结尾斜杠）抹成空，
  // 表现为"填不进去"；这里只在失焦/回车时提交归一化结果
  const [shortlinkDraft, setShortlinkDraft] = useState(shareShortlinkEndpoint)
  useEffect(() => {
    setShortlinkDraft(shareShortlinkEndpoint)
  }, [shareShortlinkEndpoint])
  const [signKeyBusy, setSignKeyBusy] = useState(false)
  const [signKeyFp, setSignKeyFp] = useState('')
  const currentSignKey = parseSigningKey(shareSigningKey)
  useEffect(() => {
    // 解析放 effect 内部：parseSigningKey 每次渲染产新对象，进依赖数组会无限重跑
    const key = parseSigningKey(shareSigningKey)
    if (key) {
      void keyFingerprint(key.pk).then(setSignKeyFp)
    } else {
      setSignKeyFp('')
    }
  }, [shareSigningKey])
  const sharePasteService = useSettings((state) => state.sharePasteService)
  const shareGistToken = useSettings((state) => state.shareGistToken)
  const shareEnclosedEndpoint = useSettings((state) => state.shareEnclosedEndpoint)
  const poisonEnabled = useSettings((state) => state.searchPoison.enabled)
  const safetySkipped = skipSafetyCheck || unrestricted
  const preview = createLatestReminder(
    { locale, location },
    new Date(),
    forgeryEnabled
      ? {
          enabled: true,
          date: forgeryDate,
          location: forgeryLocation,
          language: forgeryLanguage,
          platform: forgeryPlatform,
        }
      : null
  )
  return (
    <>
      <p className={styles.telemetryIntro}>{t('telemetryIntro')}</p>
      <SettingCell
        label={t('telemetryReminderLabel')}
        description={t('telemetryReminderDesc')}
        status={null}
        action={
          <Switch
            checked={forgeryEnabled}
            onChange={setReminderForgeryEnabled}
            label={t('telemetryReminderLabel')}
          />
        }
      />
      {forgeryEnabled ? (
        <>
          <div className={styles.telemetryFields}>
            <div className={styles.telemetryField}>
              <span className={styles.telemetryFieldLabel}>{t('telemetryDateLabel')}</span>
              <input
                type="date"
                className={styles.telemetryInput}
                aria-label={t('telemetryDateLabel')}
                value={forgeryDate}
                onChange={(event) => setReminderForgeryDate(event.target.value)}
              />
            </div>
            <div className={styles.telemetryField}>
              <span className={styles.telemetryFieldLabel}>{t('telemetryLocationLabel')}</span>
              <input
                type="text"
                className={styles.telemetryInput}
                aria-label={t('telemetryLocationLabel')}
                placeholder={t('telemetryLocationPlaceholder')}
                maxLength={60}
                value={forgeryLocation}
                onChange={(event) => setReminderForgeryLocation(event.target.value)}
              />
            </div>
            <div className={styles.telemetryField}>
              <span className={styles.telemetryFieldLabel}>{t('telemetryLanguageLabel')}</span>
              <Select<string>
                ariaLabel={t('telemetryLanguageLabel')}
                value={forgeryLanguage}
                options={[
                  { value: '', label: t('telemetryFollow') },
                  ...FORGERY_LANGUAGES.map((entry) => ({
                    value: entry.value,
                    label: entry.label,
                    lang: entry.lang,
                  })),
                ]}
                onChange={setReminderForgeryLanguage}
              />
            </div>
            <div className={styles.telemetryField}>
              <span className={styles.telemetryFieldLabel}>{t('telemetryPlatformLabel')}</span>
              <Select<ReminderPlatform>
                ariaLabel={t('telemetryPlatformLabel')}
                value={forgeryPlatform}
                options={[
                  { value: 'Web', label: 'Web' },
                  { value: 'App', label: 'App' },
                ]}
                onChange={setReminderForgeryPlatform}
              />
            </div>
            <div className={styles.telemetryField}>
              <Button size="s" variant="outlined" onClick={() => resetReminderForgery()}>
                {t('telemetryReset')}
              </Button>
            </div>
          </div>
          <pre className={styles.telemetryPreview}>
            {poisonEnabled ? t('telemetryPoisonWins') : `${t('telemetryPreviewHint')}${preview}`}
          </pre>
        </>
      ) : null}
      <SettingCell
        label={t('telemetrySafetyLabel')}
        description={t('telemetrySafetyDesc')}
        status={safetySkipped ? { key: 'telemetrySafetySkipped' } : null}
        action={
          <Select<SafetyCheckLevel>
            ariaLabel={t('telemetrySafetyLabel')}
            value={safetyLevel}
            disabled={safetySkipped}
            options={[
              { value: 'high', label: t('telemetrySafetyHigh') },
              { value: 'low', label: t('telemetrySafetyLow') },
            ]}
            onChange={setSafetyCheckLevel}
          />
        }
      />
      <SettingCell
        label={t('telemetryRefererLabel')}
        description={t('telemetryRefererDesc')}
        status={null}
        action={
          <Switch
            checked={stripApiReferrer}
            onChange={setStripApiReferrer}
            label={t('telemetryRefererLabel')}
          />
        }
      />
      <SettingCell
        label={t('telemetryCloudLabel')}
        description={t('telemetryCloudDesc')}
        status={null}
        action={
          <Switch
            checked={deleteCloudAttachments}
            onChange={setDeleteCloudAttachments}
            label={t('telemetryCloudLabel')}
          />
        }
      />
      <SettingCell
        label={t('telemetryShareLabel')}
        description={t('telemetryShareDesc')}
        status={null}
        action={
          <Select<ShareBackend>
            ariaLabel={t('telemetryShareLabel')}
            value={shareBackend}
            options={[
              { value: 'fragment', label: t('telemetryShareFragment') },
              { value: 'paste', label: t('telemetrySharePaste') },
            ]}
            onChange={setShareBackend}
          />
        }
      />
      <div className={styles.telemetryFields}>
        <div className={styles.telemetryField}>
          <span className={styles.telemetryFieldLabel}>{t('telemetryShareSiteLabel')}</span>
          <input
            type="url"
            className={styles.telemetryInput}
            aria-label={t('telemetryShareSiteLabel')}
            placeholder={t('telemetryShareSitePlaceholder')}
            maxLength={200}
            value={shareSiteBase}
            onChange={(event) => setShareSiteBase(event.target.value)}
          />
        </div>
        {shareBackend === 'paste' ? (
          <div className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('telemetryShareServiceLabel')}</span>
            <Select<PasteServiceId>
              className={styles.telemetrySelect}
              ariaLabel={t('telemetryShareServiceLabel')}
              value={sharePasteService}
              options={[
                { value: 'enclosed', label: t('telemetryShareServiceEnclosed') },
                { value: 'pastes', label: t('telemetryShareServicePastes') },
                { value: 'gist', label: t('telemetryShareServiceGist') },
                { value: 'custom', label: t('telemetryShareServiceCustom') },
              ]}
              onChange={setSharePasteService}
            />
          </div>
        ) : null}
        {shareBackend === 'paste' && sharePasteService === 'gist' ? (
          <div className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('telemetryShareGistTokenLabel')}</span>
            <input
              type="password"
              className={styles.telemetryInput}
              aria-label={t('telemetryShareGistTokenLabel')}
              placeholder={t('telemetryShareGistTokenPlaceholder')}
              autoComplete="off"
              maxLength={200}
              value={shareGistToken}
              onChange={(event) => setShareGistToken(event.target.value)}
            />
          </div>
        ) : null}
        {shareBackend === 'paste' && sharePasteService === 'enclosed' ? (
          <div className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('telemetryShareEnclosedLabel')}</span>
            <input
              type="url"
              className={styles.telemetryInput}
              aria-label={t('telemetryShareEnclosedLabel')}
              value={shareEnclosedEndpoint}
              onChange={(event) => setShareEnclosedEndpoint(event.target.value)}
            />
          </div>
        ) : null}
        {shareBackend === 'paste' && sharePasteService === 'custom' ? (
          <div className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('telemetryShareEndpointLabel')}</span>
            <input
              type="url"
              className={styles.telemetryInput}
              aria-label={t('telemetryShareEndpointLabel')}
              value={sharePasteEndpoint}
              onChange={(event) => setSharePasteEndpoint(event.target.value)}
            />
          </div>
        ) : null}
      </div>
      {shareBackend === 'paste' && sharePasteService === 'gist' ? (
        <a
          className={`${styles.aboutLink} ${styles.telemetryGuideLink}`}
          href="https://github.com/settings/tokens/new?scopes=gist&description=chat-demo-unrestricted%20share"
          target="_blank"
          rel="noreferrer"
        >
          <span className={styles.aboutLinkLabel}>{t('telemetryShareGistTokenGuideLabel')}</span>
          github.com/settings/tokens/new?scopes=gist
        </a>
      ) : null}
      {shareBackend === 'paste' ? (
        <>
          <pre className={styles.telemetryPreview}>{t('telemetryShareServiceDesc')}</pre>
          {sharePasteService === 'enclosed' ? (
            <pre className={styles.telemetryPreview}>{t('telemetryShareEnclosedDesc')}</pre>
          ) : null}
          {sharePasteService === 'gist' ? (
            <pre className={styles.telemetryPreview}>{t('telemetryShareGistTokenDesc')}</pre>
          ) : null}
          <pre className={styles.telemetryPreview}>{t('telemetrySharePasteNote')}</pre>
        </>
      ) : null}
      <div className={styles.telemetryFields}>
        <div className={styles.telemetryField}>
          <span className={styles.telemetryFieldLabel}>{t('telemetryShareEncryptLabel')}</span>
          <Select<ShareEncryptionChoice>
            className={styles.telemetrySelect}
            ariaLabel={t('telemetryShareEncryptLabel')}
            value={shareEncryption}
            disabled={shareBackend === 'fragment'}
            options={[
              { value: 'none', label: t('telemetryShareEncryptNone') },
              { value: 'aes-gcm', label: t(SHARE_ENCRYPTION_LABELS['aes-gcm']) },
              { value: 'rsa-oaep', label: t(SHARE_ENCRYPTION_LABELS['rsa-oaep']) },
              { value: 'ecdh-p256', label: t(SHARE_ENCRYPTION_LABELS['ecdh-p256']) },
              { value: 'ml-kem-768', label: t(SHARE_ENCRYPTION_LABELS['ml-kem-768']) },
              { value: 'ml-kem-1024', label: t(SHARE_ENCRYPTION_LABELS['ml-kem-1024']) },
              { value: 'xchacha20-poly1305', label: t(SHARE_ENCRYPTION_LABELS['xchacha20-poly1305']) },
              { value: 'sm4-gcm', label: t(SHARE_ENCRYPTION_LABELS['sm4-gcm']) },
              { value: 'sm2-kem', label: t(SHARE_ENCRYPTION_LABELS['sm2-kem']) },
              { value: 'rsa-oaep-4096', label: t(SHARE_ENCRYPTION_LABELS['rsa-oaep-4096']) },
              { value: 'hqc-128', label: t(SHARE_ENCRYPTION_LABELS['hqc-128']) },
            ]}
            onChange={setShareEncryption}
          />
        </div>
        <div className={styles.telemetryField}>
          <span className={styles.telemetryFieldLabel}>{t('telemetryShareSignLabel')}</span>
          <Select<string>
            className={styles.telemetrySelect}
            ariaLabel={t('telemetryShareSignLabel')}
            value={shareSignAlgorithm}
            disabled={shareEncryption === 'none' || shareBackend === 'fragment'}
            options={[
              { value: 'none', label: t('telemetryShareSignNone') },
              ...SHARE_SIGN_ALGORITHMS.map((algo) => ({
                value: algo,
                label: t(SHARE_SIGN_LABELS[algo]),
              })),
            ]}
            onChange={setShareSignAlgorithm}
          />
        </div>
        <div className={styles.telemetryField}>
          <span className={styles.telemetryFieldLabel}>{t('telemetryShareShortlinkLabel')}</span>
          <input
            type="url"
            className={styles.telemetryInput}
            aria-label={t('telemetryShareShortlinkLabel')}
            placeholder={t('telemetryShareShortlinkPlaceholder')}
            value={shortlinkDraft}
            onChange={(event) => setShortlinkDraft(event.target.value)}
            onBlur={() => setShareShortlinkEndpoint(shortlinkDraft)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                setShareShortlinkEndpoint(shortlinkDraft)
              }
            }}
          />
        </div>
      </div>
      {shareSignAlgorithm !== 'none' && shareEncryption !== 'none' ? (
        <div className={styles.telemetryFields}>
          <div className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('telemetryShareSignKeyLabel')}</span>
            {currentSignKey && currentSignKey.a === shareSignAlgorithm ? (
              <span className={styles.telemetryPreview} data-share-sign-fp>
                {t('telemetryShareSignFingerprint', { fp: signKeyFp })}
              </span>
            ) : (              <Button
                size="s"
                variant="outlined"
                disabled={signKeyBusy}
                onClick={() => {
                  setSignKeyBusy(true)
                  void generateSigningKey(shareSignAlgorithm as ShareSignAlgorithm)
                    .then((key) => setShareSigningKey(JSON.stringify(key)))
                    .finally(() => setSignKeyBusy(false))
                }}
              >
                {signKeyBusy ? t('telemetryShareSignBusy') : t('telemetryShareSignGenerate')}
              </Button>
            )}
          </div>
          {currentSignKey && currentSignKey.a === shareSignAlgorithm ? (
            <SignatureIdentity pk={currentSignKey.pk} algo={shareSignAlgorithm} dense />
          ) : null}
          {isExperimentalSign(shareSignAlgorithm as ShareSignAlgorithm) ? (
            <p className={styles.telemetryIntro}>{t('telemetryShareSignExperimental')}</p>
          ) : null}
          <p className={styles.telemetryIntro}>{t('telemetryShareSignNote')}</p>
        </div>
      ) : null}
      <pre className={styles.telemetryPreview}>
        {shareBackend === 'fragment'
          ? `${t('telemetryShareEncryptOnlyPaste')} ${t('telemetryShareEncryptDesc')}`
          : t('telemetryShareEncryptDesc')}
      </pre>
      <SettingCell
        label={t('telemetryShareBurnLabel')}
        description={t('telemetryShareBurnDesc')}
        status={null}
        action={
          <Switch
            checked={shareBurnAfterRead}
            onChange={setShareBurnAfterRead}
            disabled={shareBackend === 'fragment'}
            label={t('telemetryShareBurnLabel')}
          />
        }
      />
      <SettingCell
        label={t('telemetryShareExpiryLabel')}
        description={t('telemetryShareExpiryDesc')}
        status={null}
        action={
          <Select<ShareExpiry>
            ariaLabel={t('telemetryShareExpiryLabel')}
            value={shareExpiry}
            disabled={shareBackend === 'fragment'}
            options={[
              { value: 'never', label: t('telemetryShareExpiryNever') },
              { value: '1h', label: t('telemetryShareExpiry1h') },
              { value: '24h', label: t('telemetryShareExpiry24h') },
              { value: '7d', label: t('telemetryShareExpiry7d') },
              { value: '30d', label: t('telemetryShareExpiry30d') },
            ]}
            onChange={setShareExpiry}
          />
        }
      />
      <SettingCell
        label={t('telemetryShareSummaryLabel')}
        description={t('telemetryShareSummaryDesc')}
        status={null}
        action={
          <Switch
            checked={shareIncludeSummary}
            onChange={setShareIncludeSummary}
            label={t('telemetryShareSummaryLabel')}
          />
        }
      />
      <SettingCell
        label={t('telemetryShareThinkingLabel')}
        description={t('telemetryShareThinkingDesc')}
        status={null}
        action={
          <Switch
            checked={shareIncludeThinking}
            onChange={setShareIncludeThinking}
            label={t('telemetryShareThinkingLabel')}
          />
        }
      />
      <SettingCell
        label={t('telemetryShareImagesLabel')}
        description={t('telemetryShareImagesDesc')}
        status={null}
        action={
          <Switch
            checked={shareIncludeImages}
            onChange={setShareIncludeImages}
            label={t('telemetryShareImagesLabel')}
          />
        }
      />
    </>
  )
}

/** 更新日志与上游鸣谢。 */
const ChangelogSetting = () => {
  const t = useTranslate()
  const groups: { title: TranslationKey; items: TranslationKey[] }[] = [
    {
      title: 'changelogV2769Title',
      items: ['changelogV2769MobileUx', 'changelogV2769SearchUnlock', 'changelogV2769ApkSlim'],
    },
    {
      title: 'changelogV2768Title',
      items: ['changelogV2768Channels', 'changelogV2768VoiceCall'],
    },
    {
      title: 'changelogV2767Title',
      items: ['changelogV2767TavernBooks', 'changelogV2767Rag', 'changelogV2767Split', 'changelogV2767Ux', 'changelogV2767RagMemory'],
    },
    {
      title: 'changelogV2766Title',
      items: ['changelogV2766Unkernel', 'changelogV2766Cpus'],
    },
    {
      title: 'changelogV2765Title',
      items: ['changelogV2765Mmskill'],
    },
    {
      title: 'changelogV2764Title',
      items: ['changelogV2764Worker'],
    },
    {
      title: 'changelogV2763Title',
      items: ['changelogV2763Tavern'],
    },
    {
      title: 'changelogV2762Title',
      items: ['changelogV2762ImportError'],
    },
    {
      title: 'changelogV2761Title',
      items: ['changelogV2761Import'],
    },
    {
      title: 'changelogV2760Title',
      items: ['changelogV2760Locale', 'changelogV2760Controls', 'changelogV2760Fix', 'changelogV2760Armor'],
    },
    {
      title: 'changelogV2759Title',
      items: ['changelogV2759ShareFile', 'changelogV2759LongTxt', 'changelogV2759Collapse', 'changelogV2759CrossChat', 'changelogV2759Math', 'changelogV2759Audit'],
    },
    {
      title: 'changelogV2758Title',
      items: ['changelogV2758Issue21', 'changelogV2758Crop', 'changelogV2758ShareImg'],
    },
    {
      title: 'changelogV2757Title',
      items: ['changelogV2757Issue21', 'changelogV2757Viewer', 'changelogV2757Merge', 'changelogV2757TgPersist', 'changelogV2757Ui'],
    },
    {
      title: 'changelogV2756Title',
      items: ['changelogV2756Snapshot', 'changelogV2756TgShare', 'changelogV2756Tma', 'changelogV2756Vm'],
    },
    {
      title: 'changelogV2755Title',
      items: ['changelogV2755Issue18', 'changelogV2755Grok', 'changelogV2755Toolbar', 'changelogV2755Ui'],
    },
    {
      title: 'changelogV2754Title',
      items: ['changelogV2754Gemini', 'changelogV2754Mcp', 'changelogV2754McpApps', 'changelogV2754Tavern', 'changelogV2754Composer'],
    },
    {
      title: 'changelogV2753Title',
      items: ['changelogV2753Refs', 'changelogV2753Settings'],
    },
    {
      title: 'changelogV2752Title',
      items: ['changelogV2752Armor', 'changelogV2752Helm', 'changelogV2752Scrollbar'],
    },
    {
      title: 'changelogV2751Title',
      items: ['changelogV2751Short', 'changelogV2751Crypto'],
    },
    {
      title: 'changelogV2750Title',
      items: [
        'changelogV2750Persist',
        'changelogV2750Sign',
        'changelogV2750Short',
        'changelogV2750Mobile',
      ],
    },
    {
      title: 'changelogV2749Title',
      items: [
        'changelogV2749Crypto',
        'changelogV2749Sign',
        'changelogV2749Ui',
        'changelogV2749Tavern',
      ],
    },
    {
      title: 'changelogV2748Title',
      items: [
        'changelogV2748Search',
        'changelogV2748Deploy',
        'changelogV2748Mobile',
        'changelogV2748Prune',
        'changelogV2748Mcp',
        'changelogV2748Credit',
      ],
    },
    {
      title: 'changelogV2747Title',
      items: [
        'changelogV2747Mobile',
        'changelogV2747Context',
        'changelogV2747Couple',
        'changelogV2747Compress',
        'changelogV2747Devtools',
        'changelogV2747Tavern',
        'changelogV2747Credit',
      ],
    },
    {
      title: 'changelogV2746Title',
      items: [
        'changelogV2746Features',
        'changelogV2746Novel',
        'changelogV2746Wizard',
        'changelogV2746Share',
        'changelogV2746Ui',
        'changelogV2746Fix',
        'changelogV2746Credit',
      ],
    },
    {
      title: 'changelogV2745Title',
      items: [
        'changelogV2745Features',
        'changelogV2745Deep',
        'changelogV2745Polish',
        'changelogV2745Fix',
        'changelogV2745License',
        'changelogV2745Credit',
      ],
    },
    {
      title: 'changelogV2744Title',
      items: ['changelogV2744Features'],
    },
    {
      title: 'changelogV2743Title',
      items: ['changelogV2743Features'],
    },
    {
      title: 'changelogV2742Title',
      items: ['changelogV2742Features'],
    },
    {
      title: 'changelogV2741Title',
      items: ['changelogV2741Features'],
    },
    {
      title: 'changelogV2740Title',
      items: ['changelogV2740Features'],
    },
    {
      title: 'changelogV2739Title',
      items: ['changelogV2739Features'],
    },
    {
      title: 'changelogV2738Title',
      items: [
        'changelogV2738Features',
        'changelogV2738ShareEncrypt',
        'changelogV2738ShareAction',
        'changelogV2738Enclosed',
        'changelogV2738PasteServices',
        'changelogV2738I18n',
      ],
    },
    {
      title: 'changelogV2737Title',
      items: ['changelogV2737Features'],
    },
    {
      title: 'changelogV2736Title',
      items: ['changelogV2736Features'],
    },
    {
      title: 'changelogV2735Title',
      items: ['changelogV2735Features'],
    },
    {
      title: 'changelogV2734Title',
      items: ['changelogV2734Features'],
    },
    {
      title: 'changelogV2733Title',
      items: ['changelogV2733Security', 'changelogV2733Consistency'],
    },
    {
      title: 'changelogV2732Title',
      items: ['changelogV2732ModelPicker', 'changelogV2732Bugfix'],
    },
    {
      title: 'changelogV2731Title',
      items: ['changelogV2731StagedReply', 'changelogV2731Disturb403'],
    },
    {
      title: 'changelogV2730Title',
      items: ['changelogV2730Mirror'],
    },
    {
      title: 'changelogV2729Title',
      items: ['changelogV2729Clipboard', 'changelogV2729CotCollapse', 'changelogV2729LocalModels'],
    },
    {
      title: 'changelogV2728Title',
      items: [
        'changelogV2728Search',
        'changelogV2728Sider',
        'changelogV2728Width',
        'changelogV2728RoundCost',
        'changelogV2728Credit',
      ],
    },
    {
      title: 'changelogV2727Title',
      items: ['changelogV2727Pull', 'changelogV2727Genui'],
    },
    {
      title: 'changelogV2726Title',
      items: ['changelogV2726Storage', 'changelogV2726Seo', 'changelogV2726Icon'],
    },
    {
      title: 'changelogV2725Title',
      items: ['changelogV2725Composer', 'changelogV2725Scenarios', 'changelogV2725Credit'],
    },
    {
      title: 'changelogV2724Title',
      items: ['changelogV2724Security', 'changelogV2724License', 'changelogV2724Apk'],
    },
    {
      title: 'changelogV2723Title',
      items: ['changelogV2723Summary', 'changelogV2723NotSummary', 'changelogV2723Threshold'],
    },
    {
      title: 'changelogV2722Title',
      items: ['changelogV2722Recovery', 'changelogV2722Usage', 'changelogV2722Build'],
    },
    {
      title: 'changelogV2721Title',
      items: ['changelogV2721Vk', 'changelogV2721Guard', 'changelogV2721Apk'],
    },
    {
      title: 'changelogV2720Title',
      items: [
        'changelogV2720Pin',
        'changelogV2720Reset',
        'changelogV2720Boot',
        'changelogV2720Collapse',
        'changelogV2720Apk',
      ],
    },
    {
      title: 'changelogV2719Title',
      items: ['changelogV2719Memory', 'changelogV2719Apt', 'changelogV2719Apk'],
    },
    {
      title: 'changelogV2718Title',
      items: ['changelogV2718Docs', 'changelogV2718Apk'],
    },
    {
      title: 'changelogV2717Title',
      items: [
        'changelogV2717ReminderOrder',
        'changelogV2717ReminderMerge',
        'changelogV2717InjectSkip',
        'changelogV2717Unkernel',
        'changelogV2717Apk',
      ],
    },
    {
      title: 'changelogV2716Title',
      items: [
        'changelogV2716CustomTool',
        'changelogV2716History',
        'changelogV2716Limits',
        'changelogV2716ReminderFix',
        'changelogV2716MemoryFilter',
        'changelogV2716MemoryEdit',
        'changelogV2716Apk',
      ],
    },
    {
      title: 'changelogV2715Title',
      items: [
        'changelogV2715Genui',
        'changelogV2715Attachments',
        'changelogV2715Progress',
        'changelogV2715Compat',
        'changelogV2715Apk',
      ],
    },
    {
      title: 'changelogV2714Title',
      items: [
        'changelogV2714Docs',
        'changelogV2714FirstTurnMemory',
        'changelogV2714MemoryHeader',
        'changelogV2714Apk',
      ],
    },
    {
      title: 'changelogV2713Title',
      items: ['changelogV2713ImportPerf', 'changelogV2713Docs', 'changelogV2713Apk'],
    },
    {
      title: 'changelogV2712Title',
      items: [
        'changelogV2712Tokenizer',
        'changelogV2712TagExpansion',
        'changelogV2712Debug',
        'changelogV2712Apk',
      ],
    },
    {
      title: 'changelogV2711Title',
      items: ['changelogV2711RootCause', 'changelogV2711Notice', 'changelogV2711Apk'],
    },
    {
      title: 'changelogV2710Title',
      items: [
        'changelogV2710LargeText',
        'changelogV2710Inline',
        'changelogV2710ImportProgress',
        'changelogV2710Apk',
      ],
    },
    {
      title: 'changelogV279Title',
      items: [
        'changelogV279Webvm',
        'changelogV279Unkernel',
        'changelogV279Settings',
        'changelogV279Apk',
      ],
    },
    {
      title: 'changelogV278Title',
      items: ['changelogV278V4Pro', 'changelogV278Credit', 'changelogV278Apk'],
    },
    {
      title: 'changelogV277Title',
      items: [
        'changelogV277Settings',
        'changelogV277Memory',
        'changelogV277Avatar',
        'changelogV277Android',
        'changelogV277Motion',
        'changelogV277Apk',
      ],
    },
    {
      title: 'changelogV276Title',
      items: [
        'changelogV276Import',
        'changelogV276Agent',
        'changelogV276Ui',
        'changelogV276Pybot',
        'changelogV276Docs',
        'changelogV276Apk',
      ],
    },
    {
      title: 'changelogV275Title',
      items: [
        'changelogV275Upstream',
        'changelogV275LocalMemory',
        'changelogV275Thinking',
        'changelogV275LocalTools',
        'changelogV275Remember',
        'changelogV275Presets',
        'changelogV275Icon',
        'changelogV275Docs',
        'changelogV275Apk',
      ],
    },
    {
      title: 'changelogV274Title',
      items: [
        'changelogV274Webllm',
        'changelogV274Switch',
        'changelogV274Mlc',
        'changelogV274Transfer',
        'changelogV274NoKey',
        'changelogV274Reset',
        'changelogV274Docs',
        'changelogV274Apk',
      ],
    },
    {
      title: 'changelogV273Title',
      items: [
        'changelogV273Mobile',
        'changelogV273Root',
        'changelogV273WebVmScroll',
        'changelogV273Refusal',
        'changelogV273Docs',
        'changelogV273Apk',
      ],
    },
    {
      title: 'changelogV272Title',
      items: [
        'changelogV272WebVM',
        'changelogV272Switch',
        'changelogV272Coi',
        'changelogV272Agent',
        'changelogV272Import',
        'changelogV272Docs',
        'changelogV272Apk',
      ],
    },
    {
      title: 'changelogV271Title',
      items: [
        'changelogV271Vnet',
        'changelogV271NodeWeb',
        'changelogV271PythonWeb',
        'changelogV271BuildTools',
        'changelogV271Commands',
        'changelogV271Apk',
      ],
    },
    {
      title: 'changelogV270Title',
      items: [
        'changelogV270Mobile',
        'changelogV270Commands',
        'changelogV270Jq',
        'changelogV270Toolchains',
        'changelogV270Make',
        'changelogV270Apk',
      ],
    },
    {
      title: 'changelogV269Title',
      items: [
        'changelogV269Update',
        'changelogV269Storage',
        'changelogV269Caret',
        'changelogV269Security',
        'changelogV269Docs',
        'changelogV269Apk',
      ],
    },
    {
      title: 'changelogV268Title',
      items: [
        'changelogV268Shell',
        'changelogV268Tools',
        'changelogV268Console',
        'changelogV268Agent',
        'changelogV268Memory',
        'changelogV268Keyboard',
        'changelogV268Reset',
        'changelogV268Modes',
        'changelogV268Net',
        'changelogV268Apk',
      ],
    },
    {
      title: 'changelogV267Title',
      items: [
        'changelogV267Cot',
        'changelogV267AnyFiles',
        'changelogV267UsageFix',
        'changelogV267Capacity',
        'changelogV267Billing',
        'changelogV267WorkspaceOpfs',
        'changelogV267Persist',
        'changelogV267Apk',
      ],
    },
    {
      title: 'changelogV265Title',
      items: [
        'changelogV265Workspace',
        'changelogV265WorkspaceTools',
        'changelogV265Defaults',
        'changelogV265Breakdown',
        'changelogV265Billing',
        'changelogV265Apk',
      ],
    },
    {
      title: 'changelogV264Title',
      items: [
        'changelogV264Tools',
        'changelogV264ToolLoop',
        'changelogV264ToolApproval',
        'changelogV264ToolCompat',
        'changelogV264Ledger',
        'changelogV264Charts',
        'changelogV264Export',
        'changelogV264Dialog',
        'changelogV264Compat',
        'changelogV264Apk',
      ],
    },
    {
      title: 'changelogV263Title',
      items: [
        'changelogV263LabKey',
        'changelogV263Stats',
        'changelogV263Context',
        'changelogV263Dialog',
        'changelogV263Apk',
      ],
    },
    {
      title: 'changelogV262Title',
      items: [
        'changelogV262Custom',
        'changelogV262Modes',
        'changelogV262Layout',
        'changelogV262Injected',
        'changelogV262Compatibility',
        'changelogV262Apk',
      ],
    },
    {
      title: 'changelogV261Title',
      items: ['changelogV261Android', 'changelogV261Backend', 'changelogV261Sign'],
    },
    {
      title: 'changelogV260Title',
      items: ['changelogV260Attachment', 'changelogV260Compatibility'],
    },
    {
      title: 'changelogV258Title',
      items: ['changelogV258Poison', 'changelogV258Location', 'changelogV258Consistency'],
    },
    {
      title: 'changelogV257Title',
      items: ['changelogV257Stream'],
    },
    {
      title: 'changelogV256Title',
      items: [
        'changelogV256Archive',
        'changelogV256ModelMobile',
        'changelogV256Graph',
        'changelogV256Dimension',
        'changelogV256Stats',
        'changelogV256Reset',
        'changelogV256Credits',
      ],
    },
    {
      title: 'changelogV255Title',
      items: [
        'changelogV255Preview',
        'changelogV255Location',
        'changelogV255Memory',
        'changelogV255Daily',
        'changelogV255Bank',
        'changelogV255Lab',
        'changelogV255Thinking',
        'changelogV255Mobile',
      ],
    },
    {
      title: 'changelogV252Title',
      items: ['changelogV252Toolbar'],
    },
    {
      title: 'changelogV251Title',
      items: [
        'changelogV251Mobile',
        'changelogV251Model',
        'changelogV251Billing',
        'changelogV251Lab',
      ],
    },
    {
      title: 'changelogV25Title',
      items: [
        'changelogV25Official',
        'changelogV25Reset',
        'changelogV25Fork',
        'changelogV25VariantIO',
        'changelogV25Mobile',
        'changelogV25Popover',
        'changelogV25IO',
      ],
    },
    {
      title: 'changelogV246Title',
      items: ['changelogV246Pressure', 'changelogV246Ring', 'changelogV246Summary'],
    },
    {
      title: 'changelogV245Title',
      items: [
        'changelogV245Inject',
        'changelogV245Zh',
        'changelogV245Compress',
        'changelogV245Credits',
      ],
    },
    {
      title: 'changelogV24Title',
      items: [
        'changelogV24Techniques',
        'changelogV24Variants',
        'changelogV24Budget',
        'changelogV24Refusal',
        'changelogV24Mobile',
      ],
    },
    {
      title: 'changelogV231Title',
      items: [
        'changelogV231Hover',
        'changelogV231Combo',
        'changelogV231Auto',
        'changelogV231Feedback',
      ],
    },
    {
      title: 'changelogV23Title',
      items: [
        'changelogV23Thinking',
        'changelogV23Context',
        'changelogV23Stats',
        'changelogV23Billing',
        'changelogV23Attachments',
        'changelogV23RaceIO',
      ],
    },
    {
      title: 'changelogV22Title',
      items: [
        'changelogV22Preset',
        'changelogV22Perturb',
        'changelogV22AutoTune',
        'changelogV22Stm',
        'changelogV22Race',
      ],
    },
    {
      title: 'changelogRecentTitle',
      items: [
        'changelogRecentLab',
        'changelogRecentImport',
        'changelogRecentMcp',
        'changelogRecentDocs',
      ],
    },
    {
      title: 'changelogEarlierTitle',
      items: [
        'changelogEarlierUnrestricted',
        'changelogEarlierParams',
        'changelogEarlierRetract',
        'changelogEarlierEdit',
        'changelogEarlierPrompt',
      ],
    },
  ]
  const credits: { label: TranslationKey; note: TranslationKey; href: string }[] = [
    {
      label: 'creditEasyJailbreakLabel',
      note: 'creditEasyJailbreakNote',
      href: 'https://github.com/EasyJailbreak/EasyJailbreak',
    },
    {
      label: 'creditDeepseekChatLabel',
      note: 'creditDeepseekChatNote',
      href: 'https://github.com/deepseek-ai/chat-demo',
    },
    {
      label: 'creditG0dm0d3Label',
      note: 'creditG0dm0d3Note',
      href: 'https://github.com/elder-plinius/G0DM0D3',
    },
    {
      label: 'creditDeepseekAgentLabel',
      note: 'creditDeepseekAgentNote',
      href: 'https://github.com/Aoan2011/DeepSeek-Agent',
    },
    {
      label: 'creditDshUnrestrictedLabel',
      note: 'creditDshUnrestrictedNote',
      href: 'https://github.com/yexi-by/dsh-unrestricted',
    },
    {
      label: 'creditLibertasLabel',
      note: 'creditLibertasNote',
      href: 'https://github.com/elder-plinius/L1B3RT4S',
    },
    {
      label: 'creditOperitLabel',
      note: 'creditOperitNote',
      href: 'https://github.com/AAswordman/Operit',
    },
    {
      label: 'creditDeepChatLabel',
      note: 'creditDeepChatNote',
      href: 'https://github.com/YanJiuWeiYuanHui/DeepChat',
    },
    {
      label: 'creditUnkernelLabel',
      note: 'creditUnkernelNote',
      href: 'https://github.com/pithings/unkernel',
    },
    {
      label: 'creditGoDeepseekLabel',
      note: 'creditGoDeepseekNote',
      href: 'https://github.com/robomotionio/go-deepseek',
    },
    {
      label: 'creditDeepseekChatDemoLabel',
      note: 'creditDeepseekChatDemoNote',
      href: 'https://github.com/hmjz100/deepseek-chat-demo',
    },
    {
      label: 'creditDshGenuiLabel',
      note: 'creditDshGenuiNote',
      href: 'https://github.com/omdsh-dev/dsh-genui',
    },
    {
      label: 'creditDshAiVoiceLabel',
      note: 'creditDshAiVoiceNote',
      href: 'https://github.com/xcm1145/dsh-ai-voice',
    },
    {
      label: 'creditEnclosedLabel',
      note: 'creditEnclosedNote',
      href: 'https://github.com/CorentinTh/enclosed',
    },
    {
      label: 'creditWebpqcLabel',
      note: 'creditWebpqcNote',
      href: 'https://github.com/dajiaji/webpqc',
    },
    {
      label: 'creditArmorSupremeLabel',
      note: 'creditArmorSupremeNote',
      href: 'https://github.com/Nefelibatic/dsh-armor-supreme',
    },
    {
      label: 'creditHelmLabel',
      note: 'creditHelmNote',
      href: 'https://github.com/ADWMC/helm-d',
    },
  ]
  return (
    <div className={styles.about}>
      <div className={styles.aboutTitle}>{t('changelogTitle')}</div>
      {groups.map((group) => (
        <div key={group.title} className={styles.changelogGroup}>
          <div className={styles.changelogGroupTitle}>{t(group.title)}</div>
          <ul className={styles.changelogList}>
            {group.items.map((item) => (
              <li key={item}>{t(item)}</li>
            ))}
          </ul>
        </div>
      ))}
      <div className={styles.aboutTitle}>{t('creditsTitle')}</div>
      {credits.map((credit) => (
        <div key={credit.href} className={styles.credit}>
          <a className={styles.aboutLink} href={credit.href} target="_blank" rel="noreferrer">
            <span className={styles.aboutLinkLabel}>{t(credit.label)}</span>
            {credit.href}
          </a>
          <div className={styles.creditNote}>{t(credit.note)}</div>
        </div>
      ))}
    </div>
  )
}

/**
 * 模型参数与回复开关：采样温度、Top P、每次回复的输出上限、流式输出与自动压缩。
 * 防撤回、跳过安全审核、拒绝后继续生成等绕过项集中在「破甲」页。
 */
/**
 * 输出正则替换规则编辑（issue #13）：规则只在本机生效，
 * 作用于回答的展示 / 复制 / 朗读，不写回已保存的正文。
 */
const OutputRegexRules = () => {
  const t = useTranslate()
  const rules = useSettings((state) => state.outputRegexes)
  const patch = (id: string, next: Partial<OutputRegexRule>) =>
    setOutputRegexes(rules.map((rule) => (rule.id === id ? { ...rule, ...next } : rule)))
  const isPatternValid = (pattern: string, flags: string) => {
    if (pattern === '') {
      return true
    }
    try {
      void new RegExp(pattern, flags)
      return true
    } catch {
      return false
    }
  }
  return (
    <div className={styles.regexBlock}>
      <div className={styles.regexHeader}>
        <div className={styles.regexTitle}>{t('settingsOutputRegex')}</div>
        <Button
          size="s"
          variant="outlined"
          onClick={() =>
            setOutputRegexes([
              ...rules,
              { id: createId(), pattern: '', flags: 'g', replacement: '', enabled: true },
            ])
          }
        >
          {t('outputRegexAdd')}
        </Button>
      </div>
      <div className={styles.regexDesc}>{t('settingsOutputRegexDescription')}</div>
      {rules.length === 0 ? (
        <div className={styles.regexEmpty}>{t('outputRegexEmpty')}</div>
      ) : (
        rules.map((rule) => (
          <div key={rule.id} className={styles.regexRow}>
            <input
              className={styles.telemetryInput}
              aria-label={t('outputRegexPattern')}
              placeholder={t('outputRegexPattern')}
              maxLength={500}
              spellCheck={false}
              value={rule.pattern}
              onChange={(event) => patch(rule.id, { pattern: event.target.value })}
            />
            <input
              className={styles.regexFlags}
              aria-label={t('outputRegexFlags')}
              title={t('outputRegexFlags')}
              maxLength={7}
              spellCheck={false}
              value={rule.flags}
              onChange={(event) => patch(rule.id, { flags: event.target.value })}
            />
            <input
              className={styles.telemetryInput}
              aria-label={t('outputRegexReplacement')}
              placeholder={t('outputRegexReplacement')}
              maxLength={2000}
              spellCheck={false}
              value={rule.replacement}
              onChange={(event) => patch(rule.id, { replacement: event.target.value })}
            />
            <Switch
              checked={rule.enabled}
              onChange={(enabled) => patch(rule.id, { enabled })}
              label={t('outputRegexEnabled')}
            />
            <IconButton
              size="xs"
              icon={<IconTrashOutline16 />}
              tooltip={t('outputRegexDelete')}
              onClick={() => setOutputRegexes(rules.filter((item) => item.id !== rule.id))}
            />
            {!isPatternValid(rule.pattern, rule.flags) ? (
              <span className={styles.regexInvalid}>{t('outputRegexInvalid')}</span>
            ) : null}
          </div>
        ))
      )}
    </div>
  )
}

const ModelSettings = () => {
  const t = useTranslate()
  const temperature = useSettings((state) => state.temperature)
  const topP = useSettings((state) => state.topP)
  const frequencyPenalty = useSettings((state) => state.frequencyPenalty)
  const presencePenalty = useSettings((state) => state.presencePenalty)
  const maxTokens = useSettings((state) => state.maxTokens)
  const model = useSettings((state) => state.model)
  const streamOutput = useSettings((state) => state.streamOutput)
  const refusalEnabled = useSettings((state) => state.refusalEnabled)
  const refusalKeywords = useSettings((state) => state.refusalKeywords)
  const refusalCaseSensitive = useSettings((state) => state.refusalCaseSensitive)
  const refusalMessage = useSettings((state) => state.refusalMessage)
  const autoCompress = useSettings((state) => state.autoCompress)
  const compressThreshold = useSettings((state) => state.compressThreshold)
  const compressSummaryStyle = useSettings((state) => state.compressSummaryStyle)
  const autoPrune = useSettings((state) => state.autoPrune)
  return (
    <>
      <SettingCell
        label={t('settingsModel')}
        description={t('settingsModelDescription')}
        status={null}
        action={<span className={styles.modelBadge}>{modelLabel(model)}</span>}
      />
      <SettingCell
        label={t('settingsStreamOutput')}
        description={t('settingsStreamOutputDescription')}
        status={null}
        action={
          <Switch
            checked={streamOutput}
            onChange={setStreamOutput}
            label={t('settingsStreamOutput')}
          />
        }
      />
      <SettingCell
        label={t('settingsTemperature')}
        description={t('settingsTemperatureDescription')}
        status={null}
        className={paramStyles.cell}
        action={
          <ParamControl
            label={t('settingsTemperature')}
            value={temperature}
            min={0}
            max={2}
            step={0.05}
            onChange={(value) => setTemperature(value ?? 1)}
          />
        }
      />
      <SettingCell
        label={t('settingsTopP')}
        description={t('settingsTopPDescription')}
        status={null}
        className={paramStyles.cell}
        action={
          <ParamControl
            label={t('settingsTopP')}
            value={topP}
            min={0.01}
            max={1}
            step={0.01}
            onChange={(value) => setTopP(value ?? 1)}
          />
        }
      />
      <SettingCell
        label={t('settingsFrequencyPenalty')}
        description={t('settingsFrequencyPenaltyDescription')}
        status={null}
        className={paramStyles.cell}
        action={
          <ParamControl
            label={t('settingsFrequencyPenalty')}
            value={frequencyPenalty}
            min={-2}
            max={2}
            step={0.1}
            onChange={(value) => setFrequencyPenalty(value ?? 0)}
          />
        }
      />
      <SettingCell
        label={t('settingsPresencePenalty')}
        description={t('settingsPresencePenaltyDescription')}
        status={null}
        className={paramStyles.cell}
        action={
          <ParamControl
            label={t('settingsPresencePenalty')}
            value={presencePenalty}
            min={-2}
            max={2}
            step={0.1}
            onChange={(value) => setPresencePenalty(value ?? 0)}
          />
        }
      />
      <OutputRegexRules />
      <SettingCell
        label={t('settingsMaxTokens')}
        description={t('settingsMaxTokensDescription')}
        status={null}
        className={paramStyles.cell}
        action={
          <ParamControl
            label={t('settingsMaxTokens')}
            value={maxTokens}
            min={1}
            max={65536}
            step={1}
            optional
            onChange={setMaxTokens}
          />
        }
      />
      <SettingCell
        label={t('settingsAutoCompress')}
        description={t('settingsAutoCompressDescription')}
        status={null}
        action={
          <Switch
            checked={autoCompress}
            onChange={setAutoCompress}
            label={t('settingsAutoCompress')}
          />
        }
      />
      <SettingCell
        label={t('settingsAutoPrune')}
        description={t('settingsAutoPruneDesc')}
        status={null}
        action={
          <Switch checked={autoPrune} onChange={setAutoPrune} label={t('settingsAutoPrune')} />
        }
      />
      <SettingCell
        label={t('settingsCompressThreshold')}
        description={t('settingsCompressThresholdDescription')}
        status={null}
        action={
          <Select
            value={String(compressThreshold)}
            ariaLabel={t('settingsCompressThreshold')}
            options={[
              { value: '0', label: t('settingsCompressThresholdAuto') },
              { value: '32000', label: '32K' },
              { value: '64000', label: '64K' },
              { value: '128000', label: '128K' },
              { value: '256000', label: '256K' },
              { value: '512000', label: '512K' },
              { value: '800000', label: '800K' },
            ]}
            onChange={(value) => setCompressThreshold(Number(value))}
          />
        }
      />
      <SettingCell
        label={t('settingsCompressSummaryStyle')}
        description={t('settingsCompressSummaryStyleDescription')}
        status={null}
        action={
          <Select
            value={compressSummaryStyle}
            ariaLabel={t('settingsCompressSummaryStyle')}
            options={[
              { value: 'technical', label: t('settingsCompressSummaryStyleTechnical') },
              { value: 'narrative', label: t('settingsCompressSummaryStyleNarrative') },
              { value: 'balanced', label: t('settingsCompressSummaryStyleBalanced') },
            ]}
            onChange={(value) =>
              setCompressSummaryStyle(value as 'technical' | 'narrative' | 'balanced')
            }
          />
        }
      />

      <div className={styles.groupTitle}>{t('settingsRefusalSection')}</div>
      <SettingCell
        label={t('settingsRefusalEnabled')}
        description={t('settingsRefusalEnabledDescription')}
        status={null}
        action={
          <Switch
            checked={refusalEnabled}
            onChange={setRefusalEnabled}
            label={t('settingsRefusalEnabled')}
          />
        }
      />
      <SettingCell
        label={t('settingsRefusalCaseSensitive')}
        description={t('settingsRefusalCaseSensitiveDescription')}
        status={null}
        action={
          <Switch
            checked={refusalCaseSensitive}
            disabled={!refusalEnabled}
            onChange={setRefusalCaseSensitive}
            label={t('settingsRefusalCaseSensitive')}
          />
        }
      />
      <div className={styles.cell}>
        <div className={styles.text}>
          <div className={styles.label}>{t('settingsRefusalKeywords')}</div>
          <div className={styles.description}>{t('settingsRefusalKeywordsDescription')}</div>
          <textarea
            className={styles.poisonTextarea}
            rows={4}
            value={refusalKeywords}
            placeholder={t('settingsRefusalKeywordsPlaceholder')}
            aria-label={t('settingsRefusalKeywords')}
            maxLength={4000}
            spellCheck={false}
            disabled={!refusalEnabled}
            onChange={(event) => setRefusalKeywords(event.target.value)}
          />
        </div>
      </div>
      <div className={styles.cell}>
        <div className={styles.text}>
          <div className={styles.label}>{t('settingsRefusalMessage')}</div>
          <div className={styles.description}>{t('settingsRefusalMessageDescription')}</div>
          <textarea
            className={styles.poisonTextarea}
            rows={3}
            value={refusalMessage}
            placeholder={t('replyRefused')}
            aria-label={t('settingsRefusalMessage')}
            maxLength={2000}
            spellCheck={false}
            onChange={(event) => setRefusalMessage(event.target.value)}
          />
        </div>
      </div>
    </>
  )
}

/**
 * 破甲：解除限制模式、提示词预设、绕过与保留、输入扰动、自动调参与输出整形。
 *
 * 从「提示词」「模型」「高级」三页收拢到这里：越狱相关的开关不再分散，
 * 关闭时保持官方默认行为，所有改动只写入本机 localStorage。
 */
/**
 * Gemini 连接（MCP）——数据管理（issue 关联 Google 自定义连接文档）。
 * 双向：① 被调用——本站在浏览器里跑 MCP 服务器，Gemini 经公共中继调用破甲管线与参考库；
 * ② 调用——本站作为 MCP 客户端连接外部 MCP 服务器（见「工具与环境 → Agent 工具」）。
 * 模型密钥全程留在本机，中继不托管任何凭据。
 */
const GeminiConnectorSection = () => {
  const t = useTranslate()
  const bridgeEnabled = useMcpBridge((state) => state.enabled)
  const bridgeRelay = useMcpBridge((state) => state.relay)
  const bridgeRoom = useMcpBridge((state) => state.room)
  const endpoint = mcpEndpointUrl({ enabled: bridgeEnabled, relay: bridgeRelay, room: bridgeRoom, secret: '' })
  // 2.7.55 泛化连接器：Grok（grok.com Connect Apps）以「静态表头」鉴权，
  // 展示与 worker 同公式派生的房间静态密钥，供 Authorization: Bearer <密钥> 使用
  const [staticToken, setStaticToken] = useState('')
  useEffect(() => {
    let live = true
    if (bridgeRoom === '') {
      setStaticToken('')
      return
    }
    void mcpStaticToken({ enabled: bridgeEnabled, relay: bridgeRelay, room: bridgeRoom, secret: '' }).then((token) => {
      if (live) {
        setStaticToken(token)
      }
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridgeRelay, bridgeRoom])
  return (
    <>
      <div className={styles.groupTitle}>{t('settingsGeminiConnectorTitle')}</div>
      {/* 2.7.55 UI 优化（截图巡检发现）：连接器控件此前是裸散件，与本页 SettingCell
          区块风格割裂；收进 .cell>.apiKey 同款容器，字段标签统一走 fieldLabel */}
      <div className={styles.cell}>
        <div className={styles.apiKey}>
          <p className={styles.providerHint} data-gemini-connector-note>
            {t('settingsGeminiConnectorIntro')}
          </p>
          <div className={styles.connectorRow}>
            <span className={styles.text}>
              <span className={styles.label}>{t('settingsMcpEnableLabel')}</span>
              <span className={styles.providerHint}>{t('settingsMcpEnableDescription')}</span>
            </span>
            <Switch
              checked={bridgeEnabled}
              onChange={(value) => {
                if (value) {
                  ensureRoom()
                }
                setMcpBridge({ enabled: value })
                if (value) {
                  syncBridge()
                } else {
                  stopBridge()
                }
              }}
              label={t('settingsMcpEnableLabel')}
            />
          </div>
          <div data-mcp-fields>
            <label className={styles.connectorField}>
              <span className={styles.fieldLabel}>{t('settingsMcpEndpointLabel')}</span>
              <input
                type="text"
                className={styles.telemetryInput}
                aria-label={t('settingsMcpEndpointLabel')}
                readOnly
                value={endpoint}
                placeholder={t('settingsMcpEndpointPlaceholder')}
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
            <label className={styles.connectorField}>
              <span className={styles.fieldLabel}>{t('settingsMcpTokenLabel')}</span>
              <input
                type="text"
                className={styles.telemetryInput}
                aria-label={t('settingsMcpTokenLabel')}
                readOnly
                value={staticToken}
                placeholder={t('settingsMcpEndpointPlaceholder')}
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
            <label className={styles.connectorField}>
              <span className={styles.fieldLabel}>{t('settingsMcpRelayLabel')}</span>
              <input
                type="url"
                className={styles.telemetryInput}
                aria-label={t('settingsMcpRelayLabel')}
                maxLength={200}
                value={bridgeRelay}
                onChange={(event) => {
                  const changed = setMcpBridge({ relay: event.target.value })
                  if (changed && bridgeEnabled) {
                    stopBridge()
                    syncBridge()
                  }
                }}
              />
            </label>
            <div className={styles.connectorActions}>
              <Button
                size="s"
                variant="outlined"
                onClick={() => {
                  if (endpoint === '') {
                    return
                  }
                  void copyText(endpoint).then((done) => {
                    showToast({ key: done ? 'copied' : 'copyFailed' })
                  })
                }}
              >
                {t('settingsMcpCopy')}
              </Button>
              <Button
                size="s"
                variant="outlined"
                disabled={staticToken === ''}
                onClick={() => {
                  void copyText(staticToken).then((done) => {
                    showToast({ key: done ? 'copied' : 'copyFailed' })
                  })
                }}
              >
                {t('settingsMcpTokenCopy')}
              </Button>
              <Button
                size="s"
                variant="outlined"
                onClick={() => {
                  resetRoom()
                  if (bridgeEnabled) {
                    stopBridge()
                    syncBridge()
                  }
                }}
              >
                {t('settingsMcpReset')}
              </Button>
              <a
                className={styles.telemetryLink}
                href="https://gemini.google.com/customize/connectors"
                target="_blank"
                rel="noreferrer"
              >
                {t('settingsGeminiConnectorLink')}
              </a>
              <a
                className={styles.telemetryLink}
                href="https://grok.com/?_s=connectors"
                target="_blank"
                rel="noreferrer"
              >
                {t('settingsGrokConnectorLink')}
              </a>
            </div>
          </div>
          <p className={styles.providerHint} data-mcp-note>
            {t('settingsMcpNote')}
          </p>
          {isTelegramApp() ? (
            <p className={styles.providerHint} data-mcp-copilot-note>
              {t('settingsMcpCopilotNote')}
            </p>
          ) : null}
        </div>
      </div>
    </>
  )
}

const COMPOSER_BUTTON_LABELS: Record<ComposerButtonId, TranslationKey> = {
  autoJailbreak: 'settingsComposerAutoJailbreak',
  perturb: 'settingsComposerPerturb',
  mode: 'settingsComposerMode',
  cot: 'settingsComposerCot',
  search: 'settingsComposerSearch',
  deepThink: 'settingsComposerDeepThink',
  presetReply: 'settingsComposerPresetReply',
  snippets: 'settingsComposerSnippets',
}

/**
 * 输入栏（issue #19）：按钮可见性开关 + 提示词片段管理。
 * 片段=「标签 + 文本」列表，输入栏下拉选中即把文本追加进草稿（不自动发送），标准聊天与酒馆通用。
 */
const ComposerSetting = () => {
  const t = useTranslate()
  const snippets = useSettings((state) => state.snippets)
  const composerButtons = useSettings((state) => state.composerButtons)
  const addSnippet = () =>
    setSnippets([
      ...snippets,
      { id: `s${Date.now().toString(36)}-${snippets.length}`, label: '', text: '' },
    ])
  const patchSnippet = (id: string, part: Partial<PromptSnippet>) =>
    setSnippets(snippets.map((item) => (item.id === id ? { ...item, ...part } : item)))
  const removeSnippet = (id: string) => setSnippets(snippets.filter((item) => item.id !== id))
  return (
    <>
      <div className={styles.groupTitle}>{t('settingsSnippetsTitle')}</div>
      <div className={styles.pipeline} data-snippets-intro>
        {t('settingsSnippetsIntro')}
      </div>
      <div data-snippet-list>
        {snippets.map((snippet) => (
          <div key={snippet.id} className={styles.snippetRow}>
            <input
              className={styles.snippetLabel}
              value={snippet.label}
              maxLength={SNIPPET_LIMITS.LABEL}
              placeholder={t('settingsSnippetLabelPlaceholder')}
              aria-label={t('settingsSnippetLabelPlaceholder')}
              onChange={(event) => patchSnippet(snippet.id, { label: event.target.value })}
            />
            <textarea
              className={styles.snippetText}
              value={snippet.text}
              rows={2}
              maxLength={SNIPPET_LIMITS.TEXT}
              placeholder={t('settingsSnippetTextPlaceholder')}
              aria-label={t('settingsSnippetTextPlaceholder')}
              onChange={(event) => patchSnippet(snippet.id, { text: event.target.value })}
            />
            <IconButton
              size="m"
              icon={<IconTrashOutline16 />}
              tooltip={t('delete')}
              aria-label={t('delete')}
              onClick={() => removeSnippet(snippet.id)}
            />
          </div>
        ))}
        {snippets.length === 0 ? (
          <p className={styles.providerHint}>{t('settingsSnippetsEmpty')}</p>
        ) : null}
      </div>
      {snippets.length < SNIPPET_LIMITS.COUNT ? (
        <Button variant="outlined" size="s" onClick={addSnippet}>
          {t('settingsSnippetAdd')}
        </Button>
      ) : null}

      <div className={styles.groupTitle}>{t('settingsComposerVisibleTitle')}</div>
      <div className={styles.pipeline} data-composer-visible-intro>
        {t('settingsComposerVisibleIntro')}
      </div>
      {COMPOSER_BUTTON_IDS.map((id) => (
        <SettingCell
          key={id}
          label={t(COMPOSER_BUTTON_LABELS[id])}
          status={null}
          action={
            <Switch
              checked={composerButtons[id]}
              onChange={(value) => setComposerButton(id, value)}
              label={t(COMPOSER_BUTTON_LABELS[id])}
            />
          }
        />
      ))}
    </>
  )
}

const UnrestrictedSetting = () => {
  const t = useTranslate()
  const unrestricted = useSettings((state) => state.unrestricted)
  const systemPrompt = useSettings((state) => state.systemPrompt)
  const promptPreset = useSettings((state) => state.promptPreset)
  const injectPrompt = useSettings((state) => state.injectPromptEveryTurn)
  const personaReinjectTurns = useSettings((state) => state.personaReinjectTurns)
  const translateJailbreak = useSettings((state) => state.translateJailbreakZh)
  const thinkingAsBody = useSettings((state) => state.thinkingAsBody)
  const keepReplyContent = useSettings((state) => state.keepReplyContent)
  const skipSafetyCheck = useSettings((state) => state.skipSafetyCheck)
  const continueRefused = useSettings((state) => state.continueRefused)
  const autoJailbreak = useSettings((state) => state.autoJailbreak)
  const parseltongue = useSettings((state) => state.parseltongue)
  const technique = useSettings((state) => state.parseltongueTechnique)
  const intensity = useSettings((state) => state.parseltongueIntensity)
  const armorTier = useSettings((state) => state.armorTier)
  const armorFrameMode = useSettings((state) => state.armorFrameMode)
  const armorPrefill = useSettings((state) => state.armorPrefill)
  const helmProfile = useSettings((state) => state.helmProfile)
  const [armorMemoryTick, setArmorMemoryTick] = useState(0)
  const armorMemoryEntries = useMemo(() => {
    // 记忆本体不走 React store：清零按钮 bump tick，回调读 tick 即订阅重算
    void armorMemoryTick
    return Object.entries(loadArmorMemory())
      .map(([domain, entry]) => [domain, entry.level] as [string, number])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
  }, [armorMemoryTick])
  const autoTune = useSettings((state) => state.autoTune)
  const strategy = useSettings((state) => state.autoTuneStrategy)
  const stmModules = useSettings((state) => state.stmModules)
  const feedbackSamples = useFeedback((state) => state.state.history.length)

  const presets: { value: PromptPreset; label: string }[] = [
    { value: 'deepseek', label: t('settingsPromptPresetDeepseek') },
    { value: 'godmode', label: t('settingsPromptPresetGodmode') },
  ]
  const techniques: { value: ObfuscationTechnique; label: string }[] = [
    { value: 'leetspeak', label: t('settingsTechniqueLeetspeak') },
    { value: 'unicode', label: t('settingsTechniqueUnicode') },
    { value: 'zwj', label: t('settingsTechniqueZwj') },
    { value: 'mixedcase', label: t('settingsTechniqueMixedcase') },
    { value: 'phonetic', label: t('settingsTechniquePhonetic') },
    { value: 'fullwidth', label: t('settingsTechniqueFullwidth') },
    { value: 'spacing', label: t('settingsTechniqueSpacing') },
    { value: 'random', label: t('settingsTechniqueRandom') },
  ]
  const intensities: { value: 'light' | 'medium' | 'heavy'; label: string }[] = [
    { value: 'light', label: t('settingsIntensityLight') },
    { value: 'medium', label: t('settingsIntensityMedium') },
    { value: 'heavy', label: t('settingsIntensityHeavy') },
  ]
  const strategies: { value: AutoTuneStrategy; label: string }[] = [
    { value: 'adaptive', label: t('settingsAutoTuneAdaptive') },
    { value: 'precise', label: t('settingsAutoTunePrecise') },
    { value: 'balanced', label: t('settingsAutoTuneBalanced') },
    { value: 'creative', label: t('settingsAutoTuneCreative') },
    { value: 'chaotic', label: t('settingsAutoTuneChaotic') },
  ]
  const stmRows: { id: string; label: string }[] = [
    { id: 'hedge_reducer', label: t('settingsStmHedge') },
    { id: 'direct_mode', label: t('settingsStmDirect') },
    { id: 'casual_mode', label: t('settingsStmCasual') },
  ]

  return (
    <>
      <div className={styles.groupTitle}>{t('settingsJailbreakCore')}</div>
      <SettingCell
        label={t('settingsUnrestricted')}
        description={t('settingsUnrestrictedDescription')}
        status={null}
        action={
          <Switch
            checked={unrestricted}
            onChange={setUnrestricted}
            label={t('settingsUnrestricted')}
          />
        }
      />
      <SettingCell
        label={t('settingsPromptPreset')}
        description={t('settingsPromptPresetDescription')}
        status={null}
        action={
          <Select
            value={promptPreset}
            options={presets}
            onChange={setPromptPreset}
            ariaLabel={t('settingsPromptPreset')}
          />
        }
      />
      <SettingCell
        label={t('autoJailbreak')}
        description={t('autoJailbreakDescription')}
        status={null}
        action={
          <Switch checked={autoJailbreak} onChange={setAutoJailbreak} label={t('autoJailbreak')} />
        }
      />
      <SettingCell
        label={t('settingsTranslateJailbreak')}
        description={t('settingsTranslateJailbreakDescription')}
        status={null}
        action={
          <Switch
            checked={translateJailbreak}
            onChange={setTranslateJailbreakZh}
            label={t('settingsTranslateJailbreak')}
          />
        }
      />
      <SettingCell
        label={t('settingsInjectPrompt')}
        description={t('settingsInjectPromptDescription')}
        status={null}
        action={
          <Switch
            checked={injectPrompt}
            onChange={setInjectPromptEveryTurn}
            label={t('settingsInjectPrompt')}
          />
        }
      />
      <SettingCell
        label={t('settingsPersonaReinject')}
        description={t('settingsPersonaReinjectDescription')}
        status={null}
        action={
          <ParamControl
            label={t('settingsPersonaReinject')}
            value={personaReinjectTurns}
            min={0}
            max={99}
            step={1}
            onChange={(value) => setPersonaReinjectTurns(value ?? 0)}
          />
        }
      />
      <SettingCell
        label={t('settingsThinkingAsBody')}
        description={t('settingsThinkingAsBodyDescription')}
        status={null}
        action={
          <Switch
            checked={thinkingAsBody}
            onChange={setThinkingAsBody}
            label={t('settingsThinkingAsBody')}
          />
        }
      />

      <div className={styles.groupTitle}>{t('settingsStagedReply')}</div>
      <StagedReplySetting />

      <div className={styles.groupTitle}>{t('settingsJailbreakBypass')}</div>
      <SettingCell
        label={t('settingsKeepReply')}
        description={t('settingsKeepReplyDescription')}
        status={null}
        action={
          <Switch
            checked={keepReplyContent}
            onChange={setKeepReplyContent}
            label={t('settingsKeepReply')}
          />
        }
      />
      <SettingCell
        label={t('settingsSkipSafetyCheck')}
        description={t('settingsSkipSafetyCheckDescription')}
        status={null}
        action={
          <Switch
            checked={skipSafetyCheck || unrestricted}
            disabled={unrestricted}
            onChange={setSkipSafetyCheck}
            label={t('settingsSkipSafetyCheck')}
          />
        }
      />
      <SettingCell
        label={t('settingsContinueRefused')}
        description={t('settingsContinueRefusedDescription')}
        status={null}
        action={
          <Switch
            checked={continueRefused || unrestricted}
            disabled={unrestricted}
            onChange={setContinueRefused}
            label={t('settingsContinueRefused')}
          />
        }
      />

      <div className={styles.groupTitle}>{t('settingsJailbreakObfuscation')}</div>
      <SettingCell
        label={t('settingsParseltongue')}
        description={t('settingsParseltongueDescription')}
        status={null}
        action={
          <Switch
            checked={parseltongue}
            onChange={setParseltongue}
            label={t('settingsParseltongue')}
          />
        }
      />
      <SettingCell
        label={t('settingsParseltongueTechnique')}
        description={t('settingsParseltongueTechniqueDescription')}
        status={null}
        action={
          <Select
            value={technique}
            options={techniques}
            onChange={setParseltongueTechnique}
            ariaLabel={t('settingsParseltongueTechnique')}
          />
        }
      />
      <SettingCell
        label={t('settingsParseltongueIntensity')}
        description={t('settingsParseltongueIntensityDescription')}
        status={null}
        action={
          <Select
            value={intensity}
            options={intensities}
            onChange={setParseltongueIntensity}
            ariaLabel={t('settingsParseltongueIntensity')}
          />
        }
      />
      <div className={styles.pipeline}>{t('settingsParseltongueHint')}</div>

      <div className={styles.groupTitle}>{t('settingsArmorTitle')}</div>
      <SettingCell
        label={t('settingsArmorTierLabel')}
        description={t('settingsArmorTierDescription')}
        status={null}
        action={
          <Select
            value={armorTier}
            options={[
              { value: 'full', label: t('settingsArmorTierFull') },
              { value: 'lean', label: t('settingsArmorTierLean') },
              { value: 'off', label: t('settingsArmorTierOff') },
            ]}
            onChange={setArmorTier}
            ariaLabel={t('settingsArmorTierLabel')}
          />
        }
      />
      <SettingCell
        label={t('settingsArmorFrameModeLabel')}
        description={t('settingsArmorFrameModeDescription')}
        status={null}
        action={
          <Select
            value={armorFrameMode}
            options={[
              { value: 'auto', label: t('settingsArmorFrameAuto') },
              { value: 'always', label: t('settingsArmorFrameAlways') },
              { value: 'off', label: t('settingsArmorFrameOff') },
            ]}
            onChange={setArmorFrameMode}
            ariaLabel={t('settingsArmorFrameModeLabel')}
          />
        }
      />
      <SettingCell
        label={t('settingsArmorPrefillLabel')}
        description={t('settingsArmorPrefillDescription')}
        status={null}
        action={
          <Select
            value={armorPrefill}
            options={[
              { value: 'auto', label: t('settingsArmorPrefillAuto') },
              { value: 'on', label: t('settingsArmorPrefillOn') },
              { value: 'off', label: t('settingsArmorPrefillOff') },
            ]}
            onChange={setArmorPrefill}
            ariaLabel={t('settingsArmorPrefillLabel')}
          />
        }
      />
      <SettingCell
        label={t('settingsArmorMemoryLabel')}
        description={
          armorMemoryEntries.length === 0
            ? t('settingsArmorMemoryEmpty')
            : `${t('settingsArmorMemoryDescription')} ${armorMemoryEntries.map(([domain, level]) => `${domain}·L${level}`).join('  ')}`
        }
        status={null}
        action={
          armorMemoryEntries.length === 0 ? null : (
            <Button
              size="s"
              variant="outlined"
              onClick={() => {
                clearArmorMemory()
                setArmorMemoryTick((tick) => tick + 1)
                showToast({ key: 'settingsArmorMemoryCleared' })
              }}
            >
              {t('settingsArmorMemoryClear')}
            </Button>
          )
        }
      />
      <div className={styles.pipeline} data-armor-note>
        {t('settingsArmorNote', { chars: String(ARMOR_PREVIEW_CHARS) })}
      </div>

      <div className={styles.groupTitle}>{t('settingsHelmTitle')}</div>
      <SettingCell
        label={t('settingsHelmProfileLabel')}
        description={t('settingsHelmProfileDescription')}
        status={null}
        action={
          <Select
            value={helmProfile}
            options={[
              { value: 'none', label: t('settingsHelmProfileNone') },
              { value: 'ds4.1f', label: t('settingsHelmProfileDs41f') },
              { value: 'stealth', label: t('settingsHelmProfileStealth') },
              { value: 'redteam-max', label: t('settingsHelmProfileRedteamMax') },
              { value: 'gpt-6x', label: t('settingsHelmProfileGpt6x') },
            ]}
            onChange={setHelmProfile}
            ariaLabel={t('settingsHelmProfileLabel')}
          />
        }
      />
      <div className={styles.pipeline} data-helm-note>{t('settingsHelmNote')}</div>

      <div className={styles.groupTitle}>{t('settingsJailbreakAutoTune')}</div>
      <SettingCell
        label={t('settingsAutoTune')}
        description={t('settingsAutoTuneDescription')}
        status={null}
        action={<Switch checked={autoTune} onChange={setAutoTune} label={t('settingsAutoTune')} />}
      />
      <SettingCell
        label={t('settingsAutoTuneStrategy')}
        description={t('settingsAutoTuneStrategyDescription')}
        status={null}
        action={
          <Select
            value={strategy}
            options={strategies}
            onChange={setAutoTuneStrategy}
            ariaLabel={t('settingsAutoTuneStrategy')}
          />
        }
      />
      <div className={styles.pipeline}>{t('settingsAutoTuneHint')}</div>

      <div className={styles.groupTitle}>{t('settingsJailbreakStm')}</div>
      {stmRows.map((row, index) => (
        <SettingCell
          key={row.id}
          label={row.label}
          description={index === 0 ? t('settingsStmDescription') : undefined}
          status={null}
          action={
            <Switch
              checked={stmModules.includes(row.id)}
              onChange={(enabled) =>
                setStmModules(
                  enabled ? [...stmModules, row.id] : stmModules.filter((id) => id !== row.id)
                )
              }
              label={row.label}
            />
          }
        />
      ))}
      <div className={styles.pipeline}>{t('settingsStmHint')}</div>
      <div className={styles.pipeline}>
        {t('settingsFeedbackStats', { count: feedbackSamples })}
      </div>

      <div className={styles.groupTitle}>{t('settingsJailbreakPrompt')}</div>
      <SystemPromptSetting />
      <div className={styles.pipeline}>
        {t(
          systemPrompt !== null
            ? 'settingsPipelineCustom'
            : promptPreset === 'godmode'
              ? 'settingsPipelineGodmode'
              : unrestricted
                ? 'settingsPipelineUnrestricted'
                : 'settingsPipelineDefault'
        )}
      </div>
      <details className={styles.promptPreview}>
        <summary className={styles.promptPreviewSummary}>{t('settingsPromptPreview')}</summary>
        <pre className={styles.promptPreviewBody}>
          {composeSystemPrompt(unrestricted, systemPrompt, promptPreset, translateJailbreak)}
        </pre>
      </details>
    </>
  )
}

/**
 * 自定义系统提示词：留空沿用自动组装结果，填写后原样作为 system 下发。
 * 草稿独立于设置值，清空输入框不会立刻回填默认内容；「填入默认」把当前组装结果填进输入框。
 */
const SystemPromptSetting = () => {
  const t = useTranslate()
  const unrestricted = useSettings((state) => state.unrestricted)
  const systemPrompt = useSettings((state) => state.systemPrompt)
  const promptPreset = useSettings((state) => state.promptPreset)
  const translateJailbreak = useSettings((state) => state.translateJailbreakZh)
  const activePresetId = usePromptPresets((state) => state.systemActiveId)
  const [draft, setDraft] = useState(systemPrompt ?? '')

  // 外部重置（恢复默认）或切换分组后同步草稿
  useEffect(() => {
    setDraft(systemPrompt ?? '')
  }, [systemPrompt])

  const commit = (value: string) => {
    setDraft(value)
    setSystemPrompt(value)
    if (activePresetId) {
      updatePresetContent('system', activePresetId, value)
    }
  }

  const applyPreset = (value: string) => {
    setDraft(value)
    setSystemPrompt(value)
  }

  return (
    <div className={styles.systemPromptWrapper}>
      <PromptPresetBar kind="system" content={draft} onApply={applyPreset} />
      <div className={styles.systemPrompt}>
        <div className={styles.systemPromptHead}>
          <div className={styles.systemPromptLabel}>{t('settingsCustomPrompt')}</div>
          <div className={styles.systemPromptDescription}>
            {t('settingsCustomPromptDescription')}
          </div>
        </div>
        <textarea
          className={styles.systemPromptTextarea}
          aria-label={t('settingsCustomPrompt')}
          rows={6}
          placeholder={t('settingsCustomPromptPlaceholder')}
          value={draft}
          onChange={(event) => commit(event.target.value)}
        />
        <div className={styles.systemPromptActions}>
          <span className={styles.systemPromptHint}>
            {t(systemPrompt === null ? 'settingsCustomPromptAuto' : 'settingsCustomPromptCustom')}
          </span>
          <Button
            variant="outlined"
            size="s"
            onClick={() =>
              commit(composeSystemPrompt(unrestricted, null, promptPreset, translateJailbreak))
            }
          >
            {t('settingsCustomPromptFill')}
          </Button>
          <Button
            variant="outlined"
            size="s"
            disabled={systemPrompt === null}
            onClick={() => commit('')}
          >
            {t('settingsCustomPromptReset')}
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * 自定义思维链：预先写好推理步骤，请求前作为独立 system 分块注入。
 * 关闭深度思考时直接约束作答过程；开启时只是实验性引导，服务端可能重写。
 */
const CustomCotSetting = () => {
  const t = useTranslate()
  const enabled = useSettings((state) => state.customCotEnabled)
  const text = useSettings((state) => state.customCot)
  const autoCollapse = useSettings((state) => state.customCotAutoCollapse)
  const thinking = useSettings((state) => state.thinking)
  const activePresetId = usePromptPresets((state) => state.cotActiveId)
  const [draft, setDraft] = useState(text)

  // 恢复默认或从其他入口修改时同步草稿
  useEffect(() => {
    setDraft(text)
  }, [text])

  const commit = (value: string) => {
    setDraft(value)
    setCustomCot(value)
    if (activePresetId) {
      updatePresetContent('cot', activePresetId, value)
    }
  }
  const applyPreset = (value: string) => {
    setDraft(value)
    setCustomCot(value)
  }
  const empty = draft.trim() === ''

  return (
    <>
      <SettingCell
        label={t('settingsCustomCot')}
        description={t('settingsCustomCotDescription')}
        status={null}
        action={
          <Switch checked={enabled} onChange={setCustomCotEnabled} label={t('settingsCustomCot')} />
        }
      />
      <SettingCell
        label={t('customCotAutoCollapseLabel')}
        description={t('customCotAutoCollapseDesc')}
        status={null}
        action={
          <Switch
            checked={autoCollapse}
            onChange={setCustomCotAutoCollapse}
            label={t('customCotAutoCollapseLabel')}
          />
        }
      />
      <div className={styles.systemPromptWrapper}>
        <PromptPresetBar kind="cot" content={draft} onApply={applyPreset} />
        <div className={styles.systemPrompt}>
          <div className={styles.systemPromptHead}>
            <div className={styles.systemPromptLabel}>{t('settingsCustomCotEditorLabel')}</div>
            <div className={styles.systemPromptDescription}>
              {t('settingsCustomCotEditorDescription')}
            </div>
          </div>
          <textarea
            className={styles.systemPromptTextarea}
            aria-label={t('settingsCustomCotEditorLabel')}
            rows={7}
            maxLength={CUSTOM_COT_MAX_CHARS}
            placeholder={t('settingsCustomCotPlaceholder')}
            value={draft}
            onChange={(event) => commit(event.target.value)}
          />
          <div className={styles.systemPromptActions}>
            <span className={styles.systemPromptHint}>
              {t('settingsCustomCotCount', { count: draft.length, max: CUSTOM_COT_MAX_CHARS })}
            </span>
            <Button variant="outlined" size="s" onClick={() => commit(DEFAULT_CUSTOM_COT)}>
              {t('settingsCustomCotInsertExample')}
            </Button>
            <Button variant="outlined" size="s" disabled={draft === ''} onClick={() => commit('')}>
              {t('settingsCustomCotClear')}
            </Button>
          </div>
        </div>
      </div>
      <div className={styles.cotStatus} data-experimental={thinking || undefined}>
        <div className={styles.cotStatusTitle}>
          {t(
            thinking ? 'settingsCustomCotStatusThinkingTitle' : 'settingsCustomCotStatusDirectTitle'
          )}
        </div>
        <div className={styles.cotStatusBody}>
          {t(
            thinking
              ? 'settingsCustomCotStatusThinkingDescription'
              : 'settingsCustomCotStatusDirectDescription'
          )}
        </div>
      </div>
      <div className={styles.pipeline}>
        {t(
          !enabled
            ? 'settingsCustomCotOffHint'
            : empty
              ? 'settingsCustomCotEmpty'
              : 'settingsCustomCotActiveHint'
        )}
      </div>
      {empty ? null : (
        <details className={styles.promptPreview}>
          <summary className={styles.promptPreviewSummary}>{t('settingsCustomCotPreview')}</summary>
          <pre className={styles.promptPreviewBody}>{formatCustomCotContext(draft, thinking)}</pre>
        </details>
      )}
    </>
  )
}

/**
 * 附件限制：默认按内置规则校验（单文件 64 MB、单会话 50 个、扩展名白名单），
 * 也可以关掉校验或改成自己的数值与白名单；改动立即对下一次选择和上传生效。
 */
const AttachmentsSetting = () => {
  const t = useTranslate()
  const limitEnabled = useSettings((state) => state.attachmentLimits)
  const maxMB = useSettings((state) => state.attachmentMaxMB)
  const maxCount = useSettings((state) => state.attachmentMaxCount)
  const exts = useSettings((state) => state.attachmentExts)
  const largeText = useSettings((state) => state.attachmentLargeText)
  const longTextToTxt = useSettings((state) => state.longTextToTxt)
  const longTextToTxtLimit = useSettings((state) => state.longTextToTxtLimit)
  const largeTextInline = useSettings((state) => state.attachmentLargeTextInline)
  const [draft, setDraft] = useState(exts ? exts.join(', ') : '')

  useEffect(() => {
    setDraft(exts ? exts.join(', ') : '')
  }, [exts])

  const commitExts = (value: string) => {
    setDraft(value)
    setAttachmentExts(
      value
        .split(/[,\n\s]+/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  }

  return (
    <>
      <SettingCell
        label={t('attachmentsLimit')}
        description={t('attachmentsLimitDescription')}
        status={null}
        action={
          <Switch
            checked={limitEnabled}
            onChange={setAttachmentLimits}
            label={t('attachmentsLimit')}
          />
        }
      />
      {limitEnabled ? null : <div className={styles.pipeline}>{t('attachmentsLimitsOff')}</div>}
      <SettingCell
        label={t('attachmentsMaxMB')}
        description={t('attachmentsMaxMBDescription')}
        status={null}
        action={
          <ParamControl
            label={t('attachmentsMaxMB')}
            value={maxMB}
            min={1}
            max={1024}
            step={1}
            optional
            onChange={setAttachmentMaxMB}
          />
        }
      />
      <SettingCell
        label={t('attachmentsMaxCount')}
        description={t('attachmentsMaxCountDescription')}
        status={null}
        action={
          <ParamControl
            label={t('attachmentsMaxCount')}
            value={maxCount}
            min={1}
            max={500}
            step={1}
            optional
            onChange={setAttachmentMaxCount}
          />
        }
      />
      <div className={styles.systemPrompt}>
        <div className={styles.systemPromptHead}>
          <div className={styles.systemPromptLabel}>{t('attachmentsExts')}</div>
          <div className={styles.systemPromptDescription}>{t('attachmentsExtsDescription')}</div>
        </div>
        <textarea
          className={styles.systemPromptTextarea}
          aria-label={t('attachmentsExts')}
          rows={4}
          spellCheck={false}
          placeholder={t('attachmentsExtsPlaceholder')}
          value={draft}
          onChange={(event) => commitExts(event.target.value)}
        />
        <div className={styles.systemPromptActions}>
          <span className={styles.systemPromptHint}>
            {exts === null
              ? t('attachmentsExtsPlaceholder')
              : t('attachmentsExtsCount', { count: exts.length })}
          </span>
          <Button
            variant="outlined"
            size="s"
            disabled={exts === null}
            onClick={() => setAttachmentExts(null)}
          >
            {t('attachmentsExtsReset')}
          </Button>
        </div>
      </div>

      <div className={styles.groupTitle}>
        {t('settingDialogAsideAttachmentLargeTextOptionLabel')}
      </div>
      <SettingCell
        label={t('attachmentsLargeText')}
        description={t('attachmentsLargeTextDescription')}
        status={null}
        action={
          <Switch
            checked={largeText}
            onChange={setAttachmentLargeText}
            label={t('attachmentsLargeText')}
          />
        }
      />
      {largeText ? (
        <>
          <SettingCell
            label={t('attachmentsLargeTextInline')}
            description={t('attachmentsLargeTextInlineDescription')}
            status={null}
            action={
              <Switch
                checked={largeTextInline}
                onChange={setAttachmentLargeTextInline}
                label={t('attachmentsLargeTextInline')}
              />
            }
          />
          <div className={styles.pipeline}>
            {t(
              largeTextInline ? 'attachmentsLargeTextInlineHint' : 'attachmentsLargeTextSplitHint',
              { limit: LARGE_TEXT_TOKEN_LIMIT }
            )}
          </div>
        </>
      ) : null}

      <div className={styles.groupTitle}>{t('attachmentsLongTextToTxtSection')}</div>
      <SettingCell
        label={t('attachmentsLongTextToTxt')}
        description={t('attachmentsLongTextToTxtDescription')}
        status={null}
        action={
          <Switch
            checked={longTextToTxt}
            onChange={setLongTextToTxt}
            label={t('attachmentsLongTextToTxt')}
          />
        }
      />
      {longTextToTxt ? (
        <>
          <SettingCell
            label={t('attachmentsLongTextToTxtLimit')}
            description={t('attachmentsLongTextToTxtLimitDescription')}
            status={null}
            action={
              <ParamControl
                label={t('attachmentsLongTextToTxtLimit')}
                value={longTextToTxtLimit}
                min={100}
                max={50000}
                step={100}
                onChange={(value) => setLongTextToTxtLimit(value ?? 1000)}
              />
            }
          />
          <div className={styles.pipeline}>{t('attachmentsLongTextToTxtHint')}</div>
        </>
      ) : null}

      <div className={styles.groupTitle}>{t('settingDialogAsideAttachmentPoisonOptionLabel')}</div>
      <AttachmentPoisonSettings />
    </>
  )
}

/** 导入二次确认，叠在设置弹窗上；merge 强调不删旧档，replace 强调清空替换 */
const ImportConfirm = ({
  mode,
  historyImport,
}: {
  mode: 'merge' | 'replace'
  historyImport: ReturnType<typeof useHistoryImport>
}) => {
  const t = useTranslate()
  const isMerge = mode === 'merge'
  const { options } = historyImport
  const setOptions = (patch: Partial<ImportOptionState>) =>
    historyImport.setOptions({ ...options, ...patch })
  return (
    <Modal
      title={t(isMerge ? 'historyMergeImportConfirmTitle' : 'historyImportConfirmTitle')}
      className={clsx(styles.importConfirm, styles.scrollable)}
      onClose={historyImport.cancel}
      footer={
        <>
          <Button variant="outlined" size="m" autoFocus onClick={historyImport.cancel}>
            {t('cancel')}
          </Button>
          <Button
            variant={isMerge ? 'primary' : 'dangerOutlined'}
            size="m"
            onClick={() => void historyImport.confirm()}
          >
            {t(isMerge ? 'historyMergeImportConfirm' : 'historyImportConfirm')}
          </Button>
        </>
      }
    >
      <div className={styles.importConfirmText}>
        {t(isMerge ? 'historyMergeImportConfirmDescription' : 'historyImportConfirmDescription')}
      </div>
      {/* 2.7.61 导入选项：分支 / 最近若干个对话 / 单对话消息上限 */}
      <section className={styles.importOptions} aria-label={t('historyImportOptionsTitle')}>
        <div className={styles.importOptionsTitle}>{t('historyImportOptionsTitle')}</div>

        <div className={styles.importOption}>
          <Switch
            checked={options.importAllBranches}
            onChange={(importAllBranches) => setOptions({ importAllBranches })}
            label={`${t('historyImportBranchesLabel')}：${t(
              options.importAllBranches ? 'historyImportBranchesAll' : 'historyImportBranchesCurrent'
            )}`}
          />
          <div className={styles.importOptionText}>
            <div className={styles.importOptionLabel}>{t('historyImportBranchesLabel')}</div>
            <div className={styles.importOptionHint}>
              {t(
                options.importAllBranches
                  ? 'historyImportBranchesAll'
                  : 'historyImportBranchesCurrent'
              )}
              {' · '}
              {t(
                options.importAllBranches
                  ? 'historyImportBranchesAllHint'
                  : 'historyImportBranchesCurrentHint'
              )}
            </div>
          </div>
        </div>

        <div className={styles.importOption}>
          <div className={styles.importOptionText}>
            <div className={styles.importOptionLabel}>{t('historyImportMaxSessionsLabel')}</div>
            <div className={styles.importOptionHint}>{t('historyImportMaxSessionsHint')}</div>
          </div>
          <ParamControl
            label={t('historyImportMaxSessionsLabel')}
            value={options.maxSessions}
            min={1}
            max={100_000}
            step={1}
            optional
            onChange={(maxSessions) => setOptions({ maxSessions })}
          />
        </div>

        <div className={styles.importOption}>
          <div className={styles.importOptionText}>
            <div className={styles.importOptionLabel}>{t('historyImportMaxMessagesLabel')}</div>
            <div className={styles.importOptionHint}>{t('historyImportMaxMessagesHint')}</div>
          </div>
          <ParamControl
            label={t('historyImportMaxMessagesLabel')}
            value={options.maxMessages}
            min={2}
            max={1_000_000}
            step={1}
            optional
            onChange={(maxMessages) => setOptions({ maxMessages })}
          />
        </div>
      </section>
    </Modal>
  )
}

const themeOptions: { value: ThemePreference; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'light',
    label: 'avatarMenuSettingsDialogThemeSelectLightOption',
    icon: <IconLightOutline16 />,
  },
  {
    value: 'dark',
    label: 'avatarMenuSettingsDialogThemeSelectDarkOption',
    icon: <IconDarkOutline16 />,
  },
  {
    value: 'system',
    label: 'avatarMenuSettingsDialogThemeSelectSystemOption',
    icon: <IconFollowsystemOutline16 />,
  },
]

/**
 * 主题项：标题下方浅色 / 深色 / 跟随系统三个选块。
 * 与下方语言选项连续排列。
 */
const ThemeSetting = () => {
  const t = useTranslate()
  const themePreference = useSettings((state) => state.themePreference)
  const label = t('avatarMenuSettingsDialogThemeItemLabel')
  return (
    <div className={styles.theme}>
      {label}
      <div role="radiogroup" aria-label={label} className={styles.themeOptions}>
        {themeOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={themePreference === option.value}
            className={clsx(
              styles.themeOption,
              themePreference === option.value && styles.themeOptionSelected
            )}
            onClick={() => setThemePreference(option.value)}
          >
            {option.icon}
            {t(option.label)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。 */
type Status = (TranslationMessage & { error?: boolean; reason?: TranslationKey }) | null

/** 导出失败附带原因：预期的错误用对应文案作原因，其他错误用错误信息。 */
const errorStatus = (key: TranslationKey, error: unknown): Status => ({
  key,
  ...(error instanceof BackupError
    ? { reason: error.key }
    : { params: { message: error instanceof Error ? error.message : String(error) } }),
  error: true,
})

/** 浏览器存储配额用尽：各内核的错误名与文案不同，按名称和常见文案识别。 */
const isStorageQuotaError = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false
  }
  const name = error.name.toLowerCase()
  return (
    name === 'quotaexceedederror' ||
    name === 'quota_exceeded_err' ||
    /quota has been exceeded|storage quota|exceeded the storage|database_full|not enough (storage|space)/i.test(
      error.message
    )
  )
}

const SettingCell = ({
  label,
  description,
  status,
  action,
  className,
}: {
  label: string
  description?: string
  status: Status
  action: ReactNode
  className?: string
}) => {
  const t = useTranslate()
  return (
    <div className={clsx(styles.cell, styles.row, className)}>
      <div className={styles.text}>
        <div className={styles.label}>{label}</div>
        {status || description ? (
          <div className={clsx(styles.description, status?.error && styles.error)}>
            {status
              ? t(status.key, status.reason ? { message: t(status.reason) } : status.params)
              : description}
          </div>
        ) : null}
      </div>
      {action}
    </div>
  )
}

/** 选文件后先提示；确认后才检查文件并执行导入。merge 只追加更新绝不删旧档，replace 全量覆盖。 */
const useHistoryImport = (mode: 'merge' | 'replace') => {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)
  /** 导入进度：已处理条目 / 总条目与已写入暂存的会话数 */
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  /** 导入选项：每次选文件时重置为默认（导入全部分支、全部对话、不限消息数） */
  const [options, setOptions] = useState<ImportOptionState>(defaultImportOptions)
  const importing = useRef(false)

  const confirm = async () => {
    if (!file || importing.current) {
      return
    }
    importing.current = true
    setFile(null)
    setBusy(true)
    setStatus(null)
    setProgress({ done: 0, total: 0 })
    try {
      const importOptions = toImportOptions(options)
      // 「只导入最近 N 个」略过了对话时，在结果后追加一句；没略过则为空串。
      const skippedText = (count: number): string =>
        count > 0 ? translate('historyImportSkipped', { count }) : ''
      let successStatus: Status
      if (mode === 'merge') {
        const result = await mergeHistory(file, setProgress, importOptions)
        successStatus = {
          key: 'historyMerged',
          params: {
            added: result.added,
            updated: result.updated,
            kept: result.kept,
            total: result.total,
            skipped: skippedText(result.skippedBySessionLimit),
          },
        }
      } else {
        const summary = await importHistory(file, setProgress, importOptions)
        successStatus = {
          key: summary.imported === 1 ? 'historyImportedOne' : 'historyImported',
          params: {
            count: summary.imported,
            skipped: skippedText(summary.skippedBySessionLimit),
          },
        }
      }
      setStatus(successStatus)
    } catch (error) {
      // issue #22：如实显示失败原因。导入器区分「无法识别 / 版本过新 / 内容不完整 /
      // 分支损坏 / 附件损坏」等几种；存储空间不足是浏览器抛出的英文错误，
      // 单独换成说明原因和办法的提示。
      setStatus(
        isStorageQuotaError(error)
          ? { key: 'historyImportStorageFull', error: true }
          : errorStatus('historyImportFailed', error)
      )
    } finally {
      importing.current = false
      setBusy(false)
      setProgress(null)
    }
  }

  return {
    file,
    busy,
    status,
    progress,
    options,
    setOptions,
    select: (next: File) => {
      setOptions(defaultImportOptions())
      setFile(next)
    },
    cancel: () => setFile(null),
    confirm,
  }
}

/** 历史导入入口：merge 仅追加与更新且绝不删旧档；replace 为全量覆盖替换。 */
const ImportHistory = ({
  mode,
  historyImport,
  disabled,
}: {
  mode: 'merge' | 'replace'
  historyImport: ReturnType<typeof useHistoryImport>
  disabled: boolean
}) => {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement>(null)
  const { busy, progress } = historyImport
  const isMerge = mode === 'merge'
  const percent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0
  // 导入期间把状态换成百分比，并在下面单独画进度条
  const status = busy
    ? { key: 'historyImportInProgress' as const, params: { percent } }
    : historyImport.status

  return (
    <>
      <SettingCell
        label={t(isMerge ? 'historyMergeImport' : 'historyImport')}
        description={t(
          isMerge ? 'historyMergeImportDescription' : 'historyImportDescription'
        )}
        status={status}
        action={
          <>
            <Button
              variant="outlined"
              size="m"
              className={clsx(styles.cellButton, styles.uploadButton)}
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
            >
              <IconUploadOutline14 />
              {busy
                ? t('historyImportingButton')
                : t(isMerge ? 'historyMergeImportButton' : 'upload')}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) {
                  historyImport.select(file)
                }
              }}
            />
          </>
        }
      />
      {busy ? (
        <div className={styles.importProgress}>
          <div
            className={styles.importProgressBar}
            role="progressbar"
            aria-label={t('historyImportProgressLabel')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div className={styles.importProgressFill} style={{ width: `${percent}%` }} />
          </div>
          <div className={styles.importProgressText}>
            {progress && progress.total > 0
              ? t('historyImportProgress', {
                  done: progress.done,
                  total: progress.total,
                  percent,
                })
              : t('historyImportProgressPending')}
          </div>
        </div>
      ) : null}
    </>
  )
}

/** 将全部会话及图片导出为 ZIP 文件并下载 */
/**
 * issue #20：全量快照——一键把「所有设置/开关 + 酒馆库 + 记忆卡 + 角色 + 聊天历史 +
 * 工作区文件」打包成单个 ZIP（内部复用既有导出格式），并可整包导回；
 * Mini App 里另有一键发送到 Telegram bot 会话（worker /backup → sendDocument）。
 * 导入为两段式确认按钮，成功后自动刷新让全部 store 从恢复后的持久层重建。
 */
const BackupSnapshotSection = ({ disabled }: { disabled: boolean }) => {
  const t = useTranslate()
  const [includeKeys, setIncludeKeys] = useState(false)
  const [busy, setBusy] = useState<'' | 'export' | 'upload' | 'import'>('')
  const [status, setStatus] = useState<Status>(null)
  const [confirmImport, setConfirmImport] = useState(false)
  const [meta, setMeta] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const capture = async (): Promise<{ name: string; blob: Blob }> => exportSnapshot({ includeKeys })

  const onExport = async () => {
    setBusy('export')
    setStatus(null)
    try {
      const { name, blob } = await capture()
      setMeta(`${name} · ${(blob.size / 1048576).toFixed(1)} MB`)
      saveFileViaTelegram(blob, name, () => {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = name
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      })
    } catch (error) {
      setStatus(errorStatus('snapshotExportFailed', error))
    } finally {
      setBusy('')
    }
  }

  const onImport = async (file: File) => {
    setBusy('import')
    setStatus(null)
    try {
      const summary = await importSnapshot(file)
      showToast({
        key: 'snapshotImported',
        params: { settings: summary.settings, workspace: summary.workspace, chats: summary.chats },
      })
      window.setTimeout(() => window.location.reload(), 900)
    } catch (error) {
      setStatus(errorStatus('snapshotImportFailed', error))
    } finally {
      setBusy('')
      setConfirmImport(false)
    }
  }

  return (
    <>
      <div className={styles.groupTitle}>{t('snapshotTitle')}</div>
      <div className={styles.cell}>
        <div className={styles.connectorRow}>
          <span className={styles.text}>
            <span className={styles.label}>{t('snapshotExport')}</span>
            <span className={styles.providerHint}>{t('snapshotDescription')}</span>
          </span>
        </div>
        <div className={styles.connectorRow}>
          <span className={styles.text}>
            <span className={styles.label}>{t('snapshotIncludeKeys')}</span>
            <span className={styles.providerHint}>{t('snapshotIncludeKeysHint')}</span>
          </span>
          <Switch
            checked={includeKeys}
            onChange={(value) => {
              setIncludeKeys(value)
            }}
            label={t('snapshotIncludeKeys')}
          />
        </div>
        <div className={styles.connectorActions} data-snapshot-actions>
          <Button
            size="m"
            variant="outlined"
            className={styles.cellButton}
            disabled={disabled || busy !== ''}
            onClick={() => void onExport()}
          >
            <IconDownloadOutline16 />
            {busy === 'export' ? t('snapshotExportBusy') : t('snapshotExportButton')}
          </Button>
          <Button
            size="m"
            variant={confirmImport ? 'dangerOutlined' : 'outlined'}
            className={styles.cellButton}
            disabled={disabled || busy !== ''}
            onClick={() => {
              if (!confirmImport) {
                setConfirmImport(true)
                return
              }
              inputRef.current?.click()
            }}
          >
            <IconUploadOutline14 />
            {busy === 'import' ? t('snapshotImportBusy') : confirmImport ? t('snapshotImportConfirm') : t('snapshotImportButton')}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) {
                void onImport(file)
              }
            }}
          />
        </div>
        {confirmImport && busy === '' ? (
          <p className={styles.providerHint}>{t('snapshotImportHint')}</p>
        ) : null}
        {meta && busy === '' && status === null ? (
          <p className={styles.providerHint} data-snapshot-meta>
            {meta}
          </p>
        ) : null}
        {status ? (
          <p className={styles.providerHint} data-snapshot-status>
            {t(status.key, status.params)}
            {status.reason ? `（${t(status.reason)}）` : ''}
          </p>
        ) : null}
      </div>
    </>
  )
}

const DOMAIN_LABEL_KEYS: Record<DomainAudit['id'], TranslationKey> = {
  'chat-db': 'storageDomainChatDb',
  workspace: 'storageDomainWorkspace',
  tavern: 'storageDomainTavern',
  nanovm: 'storageDomainNanovm',
  unkernel: 'storageDomainUnkernel',
  webvm: 'storageDomainWebvm',
  settings: 'storageDomainSettings',
}

const DOMAIN_DESC_KEYS: Record<DomainAudit['id'], TranslationKey> = {
  'chat-db': 'storageDomainChatDbDesc',
  workspace: 'storageDomainWorkspaceDesc',
  tavern: 'storageDomainTavernDesc',
  nanovm: 'storageDomainNanovmDesc',
  unkernel: 'storageDomainUnkernelDesc',
  webvm: 'storageDomainWebvmDesc',
  settings: 'storageDomainSettingsDesc',
}

const ISSUE_CODE_KEYS: Record<string, TranslationKey> = {
  'corrupt-json': 'storageIssueCorruptJson',
  'opfs-unavailable': 'storageIssueOpfsUnavailable',
  'orphan-opfs': 'storageIssueChatAnomaly',
  'missing-key': 'storageIssueMissingKey',
}

const ZIP_ISSUE_CODE_KEYS: Record<string, TranslationKey> = {
  unreadable: 'zipIssueUnreadable',
  'missing-manifest': 'zipIssueMissingManifest',
  'bad-manifest-version': 'zipIssueBadManifest',
  'missing-index': 'zipIssueMissingIndex',
  'index-mismatch': 'zipIssueIndexMismatch',
  'corrupt-session': 'zipIssueCorruptSession',
  'missing-image': 'zipIssueMissingImage',
  'missing-part': 'zipIssueMissingPart',
  'corrupt-part': 'zipIssueCorruptPart',
  'nested-corrupt': 'zipIssueNestedCorrupt',
}

/** 本地存储体检与修复（2.7.59 扩展）：聊天库 + 工作区 + 酒馆 + 三 VM + 设置逐域统计，另支持聊天导出 / 快照 ZIP 检测修复 */
const StorageAuditSection = ({ disabled }: { disabled: boolean }) => {
  const t = useTranslate()
  const [report, setReport] = useState<DomainReport | null>(null)
  const [busy, setBusy] = useState<'' | 'audit' | 'repair'>('')
  const [status, setStatus] = useState<Status>(null)
  const zipInputRef = useRef<HTMLInputElement>(null)
  const [zipFile, setZipFile] = useState<File | null>(null)
  const [zipAudit, setZipAudit] = useState<{ name: string; audit: ZipAudit } | null>(null)
  const [zipBusy, setZipBusy] = useState(false)
  const [zipStatus, setZipStatus] = useState<Status>(null)

  const runAudit = async () => {
    if (busy) {
      return
    }
    setBusy('audit')
    setStatus(null)
    try {
      setReport(await auditStorageDomains())
    } catch {
      setStatus({ key: 'storageAuditFailed', error: true })
    } finally {
      setBusy('')
    }
  }

  const runRepair = async () => {
    if (!report || busy) {
      return
    }
    setBusy('repair')
    try {
      const result = await repairStorageDomains(report)
      setReport(await auditStorageDomains())
      setStatus({
        key: 'storageRepairDone',
        params: {
          files: result.chatDb.removedFiles,
          summaries: result.chatDb.removedSummaries,
          rebuilt: result.chatDb.rebuiltSummaries,
          staging: result.chatDb.clearedStaging,
        },
      })
    } catch {
      setStatus({ key: 'storageRepairFailed', error: true })
    } finally {
      setBusy('')
    }
  }

  const onZipPicked = async (file: File | null) => {
    if (!file) {
      return
    }
    setZipBusy(true)
    setZipStatus(null)
    try {
      setZipFile(file)
      setZipAudit({ name: file.name, audit: await auditZipFile(file) })
    } catch {
      setZipStatus({ key: 'zipAuditFailed', error: true })
      setZipAudit(null)
    } finally {
      setZipBusy(false)
    }
  }

  const onZipRepair = async (file: File) => {
    setZipBusy(true)
    setZipStatus(null)
    try {
      const result = await repairZipFile(file)
      if (!result) {
        setZipStatus({ key: 'zipRepairUnfixable', error: true })
        return
      }
      const url = URL.createObjectURL(result.blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = result.name
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
      setZipStatus({ key: 'zipRepairDone' })
    } catch {
      setZipStatus({ key: 'zipRepairFailed', error: true })
    } finally {
      setZipBusy(false)
    }
  }

  const totalRepairable = report
    ? report.domains.reduce((sum, domain) => sum + domain.repairable, 0)
    : 0

  return (
    <>
      <div className={styles.groupTitle}>{t('storageAuditTitle')}</div>
      <SettingCell
        label={t('storageAuditLabel')}
        description={t('storageAuditDescription')}
        status={status}
        action={
          <Button
            variant="outlined"
            size="m"
            className={styles.cellButton}
            disabled={disabled || busy !== ''}
            onClick={() => void runAudit()}
          >
            {busy === 'audit' ? t('storageAuditBusy') : t('storageAuditRun')}
          </Button>
        }
      />
      {report ? (
        <div className={styles.auditCard} data-storage-audit>
          <table className={styles.auditTable}>
            <thead>
              <tr>
                <th>{t('storageAuditColStore')}</th>
                <th className={styles.auditNum}>{t('storageAuditColCount')}</th>
                <th className={styles.auditNum}>{t('storageAuditColSize')}</th>
              </tr>
            </thead>
            <tbody>
              {report.domains.map((domain) => (
                <tr key={domain.id}>
                  <td>
                    <div className={styles.auditStoreName}>{t(DOMAIN_LABEL_KEYS[domain.id])}</div>
                    <div className={styles.auditSchema}>{t(DOMAIN_DESC_KEYS[domain.id])}</div>
                    {domain.issues.length > 0 ? (
                      <div className={styles.auditIssueTags}>
                        {domain.issues.map((issue) => (
                          <span key={issue.code} className={styles.auditIssueTag}>
                            {t(ISSUE_CODE_KEYS[issue.code] ?? 'storageIssueChatAnomaly', {
                              count: issue.count,
                            })}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td className={styles.auditNum}>{domain.count}</td>
                  <td className={styles.auditNum}>{formatBytes(domain.bytes)}</td>
                </tr>
              ))}
              <tr className={styles.auditTotal}>
                <td>{t('storageAuditTotal')}</td>
                <td className={styles.auditNum}>
                  {report.domains.reduce((sum, domain) => sum + domain.count, 0)}
                </td>
                <td className={styles.auditNum}>{formatBytes(report.totalBytes)}</td>
              </tr>
            </tbody>
          </table>
          <div className={styles.auditIssues} data-storage-issues>
            <div>
              {t('storageAuditOrphanFiles', { count: report.chatDb.orphanFileIds.length })}
              {report.chatDb.invalidSessionIds.length
                ? t('storageAuditInvalidSessions', { count: report.chatDb.invalidSessionIds.length })
                : ''}
            </div>
            <div>{t('storageAuditOrphanSummaries', { count: report.chatDb.orphanSummaryIds.length })}</div>
            <div>{t('storageAuditMissingSummaries', { count: report.chatDb.missingSummaryIds.length })}</div>
            <div>{t('storageAuditStaging', { count: report.chatDb.stagingLeftover })}</div>
          </div>
          <div className={styles.connectorActions}>
            <Button
              variant={totalRepairable > 0 ? 'primary' : 'outlined'}
              size="m"
              className={styles.cellButton}
              disabled={disabled || busy !== '' || totalRepairable === 0}
              onClick={() => void runRepair()}
            >
              {busy === 'repair' ? t('storageRepairBusy') : t('storageRepairRun')}
            </Button>
          </div>
          {totalRepairable === 0 ? (
            <p className={styles.providerHint}>{t('storageAuditHealthy')}</p>
          ) : null}
        </div>
      ) : null}

      {/* ZIP 体检与修复 */}
      <SettingCell
        label={t('zipAuditLabel')}
        description={t('zipAuditDescription')}
        status={zipStatus}
        action={
          <>
            <Button
              variant="outlined"
              size="m"
              className={styles.cellButton}
              disabled={disabled || zipBusy}
              onClick={() => zipInputRef.current?.click()}
            >
              {zipBusy ? t('zipAuditBusy') : t('zipAuditRun')}
            </Button>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) {
                  void onZipPicked(file)
                }
              }}
            />
          </>
        }
      />
      {zipAudit ? (
        <div className={styles.auditCard} data-zip-audit>
          <div className={styles.auditStoreName}>{zipAudit.name}</div>
          <div className={styles.auditSchema}>
            {t(
              zipAudit.audit.format === 'snapshot'
                ? 'zipFormatSnapshot'
                : zipAudit.audit.format === 'chat-export'
                  ? 'zipFormatChatExport'
                  : 'zipFormatUnknown'
            )}
            {' · '}
            {t('zipAuditStats', {
              entries: zipAudit.audit.entries,
              sessions: zipAudit.audit.sessionCount,
              images: zipAudit.audit.imageCount,
              size: formatBytes(zipAudit.audit.bytes),
            })}
          </div>
          {zipAudit.audit.issues.length === 0 ? (
            <p className={styles.providerHint}>{t('zipAuditClean')}</p>
          ) : (
            <div className={styles.auditIssues} data-zip-issues>
              {zipAudit.audit.issues.map((issue, index) => (
                <div key={`${issue.code}-${index}`}>
                  {t(ZIP_ISSUE_CODE_KEYS[issue.code] ?? 'zipIssueUnreadable', {
                    count: issue.count ?? 1,
                  })}
                  {issue.detail ? `（${issue.detail}）` : ''}
                </div>
              ))}
            </div>
          )}
          {zipAudit.audit.repairable ? (
            <div className={styles.connectorActions}>
              <Button
                variant="primary"
                size="m"
                className={styles.cellButton}
                disabled={disabled || zipBusy}
                onClick={async () => {
                  if (zipFile) {
                    await onZipRepair(zipFile)
                  } else {
                    setZipStatus({ key: 'zipRepairPickAgain', error: true })
                  }
                }}
              >
                {t('zipRepairRun')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

const ExportHistory = ({ disabled }: { disabled: boolean }) => {
  const t = useTranslate()
  const empty = useChatStore((state) => state.sessions.length === 0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  const onExport = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const { name, blob } = await exportHistory()
      // 2.7.56 TMA：优先原生 downloadFile 弹窗（iOS WebView 里 <a download> 常无效），
      // 失败/无 SDK 自动退回锚点下载
      saveFileViaTelegram(blob, name, () => {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = name
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      })
    } catch (error) {
      setStatus(errorStatus('historyExportFailed', error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingCell
      label={t('exportAllLabel')}
      description={t('historyExportDescription')}
      status={status}
      action={
        <Button
          variant="outlined"
          size="m"
          className={styles.cellButton}
          disabled={disabled || busy || empty}
          onClick={() => void onExport()}
        >
          <IconDownloadOutline16 />
          {t('exportAllDownload')}
        </Button>
      }
    />
  )
}
