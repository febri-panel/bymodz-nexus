import { tavernTW } from '../../i18n/tavernTW.js'
import { useSettings } from '../../services/settings.js'
import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { useSiderCollapsed } from '../../app/viewport.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import { Switch } from '../base/Switch.js'
import { showToast } from '../base/toastState.js'
import { IconCloseOutline16, IconEditOutline16, IconTrashOutline16 } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { addRole, BASIC_ROLE_ID, useRoles } from '../../services/companion.js'
import {
  startBookChat,
  startTavernChat,
  startTavernGroupChat,
  importTavernStChat,
} from '../../services/chat/store.js'
import { cardToRolePrompt } from '../../services/tavern/prompt.js'
import {
  base64ToBytes,
  buildCardPng,
  cardToCharaSpec,
  characterBookToLoreBook,
  normalizeCard,
  parseCardBytes,
  pngToAvatarDataUrl,
  svgAvatar,
} from '../../services/tavern/chara.js'
import { loreBookToSt, parseStWorldbook } from '../../services/tavern/stworldbook.js'
import { parseStChat, stMessagesToTurns } from '../../services/tavern/stchat.js'
import {
  TAVERN_LIMITS,
  type AuthorNote,
  type LoreBook,
  type LoreEntry,
  type QuickReply,
  type TavernCard,
  type TavernPreset,
} from '../../services/tavern/types.js'
import {
  clampGreetingIndex,
  greetingChoices,
  useTavern,
  useTavernView,
} from '../../services/tavern/tavernStore.js'
import { STATUS_MAX_CHARS } from '../../services/tavern/tavernStatus.js'
import { runTavernAiJson } from '../../services/tavern/aiRun.js'
import { PersonasPane, RegexPane, TemplatesPane } from './TavernAdvanced.js'
import { NovelPane } from './TavernNovel.js'
import { GreetingEditor } from './GreetingEditor.js'
import {
  DESCRIPTION_FORMATS,
  NAME_STYLES,
  QUICK_FIELDS,
  buildQuickDescription,
  mergeIntoDescription,
  rollName,
  type NameStyle,
  type QuickValues,
} from '../../services/tavern/cardGen.js'
import { isFrontendGreeting, renderCardPageHtml } from '../../services/tavern/cardRender.js'
import {
  compareBooks,
  compareCards,
  isRestorable,
  restoreField,
} from '../../services/tavern/cardCompare.js'
import { renameEverywhere } from '../../services/tavern/cardRename.js'
import {
  formatTurnReport,
  parseSimTranscript,
  simulateWorldInfo,
} from '../../services/tavern/loreSim.js'
import styles from './TavernView.module.css'

const closeTavern = () => useTavernView.getState().closeTavern()

const newId = (prefix: string) =>
  `${prefix}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const downloadBlob = (filename: string, blob: Blob) => {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

const dataUrlToBytes = (dataUrl: string): Uint8Array | null => {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) {
    return null
  }
  return base64ToBytes(dataUrl.slice(comma + 1))
}

const freshCard = (): TavernCard => ({
  id: newId('c'),
  spec: 'v3',
  name: '',
  description: '',
  personality: '',
  scenario: '',
  firstMes: '',
  alternateGreetings: [],
  mesExample: '',
  systemPrompt: '',
  creatorNotes: '',
  tags: [],
  avatar: '',
  createdAt: Date.now(),
  updatedAt: Date.now(),
})

const freshBook = (name: string): LoreBook => ({
  id: newId('b'),
  name,
  entries: [],
  recursive: false,
  scanDepth: 2,
  budgetTokens: 1024,
})

const freshEntry = (): LoreEntry => ({
  id: newId('e'),
  keys: [],
  secondaryKeys: [],
  comment: '',
  content: '',
  constant: false,
  selective: false,
  caseSensitive: false,
  wholeWord: true,
  useRegex: false,
  order: 100,
  depth: 4,
  position: 'defs',
  enabled: true,
})

const freshPreset = (): TavernPreset => ({
  id: newId('p'),
  name: '',
  temperature: -1,
  topP: -1,
  frequencyPenalty: 0,
  presencePenalty: 0,
})

/**
 * 「从设置角色导入」（2.7.47 需求3）：把「设置 → 角色」里带 prompt 的聊天角色
 * 导入成一条酒馆人设（name=角色名，description=角色 prompt，头像沿用）。
 * 导入的是快照副本（persona.id = `rp:<roleId>`），与实时绑定 `role:<id>` 互不干扰，
 * 同一角色重复导入覆盖同一条。
 */
const RolePersonaImportBar = () => {
  const t = useTranslate()
  const roles = useRoles((state) => state.roles)
  const personas = useTavern((state) => state.personas)
  const [pick, setPick] = useState('')
  const choices = roles.filter(
    (role) => role.id !== BASIC_ROLE_ID && role.name.trim() !== '' && role.prompt.trim() !== ''
  )
  const importRole = () => {
    const state = useTavern.getState()
    const role = choices.find((item) => item.id === pick)
    if (!role) {
      showToast({ key: 'tavernImportRoleFailed' })
      return
    }
    if (
      !personas.some((persona) => persona.id === `rp:${role.id}`) &&
      state.personas.length >= TAVERN_LIMITS.PERSONAS
    ) {
      showToast({ key: 'tavernImportRoleLimit', params: { count: TAVERN_LIMITS.PERSONAS } })
      return
    }
    const persona = state.importRolePersona(role)
    if (!persona) {
      showToast({ key: 'tavernImportRoleFailed' })
      return
    }
    setPick('')
    showToast({ key: 'tavernImportRoleDone', params: { name: persona.name } })
  }
  return (
    <div className={styles.toolbar}>
      <select
        className={styles.input}
        aria-label={t('tavernImportRolePick')}
        value={pick}
        onChange={(event) => setPick(event.target.value)}
      >
        <option value="">{t('tavernImportRolePick')}</option>
        {choices.map((role) => (
          <option key={role.id} value={role.id}>
            {role.name}
          </option>
        ))}
      </select>
      <Button
        variant="outlined"
        size="m"
        disabled={pick === '' || choices.length === 0}
        onClick={importRole}
      >
        {t('tavernImportFromRoles')}
      </Button>
      {choices.length === 0 ? (
        <span className={styles.hint}>{t('tavernImportRoleEmpty')}</span>
      ) : null}
    </div>
  )
}

/* ---------------------------------- 角色卡编辑 ---------------------------------- */
const CardEditor = ({ card: initial, onClose }: { card: TavernCard; onClose: () => void }) => {
  const t = useTranslate()
  const { books, presets } = useTavern()
  const locale = useSettings((state) => state.locale)
  const localize = locale === 'zh-TW' ? tavernTW : (text: string) => text
  const persona = useTavern((state) => state.persona)
  const userName = useTavern((state) => state.userName)
  const [draft, setDraft] = useState<TavernCard>(initial)
  const [presetId, setPresetId] = useState('')
  const [greetingIndex, setGreetingIndex] = useState(0)
  const [noteOn, setNoteOn] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [noteDepth, setNoteDepth] = useState(4)
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([])
  const [nameStyle, setNameStyle] = useState<NameStyle>('modern')
  const [quickOpen, setQuickOpen] = useState(false)
  const [quickValues, setQuickValues] = useState<QuickValues>({})
  const [quickFormat, setQuickFormat] = useState<'plain' | 'yaml' | 'wpp' | 'xml'>('plain')
  const [previewHtml, setPreviewHtml] = useState<string | null>(null)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameFrom, setRenameFrom] = useState('')
  const [renameTo, setRenameTo] = useState('')
  const [diffOpen, setDiffOpen] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  // issue #18（同 Keys 病根）：标签输入此前每键 split+trim，尾随逗号/空格被即时吞掉。草稿态、失焦解析。
  const [tagsDraft, setTagsDraft] = useState(initial.tags.join(', '))
  const parseTags = (raw: string): string[] =>
    raw
      .split(',')
      .map((item) => item.trim().slice(0, TAVERN_LIMITS.TAG))
      .filter((item) => item !== '')
      .slice(0, TAVERN_LIMITS.TAGS)
  const avatarRef = useRef<HTMLInputElement>(null)
  const patch = (part: Partial<TavernCard>) =>
    setDraft((prev) => ({ ...prev, ...part, updatedAt: Date.now() }))

  const save = () => {
    if (draft.name.trim() === '') {
      showToast({ key: 'tavernCardNameRequired' })
      return
    }
    useTavern.getState().upsertCard(draft)
    showToast({ key: 'tavernCardSaved' })
    onClose()
  }

  const openChat = () => {
    if (draft.name.trim() === '') {
      showToast({ key: 'tavernCardNameRequired' })
      return
    }
    useTavern.getState().upsertCard(draft)
    const authorNote: AuthorNote | undefined =
      noteOn && noteText.trim() !== ''
        ? { content: noteText.slice(0, TAVERN_LIMITS.AUTH_NOTE), depth: noteDepth, enabled: true }
        : undefined
    const cleanedQuick = quickReplies.filter(
      (item) => item.label.trim() !== '' && item.text.trim() !== ''
    )
    const id = startTavernChat(draft.id, {
      ...(presetId ? { presetId } : {}),
      ...(greetingIndex > 0 ? { greetingIndex } : {}),
      ...(authorNote ? { authorNote } : {}),
      ...(cleanedQuick.length ? { quickReplies: cleanedQuick } : {}),
    })
    if (id === null) {
      showToast({ key: 'tavernChatFailed' })
      return
    }
    closeTavern()
  }

  const [polishing, setPolishing] = useState('')
  const polish = async (key: 'description' | 'personality') => {
    const current = draft[key].trim()
    if (current === '') {
      return
    }
    setPolishing(key)
    try {
      const output = await runTavernAiJson(
        {
          system:
            '你是角色卡文案润色助手。只润色表达，使其更具体、更有画面感、更贴合人设；不改变设定含义，不新增设定，直接输出润色后的正文，不要解释或代码块。',
          user: current,
        },
        { maxTokens: 2000 }
      )
      const text = output
        .trim()
        .replace(/^```\w*\n?|\n?```$/g, '')
        .trim()
      if (text !== '') {
        patch({ [key]: text.slice(0, TAVERN_LIMITS.FIELD) } as Partial<TavernCard>)
        showToast({ key: 'tavernAiPolishDone' })
      }
    } catch (e) {
      showToast({
        key: 'tavernAiPolishFailed',
        params: { reason: localize(e instanceof Error ? e.message : String(e)) },
      })
    } finally {
      setPolishing('')
    }
  }

  const addAsRole = () => {
    const book = draft.bookId ? books.find((item) => item.id === draft.bookId) : undefined
    const constantText = (book?.entries ?? [])
      .filter((entry) => entry.enabled && entry.constant)
      .map((entry) => entry.content)
      .join('\n\n')
    const role = addRole({
      name: draft.name.slice(0, TAVERN_LIMITS.NAME) || 'Role',
      prompt: cardToRolePrompt(draft, constantText),
      avatar: draft.avatar,
    })
    showToast({ key: 'tavernRoleAdded', params: { name: role.name } })
  }

  const exportCard = () => {
    const book = draft.bookId ? books.find((item) => item.id === draft.bookId) : null
    const png = draft.avatar.startsWith('data:image/png') ? dataUrlToBytes(draft.avatar) : null
    try {
      if (png) {
        const bytes = buildCardPng(png, draft, book ?? null)
        const buffer = bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength
        ) as ArrayBuffer
        downloadBlob(`${draft.name || 'card'}.png`, new Blob([buffer], { type: 'image/png' }))
      } else {
        const spec = cardToCharaSpec(draft, book ?? null)
        downloadBlob(
          `${draft.name || 'card'}.json`,
          new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' })
        )
      }
    } catch {
      showToast({ key: 'tavernExportFailed' })
    }
  }

  const greetingOptions = [draft.firstMes, ...draft.alternateGreetings]

  return (
    <Modal
      title={draft.name || t('tavernNewCard')}
      closable
      onClose={onClose}
      contentStyle={{ width: 'min(860px, 94vw)', maxHeight: '88vh' }}
      mainClassName={styles.editorMain}
      footer={
        <div className={styles.editorFooter}>
          <Button variant="primary" size="m" onClick={openChat}>
            {t('tavernCardChat')}
          </Button>
          <Button variant="outlined" size="m" onClick={save}>
            {t('tavernCardSave')}
          </Button>
          <Button variant="outlined" size="m" onClick={addAsRole}>
            {t('tavernCardAddRole')}
          </Button>
          <Button variant="outlined" size="m" onClick={exportCard}>
            {t('tavernCardExport')}
          </Button>
          <Button
            variant="dangerOutlined"
            size="m"
            onClick={() => {
              useTavern.getState().deleteCard(draft.id)
              showToast({ key: 'tavernCardDeleted' })
              onClose()
            }}
          >
            {t('delete')}
          </Button>
        </div>
      }
    >
      <div className={styles.editorGrid}>
        <div className={styles.avatarCell}>
          {draft.avatar === '' ? (
            <div className={styles.avatarFallback}>{(draft.name || '?').slice(0, 1)}</div>
          ) : (
            <img className={styles.avatar} src={draft.avatar} alt="" />
          )}
          <input
            ref={avatarRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) {
                return
              }
              void file
                .slice(0, 3_000_000)
                .arrayBuffer()
                .then((buffer) => {
                  const type = file.type === 'image/png' ? 'image/png' : file.type
                  const bytes = new Uint8Array(buffer)
                  let binary = ''
                  for (const byte of bytes) {
                    binary += String.fromCharCode(byte)
                  }
                  patch({ avatar: `data:${type};base64,${btoa(binary)}`.slice(0, 3_000_000) })
                })
            }}
          />
          <Button variant="outlined" size="s" onClick={() => avatarRef.current?.click()}>
            {t('tavernCardAvatarPick')}
          </Button>
        </div>
        <div className={styles.nameRow}>
          <label className={styles.field}>
            <span>{t('tavernCardName')}</span>
            <input
              className={styles.input}
              value={draft.name}
              maxLength={TAVERN_LIMITS.NAME}
              onChange={(event) => patch({ name: event.target.value })}
            />
          </label>
          <label className={styles.miniField}>
            <span className={styles.fieldLabel}>{t('tavernNameStyle')}</span>
            <Select
              value={nameStyle}
              options={NAME_STYLES.map((item) => ({ value: item.value, label: localize(item.label) }))}
              onChange={(value) => setNameStyle(value)}
              ariaLabel={t('tavernNameStyle')}
            />
          </label>
          <Button variant="outlined" size="m" onClick={() => patch({ name: rollName(nameStyle) })}>
            {t('tavernRandomName')}
          </Button>
        </div>

        {/* 快速设定（2.7.46，rolecard-editor 移植）：勾选栏目 → 按写法生成描述骨架并追加 */}
        <div className={styles.fieldWide}>
          <Button variant="outlined" size="s" onClick={() => setQuickOpen((value) => !value)}>
            {t('tavernQuickSetTitle')}
          </Button>
          {quickOpen ? (
            <div className={styles.quickPanel}>
              <span className={styles.hint}>{t('tavernQuickSetDesc')}</span>
              <div className={styles.quickGrid}>
                {QUICK_FIELDS.map((field) => {
                  const checked = quickValues[field.value] !== undefined
                  return (
                    <label key={field.value} className={styles.quickItem} title={localize(field.hint)}>
                      <Switch
                        checked={checked}
                        onChange={(value) => {
                          const next: QuickValues = { ...quickValues }
                          if (value) {
                            next[field.value] = ''
                          } else {
                            next[field.value] = undefined
                          }
                          setQuickValues(next)
                        }}
                        label={localize(field.label)}
                      />
                      <span>{localize(field.label)}</span>
                      {checked ? (
                        <input
                          className={styles.input}
                          value={quickValues[field.value] ?? ''}
                          placeholder={localize(field.hint)}
                          maxLength={TAVERN_LIMITS.FIELD}
                          onChange={(event) =>
                            setQuickValues({ ...quickValues, [field.value]: event.target.value })
                          }
                        />
                      ) : null}
                    </label>
                  )
                })}
              </div>
              <div className={styles.entryFlags}>
                <label className={styles.miniField}>
                  <span className={styles.fieldLabel}>{t('tavernQuickSetFormat')}</span>
                  <Select
                    value={quickFormat}
                    options={DESCRIPTION_FORMATS.map((item) => ({
                      value: item.value,
                      label: localize(item.label),
                    }))}
                    onChange={(value) => setQuickFormat(value)}
                    ariaLabel={t('tavernQuickSetFormat')}
                  />
                </label>
                <Button
                  variant="primary"
                  size="s"
                  onClick={() => {
                    if (!Object.values(quickValues).some((value) => value !== undefined)) {
                      showToast({ key: 'tavernQuickSetEmpty' })
                      return
                    }
                    const generated = buildQuickDescription(draft.name, quickValues, quickFormat, locale)
                    patch({ description: mergeIntoDescription(draft.description, generated) })
                    setQuickOpen(false)
                    showToast({ key: 'tavernQuickSetDone' })
                  }}
                >
                  {t('tavernQuickSetGenerate')}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
        <label className={styles.field}>
          <span>{t('tavernCardTags')}</span>
          <input
            className={styles.input}
            value={tagsDraft}
            placeholder={t('tavernTagsPlaceholder')}
            onChange={(event) => setTagsDraft(event.target.value)}
            onBlur={() => {
              const tags = parseTags(tagsDraft)
              patch({ tags })
              setTagsDraft(tags.join(', '))
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
            }}
          />
        </label>
        {(
          [
            ['description', t('tavernCardDescription'), 8],
            ['personality', t('tavernCardPersonality'), 4],
            ['scenario', t('tavernCardScenario'), 4],
            ['mesExample', t('tavernCardMesExample'), 8],
            ['systemPrompt', t('tavernCardSystemPrompt'), 5],
            ['creatorNotes', t('tavernCardCreatorNotes'), 3],
          ] as const
        ).map(([key, label, rows]) => {
          const polishable = key === 'description' || key === 'personality'
          return (
            <div
              key={key}
              className={
                key === 'description' || key === 'mesExample' ? styles.fieldWide : styles.field
              }
            >
              <div className={styles.fieldHead}>
                <span className={styles.fieldLabel}>{label}</span>
                {polishable ? (
                  <Button
                    variant="outlined"
                    size="s"
                    disabled={polishing !== ''}
                    onClick={() => void polish(key)}
                  >
                    {polishing === key ? '…' : t('tavernAiPolish')}
                  </Button>
                ) : null}
              </div>
              <textarea
                className={styles.textarea}
                rows={rows}
                value={draft[key]}
                maxLength={TAVERN_LIMITS.FIELD}
                onChange={(event) =>
                  patch({
                    [key]: event.target.value.slice(0, TAVERN_LIMITS.FIELD),
                  } as Partial<TavernCard>)
                }
              />
            </div>
          )
        })}
        <div className={styles.fieldWide}>
          <GreetingEditor
            main={draft.firstMes}
            alternates={draft.alternateGreetings}
            charName={draft.name || 'Char'}
            userName={userName || 'User'}
            persona={persona}
            onChange={(next) => patch({ firstMes: next.main, alternateGreetings: next.alternates })}
          />
        </div>
        {/* 卡状态条（2.7.49 需求3）：手动编辑与回复自动抽取同一个字段 */}
        <div className={styles.fieldWide}>
          <div className={styles.entryFlags}>
            <Button variant="outlined" size="s" onClick={() => setStatusOpen((value) => !value)}>
              {t('tavernCardStatusTitle')}
            </Button>
            {(draft.status ?? '') !== '' ? (
              <span className={styles.chipBadge}>{t('tavernCardStatusFilledBadge')}</span>
            ) : null}
          </div>
          {statusOpen ? (
            <div className={styles.quickPanel}>
              <span className={styles.hint}>{t('tavernCardStatusHint')}</span>
              <textarea
                className={styles.textarea}
                rows={5}
                value={draft.status ?? ''}
                maxLength={STATUS_MAX_CHARS}
                placeholder={t('tavernCardStatusPlaceholder')}
                onChange={(event) =>
                  patch({ status: event.target.value.slice(0, STATUS_MAX_CHARS) })
                }
                onBlur={() => {
                  // 立即写回卡库（不等「保存卡片」）：下一轮组装就能看见手动改过的状态；
                  // setCardStatus 不 bump updatedAt，不会因此打乱卡片排序。
                  useTavern.getState().setCardStatus(draft.id, draft.status ?? '')
                }}
              />
            </div>
          ) : null}
        </div>
        {/* 改名与替换 + 版本对比（2.7.46，rolecard-editor 移植） */}
        <div className={styles.fieldWide}>
          <div className={styles.entryFlags}>
            <Button variant="outlined" size="s" onClick={() => setRenameOpen((v) => !v)}>
              {t('tavernRenameTitle')}
            </Button>
            <Button variant="outlined" size="s" onClick={() => setDiffOpen((v) => !v)}>
              {t('tavernDiffVsSaved')}
            </Button>
          </div>
          {renameOpen ? (
            <div className={styles.quickPanel}>
              <input
                className={styles.input}
                value={renameFrom}
                maxLength={TAVERN_LIMITS.NAME}
                placeholder={t('tavernRenameFrom')}
                onChange={(e) => setRenameFrom(e.target.value)}
              />
              <input
                className={styles.input}
                value={renameTo}
                maxLength={TAVERN_LIMITS.NAME}
                placeholder={t('tavernRenameTo')}
                onChange={(e) => setRenameTo(e.target.value)}
              />
              <Button
                variant="primary"
                size="s"
                onClick={() => {
                  if (renameFrom.trim() === '') {
                    showToast({ key: 'tavernRenameEmpty' })
                    return
                  }
                  const book = draft.bookId
                    ? (books.find((x) => x.id === draft.bookId) ?? null)
                    : null
                  const renamed = renameEverywhere(draft, book, renameFrom.trim(), renameTo.trim())
                  patch(renamed.card)
                  if (renamed.book) {
                    useTavern.getState().upsertBook(renamed.book)
                  }
                  showToast({ key: 'tavernRenameDone', params: { count: renamed.hits } })
                  setRenameOpen(false)
                }}
              >
                {t('tavernRenameApply')}
              </Button>
            </div>
          ) : null}
          {diffOpen ? (
            <div className={styles.quickPanel}>
              {(() => {
                const changes = [
                  ...compareCards(initial, draft, localize),
                  ...compareBooks(
                    initial.bookId ? books.find((x) => x.id === initial.bookId) : null,
                    draft.bookId ? books.find((x) => x.id === draft.bookId) : null,
                    localize
                  ),
                ]
                if (!changes.length) {
                  return <div className={styles.hint}>{t('tavernDiffEmpty')}</div>
                }
                return (
                  <>
                    <div className={styles.hint}>
                      {t('tavernDiffCount', { count: changes.length })}
                    </div>
                    {changes.map((change) => (
                      <div key={change.path} className={styles.listRow}>
                        <span className={styles.listTitle}>
                          [{localize(change.group)}] {change.label} · {locale === 'en-US' ? change.kind : localize({ added: '新增', removed: '删除', changed: '修改', reordered: '顺序调整' }[change.kind])}
                        </span>
                        <span className={styles.entryMeta}>
                          {change.before ?? '—'} → {change.after ?? '—'}
                        </span>
                        {isRestorable(change) ? (
                          <Button
                            variant="outlined"
                            size="s"
                            onClick={() => patch(restoreField(draft, change.path, initial))}
                          >
                            {t('tavernDiffRestore')}
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </>
                )
              })()}
            </div>
          ) : null}
        </div>
        <div className={styles.fieldWide}>
          <div className={styles.entryFlags}>
            <Button
              variant="outlined"
              size="s"
              onClick={() => {
                if (previewHtml !== null) {
                  setPreviewHtml(null)
                  return
                }
                const state = useTavern.getState()
                setPreviewHtml(
                  renderCardPageHtml(draft, {
                    locale,
                    userName: state.userName || 'User',
                    persona: state.persona,
                    greetingIndex,
                  })
                )
              }}
            >
              {previewHtml === null ? t('tavernCardPreview') : t('tavernCardPreviewHide')}
            </Button>
            {isFrontendGreeting(greetingOptions[greetingIndex] ?? '') ? (
              <span className={styles.chipBadge}>{t('tavernFrontendGreetingBadge')}</span>
            ) : null}
          </div>
          {previewHtml !== null ? (
            <iframe
              className={clsx(styles.previewFrame, styles.cardPreviewFrame)}
              sandbox=""
              srcDoc={previewHtml}
              title={t('tavernCardPreviewTitle')}
            />
          ) : null}
        </div>
        <div className={styles.startRow}>
          <label className={styles.smallField}>
            <span className={styles.fieldLabel}>{t('tavernGreetingLabel')}</span>
            <Select
              value={String(greetingIndex)}
              options={greetingOptions.map((_, index) => ({
                value: String(index),
                label: `${index + 1}`,
              }))}
              onChange={(value) => setGreetingIndex(Number(value))}
              ariaLabel={t('tavernGreetingLabel')}
            />
          </label>
          <label className={styles.smallField}>
            <span className={styles.fieldLabel}>{t('tavernPresetLabel')}</span>
            <Select
              value={presetId}
              options={[
                { value: '', label: t('tavernPresetGlobal') },
                ...presets.map((preset) => ({ value: preset.id, label: preset.name || '—' })),
              ]}
              onChange={setPresetId}
              ariaLabel={t('tavernPresetLabel')}
            />
          </label>
          <label className={styles.smallField}>
            <span className={styles.fieldLabel}>{t('tavernBookLabel')}</span>
            <Select
              value={draft.bookId ?? ''}
              options={[
                { value: '', label: t('tavernBookNone') },
                ...books.map((book) => ({ value: book.id, label: book.name || '—' })),
              ]}
              onChange={(value) =>
                patch({ ...(value ? { bookId: value } : { bookId: undefined }) })
              }
              ariaLabel={t('tavernBookLabel')}
            />
          </label>
        </div>
        <div className={styles.noteRow}>
          <label className={styles.flagToggle} title={t('tavernAuthorNotePlaceholder')}>
            <Switch checked={noteOn} onChange={setNoteOn} label={t('tavernAuthorNote')} />
            <span>{t('tavernAuthorNote')}</span>
          </label>
          {noteOn ? (
            <>
              <input
                className={styles.inputWide}
                value={noteText}
                maxLength={TAVERN_LIMITS.AUTH_NOTE}
                placeholder={t('tavernAuthorNotePlaceholder')}
                onChange={(event) => setNoteText(event.target.value)}
              />
              <input
                className={styles.numInput}
                type="number"
                min={1}
                max={TAVERN_LIMITS.DEPTH_MAX}
                value={noteDepth}
                onChange={(event) =>
                  setNoteDepth(
                    Math.min(Math.max(Number(event.target.value) || 1, 1), TAVERN_LIMITS.DEPTH_MAX)
                  )
                }
                aria-label={t('tavernAuthorNoteDepth')}
              />
            </>
          ) : null}
        </div>
        <div className={styles.fieldWide}>
          <span className={styles.fieldLabel}>{t('tavernQuickReplies')}</span>
          {quickReplies.map((quick, index) => (
            <div key={quick.id} className={styles.altRow}>
              <input
                className={styles.input}
                value={quick.label}
                maxLength={TAVERN_LIMITS.QUICK_LABEL}
                placeholder={t('tavernQuickLabel')}
                onChange={(event) => {
                  const next = [...quickReplies]
                  next[index] = { ...quick, label: event.target.value }
                  setQuickReplies(next)
                }}
              />
              <input
                className={styles.input}
                value={quick.text}
                maxLength={TAVERN_LIMITS.QUICK_TEXT}
                placeholder={t('tavernQuickText')}
                onChange={(event) => {
                  const next = [...quickReplies]
                  next[index] = { ...quick, text: event.target.value }
                  setQuickReplies(next)
                }}
              />
              <IconButton
                size="xs"
                icon={<IconTrashOutline16 />}
                aria-label={t('delete')}
                onClick={() => setQuickReplies(quickReplies.filter((_, i) => i !== index))}
              />
            </div>
          ))}
          {quickReplies.length < TAVERN_LIMITS.QUICK_REPLIES ? (
            <Button
              variant="outlined"
              size="s"
              onClick={() =>
                setQuickReplies([
                  ...quickReplies,
                  { id: `q${Date.now().toString(36)}-${quickReplies.length}`, label: '', text: '' },
                ])
              }
            >
              {t('tavernQuickAdd')}
            </Button>
          ) : null}
          <span className={styles.hint}>{t('tavernQuickHint')}</span>
        </div>
      </div>
    </Modal>
  )
}

/* ---------------------------------- 世界书编辑 ---------------------------------- */

const EntryRow = ({
  entry,
  onChange,
  onDelete,
}: {
  entry: LoreEntry
  onChange: (next: LoreEntry) => void
  onDelete: () => void
}) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const patch = (part: Partial<LoreEntry>) => onChange({ ...entry, ...part })
  // issue #18 追加反馈：Keys / Secondary keys 此前每次按键都 split+trim+filter，
  // 尾随逗号/空格被即时吞掉，无法直接输入多词关键词。改草稿态字符串、失焦才解析回数组；
  // entryId 变化（切换编辑的条目）时重新同步草稿。
  const [keysDraft, setKeysDraft] = useState(entry.keys.join(', '))
  const [secondaryDraft, setSecondaryDraft] = useState(entry.secondaryKeys.join(', '))
  useEffect(() => {
    setKeysDraft(entry.keys.join(', '))
    setSecondaryDraft(entry.secondaryKeys.join(', '))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.id])
  const parseKeys = (raw: string): string[] =>
    raw
      .split(',')
      .map((item) => item.trim().slice(0, TAVERN_LIMITS.KEY))
      .filter((item) => item !== '')
      .slice(0, TAVERN_LIMITS.KEYS_PER_ENTRY)
  return (
    <div className={styles.entryRow}>
      <div className={styles.entryHead}>
        <span title={t('tavernBookEntryEnabledHint')}>
          <Switch
            checked={entry.enabled}
            onChange={(value) => patch({ enabled: value })}
            label={t('tavernBookEntryEnabled')}
          />
        </span>
        <button type="button" className={styles.entryTitle} onClick={() => setOpen(!open)}>
          {entry.comment ||
            entry.keys.join(', ') ||
            (entry.constant ? t('tavernBookEntryConstant') : '—')}
        </button>
        <span className={styles.entryMeta}>
          {entry.constant ? 'C' : ''}
          {entry.useRegex ? 'R' : ''}
          {entry.position === 'depth' ? `@${entry.depth}` : `#${entry.order}`}
        </span>
        <IconButton
          size="xs"
          icon={<IconTrashOutline16 />}
          aria-label={t('delete')}
          onClick={onDelete}
        />
      </div>
      {open ? (
        <div className={styles.entryBody}>
          <label className={styles.labeledField}>
            <span className={styles.fieldLabel}>{t('tavernBookEntryComment')}</span>
            <input
              className={styles.input}
              value={entry.comment}
              placeholder={t('tavernBookEntryComment')}
              maxLength={TAVERN_LIMITS.NAME}
              onChange={(event) => patch({ comment: event.target.value })}
            />
          </label>
          <label className={styles.labeledField}>
            <span className={styles.fieldLabel}>{t('tavernBookEntryKeys')}</span>
            <input
              className={styles.input}
              value={keysDraft}
              placeholder="cat, dog"
              onChange={(event) => setKeysDraft(event.target.value)}
              onBlur={() => {
                patch({ keys: parseKeys(keysDraft) })
                setKeysDraft(parseKeys(keysDraft).join(', '))
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
              }}
            />
          </label>
          <label className={styles.labeledField}>
            <span className={styles.fieldLabel}>{t('tavernBookEntrySecondary')}</span>
            <input
              className={styles.input}
              value={secondaryDraft}
              placeholder="cat, dog"
              onChange={(event) => setSecondaryDraft(event.target.value)}
              onBlur={() => {
                patch({ secondaryKeys: parseKeys(secondaryDraft) })
                setSecondaryDraft(parseKeys(secondaryDraft).join(', '))
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
              }}
            />
          </label>
          <label className={styles.labeledField}>
            <span className={styles.fieldLabel}>{t('tavernBookEntryContentLabel')}</span>
            <textarea
              className={styles.textarea}
              rows={4}
              value={entry.content}
              maxLength={TAVERN_LIMITS.ENTRY_CONTENT}
              placeholder={t('tavernBookEntryContentPlaceholder')}
              onChange={(event) => patch({ content: event.target.value })}
            />
          </label>
          <div className={styles.entryFlags}>
            <label className={styles.miniField}>
              <span className={styles.fieldLabel}>{t('tavernBookEntryPosition')}</span>
              <Select
                value={entry.position}
                options={[
                  { value: 'defs', label: t('tavernPosDefs') },
                  { value: 'depth', label: t('tavernPosDepth') },
                ]}
                onChange={(value) => patch({ position: value })}
                ariaLabel={t('tavernBookEntryPosition')}
              />
            </label>
            <label className={styles.miniField}>
              <span className={styles.fieldLabel}>{t('tavernBookEntryOrder')}</span>
              <input
                className={styles.numInput}
                type="number"
                min={0}
                max={999}
                value={entry.order}
                title={t('tavernBookEntryOrderHint')}
                onChange={(event) =>
                  patch({ order: Math.min(Math.max(Number(event.target.value) || 0, 0), 999) })
                }
                aria-label={t('tavernBookEntryOrder')}
              />
            </label>
            <label className={styles.miniField}>
              <span className={styles.fieldLabel}>{t('tavernBookEntryDepth')}</span>
              <input
                className={styles.numInput}
                type="number"
                min={1}
                max={TAVERN_LIMITS.DEPTH_MAX}
                value={entry.depth}
                title={t('tavernBookEntryDepthHint')}
                onChange={(event) =>
                  patch({
                    depth: Math.min(
                      Math.max(Number(event.target.value) || 1, 1),
                      TAVERN_LIMITS.DEPTH_MAX
                    ),
                  })
                }
                aria-label={t('tavernBookEntryDepth')}
              />
            </label>
            {(
              [
                ['constant', 'tavernBookEntryConstant', 'tavernBookEntryConstantHint'],
                ['selective', 'tavernBookEntrySelective', 'tavernBookEntrySelectiveHint'],
                ['caseSensitive', 'tavernBookEntryCase', 'tavernBookEntryCaseHint'],
                ['wholeWord', 'tavernBookEntryWhole', 'tavernBookEntryWholeHint'],
                ['useRegex', 'tavernBookEntryRegex', 'tavernBookEntryRegexHint'],
              ] as const
            ).map(([key, labelKey, hintKey]) => (
              <label key={key} className={styles.flagToggle} title={t(hintKey)}>
                <Switch
                  checked={entry[key]}
                  onChange={(value) => patch({ [key]: value } as Partial<LoreEntry>)}
                  label={t(labelKey)}
                />
                <span>{t(labelKey)}</span>
              </label>
            ))}
          </div>
          {/* 触发模拟扩展（2.7.46，rolecard-editor 移植）：概率 / 组 / 粘性 / 冷却 / 延迟 */}
          <div className={styles.entryFlags}>
            <label className={styles.miniField} title={t('tavernBookEntryProbabilityHint')}>
              <span className={styles.fieldLabel}>{t('tavernBookEntryProbability')}</span>
              <input
                className={styles.numInput}
                type="number"
                min={0}
                max={100}
                value={entry.probability ?? 100}
                onChange={(event) => {
                  const value = Math.min(
                    100,
                    Math.max(0, Math.round(Number(event.target.value) || 0))
                  )
                  patch({ probability: value < 100 ? value : undefined })
                }}
              />
            </label>
            <label className={styles.miniField} title={t('tavernBookEntryGroupHint')}>
              <span className={styles.fieldLabel}>{t('tavernBookEntryGroup')}</span>
              <input
                className={styles.input}
                value={entry.group ?? ''}
                maxLength={TAVERN_LIMITS.NAME}
                placeholder="—"
                onChange={(event) => {
                  const value = event.target.value.trim()
                  patch(
                    value === '' ? { group: undefined, groupWeight: undefined } : { group: value }
                  )
                }}
              />
            </label>
            {entry.group ? (
              <label className={styles.miniField}>
                <span className={styles.fieldLabel}>{t('tavernBookEntryGroupWeight')}</span>
                <input
                  className={styles.numInput}
                  type="number"
                  min={0}
                  max={100}
                  value={entry.groupWeight ?? 100}
                  onChange={(event) => {
                    const value = Math.min(
                      100,
                      Math.max(0, Math.round(Number(event.target.value) || 0))
                    )
                    patch({ groupWeight: value !== 100 ? value : undefined })
                  }}
                />
              </label>
            ) : null}
            {(
              [
                ['sticky', 'tavernBookEntrySticky', 'tavernBookEntryStickyHint'],
                ['cooldown', 'tavernBookEntryCooldown', 'tavernBookEntryCooldownHint'],
                ['delay', 'tavernBookEntryDelay', 'tavernBookEntryDelayHint'],
              ] as const
            ).map(([key, labelKey, hintKey]) => (
              <label key={key} className={styles.miniField} title={t(hintKey)}>
                <span className={styles.fieldLabel}>{t(labelKey)}</span>
                <input
                  className={styles.numInput}
                  type="number"
                  min={0}
                  max={100}
                  value={entry[key] ?? 0}
                  onChange={(event) => {
                    const value = Math.min(
                      100,
                      Math.max(0, Math.round(Number(event.target.value) || 0))
                    )
                    patch({ [key]: value > 0 ? value : undefined } as Partial<LoreEntry>)
                  }}
                />
              </label>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

const BookEditor = ({ bookId, onClose }: { bookId: string; onClose: () => void }) => {
  const t = useTranslate()
  const book = useTavern((state) => state.books.find((item) => item.id === bookId))
  const [simText, setSimText] = useState('')
  const traditional = useSettings((state) => state.locale === 'zh-TW')
  const [simReport, setSimReport] = useState<string | null>(null)
  // issue #18：世界书名称用草稿态输入，onChange 不即时归一（否则尾随空格被吞、清空被回填），
  // 只在失焦时提交给 store 统一 trim + 回退 + 截断。切书时重新同步草稿。
  const [nameDraft, setNameDraft] = useState(book?.name ?? '')
  useEffect(() => {
    setNameDraft(book?.name ?? '')
    // 仅在切换书籍时重置草稿；编辑期间保持用户正在输入的原文（含空格/空串）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId])
  if (!book) {
    return null
  }
  const patch = (part: Partial<LoreBook>) => useTavern.getState().upsertBook({ ...book, ...part })
  return (
    <Modal
      title={book.name || t('tavernTabBooks')}
      closable
      onClose={onClose}
      contentStyle={{ width: 'min(860px, 94vw)', maxHeight: '88vh' }}
      mainClassName={styles.editorMain}
      footer={
        <div className={styles.editorFooter}>
          <Button
            variant="outlined"
            size="m"
            onClick={() => {
              const name = book.name.trim() || 'worldbook'
              downloadBlob(
                `${name}.json`,
                new Blob([JSON.stringify(loreBookToSt(book), null, 2)], {
                  type: 'application/json',
                })
              )
            }}
          >
            {t('tavernBookExport')}
          </Button>
          <Button variant="primary" size="m" onClick={onClose}>
            {t('close')}
          </Button>
        </div>
      }
    >
      <div className={styles.bookMeta}>
        <label className={styles.labeledField}>
          <span className={styles.fieldLabel}>{t('tavernBookName')}</span>
          <input
            className={styles.input}
            value={nameDraft}
            maxLength={TAVERN_LIMITS.BOOK_NAME}
            placeholder={t('tavernBookName')}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={() => {
              patch({ name: nameDraft })
              // 读回归一后的值（store 是单一真源：trim + 空回退 + 截断）
              const committed =
                useTavern.getState().books.find((item) => item.id === bookId)?.name ?? nameDraft
              setNameDraft(committed)
            }}
          />
        </label>
        <label className={styles.miniField}>
          <span className={styles.fieldLabel}>{t('tavernBookScanDepth')}</span>
          <input
            className={styles.numInput}
            type="number"
            min={1}
            max={10}
            value={book.scanDepth}
            title={t('tavernBookScanDepthHint')}
            onChange={(event) =>
              patch({ scanDepth: Math.min(Math.max(Number(event.target.value) || 2, 1), 10) })
            }
          />
        </label>
        <label className={styles.miniField}>
          <span className={styles.fieldLabel}>{t('tavernBookBudget')}</span>
          <input
            className={styles.numInput}
            type="number"
            min={100}
            max={32000}
            step={128}
            value={book.budgetTokens}
            title={t('tavernBookBudgetHint')}
            onChange={(event) =>
              patch({
                budgetTokens: Math.min(Math.max(Number(event.target.value) || 1024, 100), 32000),
              })
            }
          />
        </label>
        <label className={styles.flagToggle} title={t('tavernBookRecursiveHint')}>
          <Switch
            checked={book.recursive}
            onChange={(value) => patch({ recursive: value })}
            label={t('tavernBookRecursive')}
          />
          <span>{t('tavernBookRecursive')}</span>
        </label>
      </div>
      {book.entries.map((entry) => (
        <EntryRow
          key={entry.id}
          entry={entry}
          onChange={(next) =>
            patch({ entries: book.entries.map((item) => (item.id === next.id ? next : item)) })
          }
          onDelete={() => patch({ entries: book.entries.filter((item) => item.id !== entry.id) })}
        />
      ))}
      <Button
        variant="outlined"
        size="s"
        onClick={() => {
          if (book.entries.length >= TAVERN_LIMITS.ENTRIES_PER_BOOK) {
            showToast({ key: 'tavernBookEntryLimit' })
            return
          }
          patch({ entries: [...book.entries, freshEntry()] })
        }}
      >
        {t('tavernBookAddEntry')}
      </Button>

      {/* 触发模拟（2.7.46，rolecard-editor 移植）：贴一段模拟对话，逐轮看哪些条目激活与原因 */}
      <div className={styles.simPanel}>
        <div className={styles.fieldLabel}>{t('tavernSimTitle')}</div>
        <span className={styles.hint}>{t('tavernSimDesc')}</span>
        <textarea
          className={styles.textarea}
          rows={5}
          value={simText}
          placeholder={t('tavernSimPlaceholder')}
          onChange={(event) => setSimText(event.target.value)}
        />
        <div className={styles.entryFlags}>
          <Button
            variant="primary"
            size="s"
            onClick={() => {
              const messages = parseSimTranscript(simText)
              if (!messages.length) {
                showToast({ key: 'tavernSimNeedsMessages' })
                return
              }
              const results = simulateWorldInfo({ books: [book], messages, traditional })
              setSimReport(formatTurnReport(results, [book], traditional))
            }}
          >
            {t('tavernSimRun')}
          </Button>
          {simReport !== null ? (
            <span className={styles.hint}>{t('tavernSimBudgetNote')}</span>
          ) : null}
        </div>
        {simReport !== null ? <pre className={styles.simReport}>{simReport}</pre> : null}
      </div>
    </Modal>
  )
}

/* ---------------------------------- 主视图 ---------------------------------- */

export const TavernView = () => {
  const t = useTranslate()
  const siderCollapsed = useSiderCollapsed()
  const tab = useTavernView((state) => state.tab)
  const setTab = useTavernView((state) => state.setTab)
  const cards = useTavern((state) => state.cards)
  const books = useTavern((state) => state.books)
  const presets = useTavern((state) => state.presets)
  const persona = useTavern((state) => state.persona)
  const userName = useTavern((state) => state.userName)
  const [editingCard, setEditingCard] = useState<TavernCard | null>(null)
  const [editingBook, setEditingBook] = useState<string | null>(null)
  const [groupMode, setGroupMode] = useState(false)
  const [groupSel, setGroupSel] = useState<string[]>([])
  // 卡库开场白选择（2.7.49 需求1）：cardId → 选用的开场白下标（0 = 默认，n≥1 = 备选 n）；
  // 只在本次酒馆面板生命周期内记忆，「开始对话」时作为 SessionTavern.greetingIndex 落到会话。
  const [greetingSel, setGreetingSel] = useState<Record<string, number>>({})
  const [cardFilter, setCardFilter] = useState('')
  const cardFileRef = useRef<HTMLInputElement>(null)
  const bookFileRef = useRef<HTMLInputElement>(null)
  const chatFileRef = useRef<HTMLInputElement>(null)
  const libFileRef = useRef<HTMLInputElement>(null)

  const needle = cardFilter.trim().toLowerCase()
  const filteredCards = needle
    ? cards.filter(
        (card) =>
          card.name.toLowerCase().includes(needle) ||
          card.tags.some((tag) => tag.toLowerCase().includes(needle))
      )
    : cards

  const importCards = async (files: File[]) => {
    let ok = 0
    for (const file of files) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const parsed = parseCardBytes(bytes)
        const card = normalizeCard(parsed.card)
        if (!card) {
          continue
        }
        const raw = parsed.card as Record<string, unknown>
        const bookRaw =
          (raw.data as Record<string, unknown> | undefined)?.character_book ?? raw.character_book
        const embedded = characterBookToLoreBook(bookRaw, card.name)
        if (embedded) {
          useTavern.getState().upsertBook({
            ...freshBook(`${card.name} Book`),
            id: embedded.bookId,
            entries: embedded.entries,
          })
          card.bookId = embedded.bookId
        }
        card.avatar = parsed.png ? pngToAvatarDataUrl(parsed.png) : svgAvatar(card.name)
        if (!useTavern.getState().upsertCard(card)) {
          showToast({ key: 'tavernCardLimit' })
          break
        }
        ok += 1
      } catch {
        showToast({ key: 'tavernImportFailed', params: { name: file.name.slice(0, 40) } })
      }
    }
    if (ok > 0) {
      showToast({ key: 'tavernImported', params: { count: ok } })
    }
  }

  const importBookFile = async (file: File) => {
    try {
      const json = JSON.parse(await file.text()) as unknown
      const book = parseStWorldbook(json)
      if (!book) {
        showToast({ key: 'tavernImportFailed', params: { name: file.name.slice(0, 40) } })
        return
      }
      useTavern.getState().upsertBook(book)
      showToast({ key: 'tavernBookImported', params: { count: book.entries.length } })
    } catch {
      showToast({ key: 'tavernImportFailed', params: { name: file.name.slice(0, 40) } })
    }
  }

  const importChatFile = async (file: File) => {
    try {
      const parsed = parseStChat(await file.text())
      if (!parsed) {
        showToast({ key: 'tavernImportFailed', params: { name: file.name.slice(0, 40) } })
        return
      }
      const turns = stMessagesToTurns(
        parsed.messages,
        parsed.header.character_name,
        parsed.header.user_name
      )
      const state = useTavern.getState()
      const card =
        state.cards.find(
          (item) => item.name.toLowerCase() === parsed.header.character_name.toLowerCase()
        ) ??
        (() => {
          const created: TavernCard = {
            ...freshCard(),
            name: parsed.header.character_name || 'Char',
          }
          if (!state.upsertCard(created)) {
            return null
          }
          return created
        })()
      if (!card) {
        showToast({ key: 'tavernCardLimit' })
        return
      }
      const id = importTavernStChat({
        cardId: card.id,
        userName: parsed.header.user_name,
        turns: turns.map((turn) => ({ role: turn.role, text: turn.content })),
      })
      if (id) {
        closeTavern()
      } else {
        showToast({ key: 'tavernChatFailed' })
      }
    } catch {
      showToast({ key: 'tavernImportFailed', params: { name: file.name.slice(0, 40) } })
    }
  }

  return (
    <div className={styles.view}>
      <div className={styles.header}>
        <div className={clsx(styles.heading, siderCollapsed && styles.headingCollapsed)}>
          <div className={styles.title}>{t('tavernTitle')}</div>
          <div className={styles.subtitle}>{t('tavernSubtitle')}</div>
        </div>
        <div className={styles.tabs} role="tablist">
          {(
            [
              ['cards', t('tavernTabCards')],
              ['books', t('tavernTabBooks')],
              ['presets', t('tavernTabPresets')],
              ['novel', t('tavernTabNovel')],
              ['templates', t('tavernTabTemplates')],
              ['regex', t('tavernTabRegex')],
              ['personas', t('tavernTabPersonas')],
              ['settings', t('tavernTabSettings')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? styles.tabActive : styles.tab}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <IconButton
          size="xl"
          tone="primary"
          icon={<IconCloseOutline16 />}
          aria-label={t('close')}
          onClick={closeTavern}
        />
      </div>

      {tab === 'cards' ? (
        <div className={styles.pane}>
          <div className={styles.toolbar}>
            <input
              ref={cardFileRef}
              type="file"
              accept="image/png,.png,.json"
              multiple
              style={{ display: 'none' }}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ''
                void importCards(files)
              }}
            />
            <Button variant="primary" size="m" onClick={() => cardFileRef.current?.click()}>
              {t('tavernImportCards')}
            </Button>
            <Button variant="outlined" size="m" onClick={() => setEditingCard(freshCard())}>
              {t('tavernNewCard')}
            </Button>
            <input
              ref={chatFileRef}
              type="file"
              accept=".jsonl,.jsonl"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) {
                  void importChatFile(file)
                }
              }}
            />
            <Button variant="outlined" size="m" onClick={() => chatFileRef.current?.click()}>
              {t('tavernImportChat')}
            </Button>
            <Button
              variant={groupMode ? 'primary' : 'outlined'}
              size="m"
              onClick={() => {
                setGroupMode((value) => !value)
                setGroupSel([])
              }}
            >
              {t('tavernGroupMode')}
            </Button>
            {groupMode ? (
              <>
                <span className={styles.count}>
                  {t('tavernGroupSelected', { count: groupSel.length })}
                </span>
                {/* 群聊开场白（2.7.49 需求1）：群聊首条取第一位卡的开场白，这里只选这位的备选；
                    其余各卡沿用各自 greetingIndex（默认 0），不强求逐卡选择 */}
                {(() => {
                  const head = cards.find((item) => item.id === groupSel[0])
                  if (!head || head.alternateGreetings.length === 0) {
                    return null
                  }
                  return (
                    <label className={styles.miniField}>
                      <span className={styles.fieldLabel}>{t('tavernGreetingLabel')}</span>
                      <select
                        className={styles.input}
                        aria-label={t('tavernGreetingLabel')}
                        value={String(
                          clampGreetingIndex(head, greetingSel[head.id] ?? head.greetingIndex)
                        )}
                        onChange={(event) =>
                          setGreetingSel((prev) => ({
                            ...prev,
                            [head.id]: Number(event.target.value),
                          }))
                        }
                      >
                        {greetingChoices(head).map((_, index) => (
                          <option key={index} value={String(index)}>
                            {index === 0
                              ? t('tavernGreetingDefault')
                              : t('tavernGreetingAlt', { count: index })}
                          </option>
                        ))}
                      </select>
                    </label>
                  )
                })()}
                <Button
                  variant="primary"
                  size="m"
                  onClick={() => {
                    if (groupSel.length < 2) {
                      showToast({ key: 'tavernGroupNeedTwo' })
                      return
                    }
                    const head = cards.find((item) => item.id === groupSel[0])
                    const picked = head
                      ? clampGreetingIndex(head, greetingSel[head.id] ?? head.greetingIndex)
                      : 0
                    // 同单卡口径：显式传下标，「默认」覆盖第一位卡自带的 greetingIndex
                    const id = startTavernGroupChat(groupSel, { greetingIndex: picked })
                    if (id) {
                      closeTavern()
                    } else {
                      showToast({ key: 'tavernChatFailed' })
                    }
                  }}
                >
                  {t('tavernGroupStart')}
                </Button>
                <Button variant="outlined" size="m" onClick={() => setGroupSel([])}>
                  {t('tavernGroupClear')}
                </Button>
              </>
            ) : (
              <span className={styles.count}>{cards.length}</span>
            )}
            <input
              className={styles.filterInput}
              value={cardFilter}
              placeholder={t('tavernFilterPlaceholder')}
              onChange={(event) => setCardFilter(event.target.value)}
            />
          </div>
          {groupMode ? <div className={styles.hint}>{t('tavernGroupHint')}</div> : null}
          {filteredCards.length === 0 ? (
            <div className={styles.empty}>
              {cards.length === 0 ? t('tavernNoCards') : t('tavernFilterPlaceholder')}
            </div>
          ) : (
            <div className={styles.grid}>
              {filteredCards.map((card) => {
                const selected = groupSel.includes(card.id)
                const toggleSelect = () =>
                  setGroupSel((prev) => {
                    if (prev.includes(card.id)) {
                      return prev.filter((id) => id !== card.id)
                    }
                    if (prev.length >= TAVERN_LIMITS.GROUP_CARDS) {
                      showToast({ key: 'tavernGroupMax' })
                      return prev
                    }
                    return [...prev, card.id]
                  })
                return (
                  <div
                    key={card.id}
                    className={
                      groupMode && selected ? `${styles.tile} ${styles.tileSelected}` : styles.tile
                    }
                    onClick={groupMode ? toggleSelect : undefined}
                    role={groupMode ? 'button' : undefined}
                    tabIndex={groupMode ? 0 : undefined}
                    onKeyDown={
                      groupMode
                        ? (event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault()
                              toggleSelect()
                            }
                          }
                        : undefined
                    }
                  >
                    {groupMode ? (
                      <div className={styles.tileCheck} aria-hidden>
                        {selected ? '✓' : ''}
                      </div>
                    ) : null}
                    {card.avatar === '' ? (
                      <div className={styles.tileAvatarFallback}>
                        {(card.name || '?').slice(0, 1)}
                      </div>
                    ) : (
                      <img className={styles.tileAvatar} src={card.avatar} alt="" />
                    )}
                    <div className={styles.tileName} title={card.name}>
                      {card.name}
                    </div>
                    {card.tags.length ? (
                      <div className={styles.tileTags}>{card.tags.slice(0, 3).join(' · ')}</div>
                    ) : null}
                    {groupMode ? null : card.alternateGreetings.length > 0 ? (
                      /* 开场白选择器（2.7.49 需求1）：卡有 v3 附加开场白才出现，默认跟随卡自身 greetingIndex */
                      <label className={styles.miniField}>
                        <span className={styles.fieldLabel}>{t('tavernGreetingLabel')}</span>
                        <select
                          className={styles.input}
                          aria-label={t('tavernGreetingLabel')}
                          value={String(
                            clampGreetingIndex(card, greetingSel[card.id] ?? card.greetingIndex)
                          )}
                          onChange={(event) =>
                            setGreetingSel((prev) => ({
                              ...prev,
                              [card.id]: Number(event.target.value),
                            }))
                          }
                        >
                          {greetingChoices(card).map((_, index) => (
                            <option key={index} value={String(index)}>
                              {index === 0
                                ? t('tavernGreetingDefault')
                                : t('tavernGreetingAlt', { count: index })}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {groupMode ? null : (
                      <div className={styles.tileActions}>
                        <Button
                          variant="primary"
                          size="s"
                          onClick={() => {
                            const picked = clampGreetingIndex(
                              card,
                              greetingSel[card.id] ?? card.greetingIndex
                            )
                            // 显式传下标：0 = 「默认」也要覆盖卡自带的 greetingIndex
                            const id = startTavernChat(card.id, { greetingIndex: picked })
                            if (id) {
                              closeTavern()
                            } else {
                              showToast({ key: 'tavernChatFailed' })
                            }
                          }}
                        >
                          {t('tavernCardChat')}
                        </Button>
                        <IconButton
                          size="xs"
                          icon={<IconEditOutline16 />}
                          aria-label={t('tavernCardEdit')}
                          onClick={() => setEditingCard(card)}
                        />
                        <IconButton
                          size="xs"
                          icon={<IconTrashOutline16 />}
                          aria-label={t('delete')}
                          onClick={() => {
                            useTavern.getState().deleteCard(card.id)
                            showToast({ key: 'tavernCardDeleted' })
                          }}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'books' ? (
        <div className={styles.pane}>
          <div className={styles.toolbar}>
            <input
              ref={bookFileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) {
                  void importBookFile(file)
                }
              }}
            />
            <Button variant="primary" size="m" onClick={() => bookFileRef.current?.click()}>
              {t('tavernBookImport')}
            </Button>
            <Button
              variant="outlined"
              size="m"
              onClick={() => {
                const state = useTavern.getState()
                if (state.books.length >= TAVERN_LIMITS.BOOKS) {
                  showToast({ key: 'tavernBookLimit' })
                  return
                }
                const book = freshBook('')
                state.upsertBook(book)
                setEditingBook(book.id)
              }}
            >
              {t('tavernNewBook')}
            </Button>
            <span className={styles.hint}>{t('tavernBooksUsageHint')}</span>
            <span className={styles.count}>{books.length}</span>
          </div>
          {books.length === 0 ? (
            <div className={styles.empty}>{t('tavernNoBooks')}</div>
          ) : (
            <div className={styles.list}>
              {books.map((book) => (
                <div key={book.id} className={styles.listRow}>
                  <button
                    type="button"
                    className={styles.listTitle}
                    onClick={() => setEditingBook(book.id)}
                  >
                    {book.name || '—'}
                  </button>
                  <span className={styles.entryMeta}>
                    {book.entries.filter((entry) => entry.enabled).length}/{book.entries.length}
                  </span>
                  {/* 2.7.67 反馈3：世界书直接开聊——不选卡也能互动过剧情（NARRATOR 模式） */}
                  <Button
                    variant="primary"
                    size="s"
                    onClick={() => {
                      const id = startBookChat(book.id)
                      if (id) {
                        closeTavern()
                      } else {
                        showToast({ key: 'tavernChatFailed' })
                      }
                    }}
                  >
                    {t('tavernCardChat')}
                  </Button>
                  <IconButton
                    size="xs"
                    icon={<IconEditOutline16 />}
                    aria-label={t('tavernCardEdit')}
                    onClick={() => setEditingBook(book.id)}
                  />
                  <IconButton
                    size="xs"
                    icon={<IconTrashOutline16 />}
                    aria-label={t('delete')}
                    onClick={() => useTavern.getState().deleteBook(book.id)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'presets' ? (
        <div className={styles.pane}>
          <div className={styles.toolbar}>
            <Button
              variant="primary"
              size="m"
              onClick={() => {
                const state = useTavern.getState()
                if (state.presets.length >= TAVERN_LIMITS.PRESETS) {
                  showToast({ key: 'tavernPresetLimit' })
                  return
                }
                state.upsertPreset(freshPreset())
              }}
            >
              {t('tavernPresetAdd')}
            </Button>
            <span className={styles.hint}>{t('tavernPresetHint')}</span>
            <span className={styles.count}>{presets.length}</span>
          </div>
          {presets.length === 0 ? (
            <div className={styles.empty}>{t('tavernNoPresets')}</div>
          ) : (
            <div className={styles.list}>
              {presets.map((preset) => {
                const patchPreset = (part: Partial<TavernPreset>) =>
                  useTavern.getState().upsertPreset({ ...preset, ...part })
                const num = (value: string, min: number, max: number, fallback: number) => {
                  const parsed = Number(value)
                  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, min), max) : fallback
                }
                return (
                  <div key={preset.id} className={styles.listRow}>
                    <input
                      className={styles.input}
                      value={preset.name}
                      maxLength={TAVERN_LIMITS.NAME}
                      placeholder={t('tavernPresetName')}
                      onChange={(event) => patchPreset({ name: event.target.value })}
                    />
                    {(
                      [
                        ['temperature', t('tavernPresetTemperature'), -1, 2, 0.1],
                        ['topP', t('tavernPresetTopP'), -1, 1, 0.05],
                        ['frequencyPenalty', t('tavernPresetFreq'), 0, 2, 0.1],
                        ['presencePenalty', t('tavernPresetPres'), 0, 2, 0.1],
                      ] as const
                    ).map(([key, label, min, max, step]) => (
                      <label key={key} className={styles.flag}>
                        <span className={styles.fieldLabel}>{label}</span>
                        <input
                          className={styles.numInput}
                          type="number"
                          min={min}
                          max={max}
                          step={step}
                          value={preset[key]}
                          onChange={(event) =>
                            patchPreset({
                              [key]: num(event.target.value, min, max, preset[key]),
                            } as Partial<TavernPreset>)
                          }
                        />
                      </label>
                    ))}
                    <IconButton
                      size="xs"
                      icon={<IconTrashOutline16 />}
                      aria-label={t('delete')}
                      onClick={() => useTavern.getState().deletePreset(preset.id)}
                    />
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'settings' ? (
        <div className={styles.pane}>
          <div className={styles.form}>
            <label className={styles.fieldWide}>
              <span className={styles.fieldLabel}>{t('tavernUserName')}</span>
              <input
                className={styles.input}
                value={userName}
                maxLength={TAVERN_LIMITS.USER_NAME}
                placeholder={t('tavernUserNamePlaceholder')}
                onChange={(event) => useTavern.getState().setUserName(event.target.value)}
              />
              <span className={styles.hint}>{t('tavernUserNameDesc')}</span>
            </label>
            <label className={styles.fieldWide}>
              <span className={styles.fieldLabel}>{t('tavernPersona')}</span>
              <textarea
                className={styles.textarea}
                rows={5}
                value={persona}
                maxLength={TAVERN_LIMITS.PERSONA}
                placeholder={t('tavernPersonaPlaceholder')}
                onChange={(event) => useTavern.getState().setPersona(event.target.value)}
              />
              <span className={styles.hint}>{t('tavernPersonaDesc')}</span>
            </label>
            <div className={styles.toolbar}>
              <Button
                variant="outlined"
                size="m"
                onClick={() => {
                  const json = useTavern.getState().exportTavern()
                  downloadBlob('tavern.json', new Blob([json], { type: 'application/json' }))
                }}
              >
                {t('tavernExportAll')}
              </Button>
              <input
                ref={libFileRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) {
                    return
                  }
                  void file.text().then((text) => {
                    let result = { ok: false }
                    try {
                      result = useTavern.getState().importTavern(text)
                    } catch {
                      result = { ok: false }
                    }
                    showToast({
                      key: result.ok ? 'tavernImportAllDone' : 'tavernImportAllFailed',
                    })
                  })
                }}
              />
              <Button variant="outlined" size="m" onClick={() => libFileRef.current?.click()}>
                {t('tavernImportAll')}
              </Button>
            </div>
            <p className={styles.hint}>{t('tavernLicenseNote')}</p>
          </div>
        </div>
      ) : null}

      {tab === 'novel' ? <NovelPane /> : null}
      {tab === 'templates' ? <TemplatesPane /> : null}
      {tab === 'regex' ? <RegexPane /> : null}
      {tab === 'personas' ? (
        <div className={styles.pane}>
          <RolePersonaImportBar />
          <PersonasPane />
        </div>
      ) : null}

      {editingCard ? <CardEditor card={editingCard} onClose={() => setEditingCard(null)} /> : null}
      {editingBook ? (
        <BookEditor bookId={editingBook} onClose={() => setEditingBook(null)} />
      ) : null}
    </div>
  )
}

/** 顶栏入口按钮：打开酒馆 · 角色卡页 */
export const openTavernCards = () => {
  useTavernView.getState().openTavern('cards')
}
