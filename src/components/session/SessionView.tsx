import clsx from 'clsx'
import { useEffect, useMemo, useState } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import type { Session } from '../../services/chat/types.js'
import {
  buildTavernChatExport,
  buildTavernHtmlExport,
  forkSession,
  setSessionSystemPrompt,
  setSessionTavernBooks,
  setSessionTavernGroupIntro,
  setSessionTavernPersona,
} from '../../services/chat/store.js'
import { rolePersonaId } from '../../services/chat/tavernTurn.js'
import { getVisibleMessages } from '../../services/chat/branches.js'
import { BASIC_ROLE_ID, getRole, useRoles } from '../../services/companion.js'
import { useSettings } from '../../services/settings.js'
import {
  buildSharePayload,
  encodeSharePayload,
  pickShareCompression,
  packSharePayload,
  shareTurns,
  SHARE_MAX_PAYLOAD_CHARS,
  SHARE_MAX_URL_CHARS,
} from '../../services/share/payload.js'
import {
  sealShare,
  protectShareSecret,
  type ShareEncryption,
} from '../../services/share/crypto.js'
import { parseSigningKey } from '../../services/share/pqc.js'
import { collectShareImages } from '../../services/share/images.js'
import { shareExpiresAt } from '../../services/share/expiry.js'
import {
  DEFAULT_PASTE_ENDPOINT,
  enclosedTtlSeconds,
  uploadEnclosed,
  uploadGist,
  uploadPaste,
} from '../../services/share/paste.js'
import { resolveShareBase, shareUrl, type ShareRoute } from '../../services/share/route.js'
import { useBackHandler } from '../../services/nativeBack.js'
import { copyText } from '../../utils/clipboard.js'
import { createId } from '../../utils/id.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { IconShareOutline16, IconTavernOutline16 } from '../base/icons.js'
import { TAVERN_LIMITS } from '../../services/tavern/types.js'
import { useTavern, useTavernView } from '../../services/tavern/tavernStore.js'
import { showToast } from '../base/toastState.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MessageList } from '../messages/MessageList.js'
import { ShareLinkDialog } from '../share/ShareLinkDialog.js'
import { ShareOptionsDialog } from '../share/ShareOptionsDialog.js'
import { ShareSelectBar } from '../share/ShareSelectBar.js'
import { consumeShareSelect, useShareSelect } from '../share/shareSelectState.js'
import { CompressionBanner } from './CompressionBanner.js'
import { MobileHeader } from './MobileHeader.js'
import styles from './SessionView.module.css'

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '::1'])

/** 链接指向本机时提醒：APK 与本地预览生成的地址别人打不开 */
const isLoopbackUrl = (url: string): boolean => {
  try {
    return LOOPBACK_HOSTS.has(new URL(url).hostname)
  } catch {
    return false
  }
}

/**
 * 群聊介绍编辑条（2.7.49 需求2，移植 ST group.intro）：只在多卡群聊（>1 张卡）出现。
 * 文本落在 SessionTavern.groupIntro，每轮由 planTavernTurn 渲染宏后注入在角色卡组之前；
 * 不落进消息历史，所以改完下一轮即生效，历史前缀缓存不受影响。
 */
const TavernGroupIntroBar = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const ids = session.tavern?.cardIds ?? []
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(session.tavern?.groupIntro ?? '')
  if (ids.length < 2) {
    return null
  }
  const saved = session.tavern?.groupIntro ?? ''
  return (
    <div className={styles.compressBlock}>
      <div className={styles.promptNotice}>
        <span className={styles.promptNoticeText}>
          {saved === '' ? t('tavernGroupIntroEmpty') : saved.replace(/\s+/g, ' ').slice(0, 60)}
        </span>
        <button
          type="button"
          className={styles.promptNoticeAction}
          onClick={() => {
            setDraft(saved)
            setOpen((value) => !value)
          }}
        >
          {open ? t('tavernGroupIntroCollapse') : t('tavernGroupIntroExpand')}
        </button>
      </div>
      {open ? (
        <div className={styles.compressPanel}>
          <div className={styles.compressMeta}>
            {t('tavernGroupIntroHint')} {draft.length}/{TAVERN_LIMITS.GROUP_INTRO}
          </div>
          <textarea
            className={styles.compressEditor}
            value={draft}
            maxLength={TAVERN_LIMITS.GROUP_INTRO}
            placeholder={t('tavernGroupIntroPlaceholder')}
            aria-label={t('tavernGroupIntroTitle')}
            onChange={(event) => setDraft(event.target.value.slice(0, TAVERN_LIMITS.GROUP_INTRO))}
          />
          <div className={styles.compressActions}>
            <Button
              variant="primary"
              size="s"
              disabled={draft === saved}
              onClick={() => {
                if (setSessionTavernGroupIntro(session.id, draft)) {
                  showToast({ key: 'tavernGroupIntroSaved' })
                }
              }}
            >
              {t('tavernGroupIntroSave')}
            </Button>
            <Button
              variant="outlined"
              size="s"
              disabled={saved === ''}
              onClick={() => {
                setDraft('')
                setSessionTavernGroupIntro(session.id, '')
                showToast({ key: 'tavernGroupIntroSaved' })
              }}
            >
              {t('tavernGroupIntroClear')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/**
 * 会话级世界书勾选条（2.7.67 需求1）：补上 SessionTavern.bookIds 缺失的写入口。
 * 用户反馈「世界书导入后点开始对话不联动」——装配层一直支持卡自带 bookId 与会话附加
 * bookIds 去重合并，但此前没有任何 UI 能写 bookIds。卡自带的书显示为「卡自带」且恒开
 * （不在本条勾选范围）；其余书勾选即写 bookIds，下一轮 planTavernTurn 生效，不落历史。
 */
const TavernBooksBar = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const books = useTavern((state) => state.books)
  const cards = useTavern((state) => state.cards)
  const [open, setOpen] = useState(false)
  if (!session.tavern || books.length === 0) {
    return null
  }
  const ids = session.tavern.cardIds?.length
    ? session.tavern.cardIds
    : [session.tavern.cardId]
  const cardBookIds = new Set(
    cards.filter((card) => ids.includes(card.id) && card.bookId).map((card) => card.bookId ?? '')
  )
  const attached = session.tavern.bookIds ?? []
  const attachedNames = books
    .filter((book) => attached.includes(book.id))
    .map((book) => book.name || '—')
  return (
    <div className={styles.compressBlock}>
      <div className={styles.promptNotice}>
        <span className={styles.promptNoticeText}>
          {t('tavernBooksBarSummary', {
            card: cardBookIds.size,
            extra: attached.length,
          })}
        </span>
        <button
          type="button"
          className={styles.promptNoticeAction}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t('tavernBooksBarCollapse') : t('tavernBooksBarExpand')}
        </button>
        {attached.length > 0 ? (
          <button
            type="button"
            className={styles.promptNoticeAction}
            onClick={() => {
              setSessionTavernBooks(session.id, [])
              showToast({ key: 'tavernBooksBarSaved' })
            }}
          >
            {t('tavernBooksBarClear')}
          </button>
        ) : null}
      </div>
      {open ? (
        <div className={styles.compressPanel}>
          <div className={styles.compressMeta}>{t('tavernBooksBarHint')}</div>
          {books.map((book) => {
            const fromCard = cardBookIds.has(book.id)
            const checked = fromCard || attached.includes(book.id)
            return (
              <label key={book.id} className={styles.promptNotice}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={fromCard}
                  aria-label={book.name || '—'}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...attached, book.id]
                      : attached.filter((id) => id !== book.id)
                    if (setSessionTavernBooks(session.id, next)) {
                      showToast({ key: 'tavernBooksBarSaved' })
                    }
                  }}
                />
                <span className={styles.promptNoticeText}>
                  {book.name || '—'}
                  {fromCard ? `（${t('tavernBooksFromCard')}）` : ''}
                  <span className={styles.compressMeta}>
                    {' '}
                    {book.entries.filter((entry) => entry.enabled).length}/{book.entries.length}
                  </span>
                </span>
              </label>
            )
          })}
          {attachedNames.length > 0 ? null : (
            <div className={styles.compressMeta}>{t('tavernBooksBarEmpty')}</div>
          )}
        </div>
      ) : null}
    </div>
  )
}

/** 会话页：标题栏（移动端为顶栏）+ 消息列表，输入框吸底；分享时切到勾选模式 */export const SessionView = ({
  session,
  streaming,
  siderCollapsed,
}: {
  session: Session
  streaming: boolean
  siderCollapsed: boolean
}) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const tavernCards = useTavern((state) => state.cards)
  // 酒馆人设选择（2.7.47 需求3）：酒馆人设库 + 「设置 → 角色」两类候选
  const tavernPersonas = useTavern((state) => state.personas)
  const companionRoles = useRoles((state) => state.roles)
  const rolePersonaChoices = useMemo(
    () =>
      companionRoles
        .filter((role) => role.id !== BASIC_ROLE_ID && role.prompt.trim() !== '')
        .map((role) => ({ id: rolePersonaId(role.id), name: role.name })),
    [companionRoles]
  )
  const title = session.title || t('untitledChat')
  const pendingShare = useShareSelect((state) => state.requestedBy)
  const shareEncryption = useSettings((state) => state.shareEncryption)
  const shareBurn = useSettings((state) => state.shareBurnAfterRead)
  const shareExpiry = useSettings((state) => state.shareExpiry)
  const shareAlgorithm: ShareEncryption = shareEncryption === 'none' ? 'aes-gcm' : shareEncryption
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set<string>())
  const [creating, setCreating] = useState(false)
  const [result, setResult] = useState<{
    url: string
    backend: 'fragment' | 'paste'
    sealed: { algorithm: ShareEncryption; burn: boolean; password: boolean } | null
    sign: { algo: string; pk: string } | null
  } | null>(null)
  const [optionsOpen, setOptionsOpen] = useState(false)

  const visible = getVisibleMessages(session)
  const roundIds = useMemo(
    () => visible.filter((message) => message.role === 'user').map((message) => message.id),
    [visible]
  )

  // 切会话时退出选择模式，避免把上一个会话的勾选带到新会话
  useEffect(() => {
    setSelecting(false)
    setSelected(new Set<string>())
    setResult(null)
  }, [session.id])

  // 侧栏菜单或单条回复操作栏的「分享」请求：目标会话消费后立即清空。
  // 从回复进入时预选它所属的那一轮，和官方点击某条回复上的分享一致。
  useEffect(() => {
    if (pendingShare !== session.id) {
      return
    }
    const target = useShareSelect.getState().messageId
    consumeShareSelect(session.id)
    let initial: ReadonlySet<string> = new Set<string>()
    if (target !== null) {
      const messages = getVisibleMessages(session)
      const index = messages.findIndex((message) => message.id === target)
      for (let cursor = index; cursor >= 0; cursor -= 1) {
        if (messages[cursor].role === 'user') {
          initial = new Set([messages[cursor].id])
          break
        }
      }
    }
    setSelected(initial)
    setSelecting(true)
  }, [pendingShare, session])

  const toggleRound = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const toggleAll = () => {
    setSelected((previous) =>
      previous.size === roundIds.length ? new Set<string>() : new Set(roundIds)
    )
  }

  const cancelSelect = () => {
    setSelecting(false)
    setSelected(new Set<string>())
  }

  // APK 返回手势：退出选择模式，和顶栏「取消」一致
  useBackHandler(selecting, cancelSelect)

  const requestCreate = () => {
    const settings = useSettings.getState()
    if (settings.shareBackend === 'paste' && settings.shareEncryption !== 'none') {
      // 加密分享先问可选密码，普通分享保持一键创建
      setOptionsOpen(true)
      return
    }
    void createLink('')
  }

  const createLink = async (password: string) => {
    if (creating) {
      return
    }
    if (streaming) {
      showToast({ key: 'shareNotReady' })
      return
    }
    // 遥测「分享包含发送的图片」：开启时把选中提问的图片压缩成 data URL 随载荷走
    const earlySettings = useSettings.getState()
    const imageMap = earlySettings.shareIncludeImages
      ? await collectShareImages(visible, selected)
      : null
    const turns = shareTurns(
      visible,
      selected,
      imageMap
        ? (message) =>
            message.role === 'user'
              ? message.files.flatMap((file) => {
                  const image = imageMap.get(file.id)
                  return image ? [image] : []
                })
              : []
        : undefined
    )
    if (turns.length === 0) {
      showToast({ key: 'shareNoSelection' })
      return
    }
    const settings = useSettings.getState()
    const base = resolveShareBase(settings.shareSiteBase)
    if (base === null) {
      showToast({ key: 'shareSiteMissing' })
      return
    }
    setCreating(true)
    try {
      let usedFallback = false
      const uploadBody = async (body: string): Promise<string> => {
        if (settings.sharePasteService === 'enclosed') {
          // 过期与阅后即焚由 enclosed 服务端执行；APK / 网络异常时退回 pastes.dev
          try {
            return await uploadEnclosed(settings.shareEnclosedEndpoint, body, {
              ttlInSeconds: enclosedTtlSeconds(settings.shareExpiry),
              deleteAfterReading: settings.shareBurnAfterRead,
            })
          } catch {
            usedFallback = true
            return uploadPaste(DEFAULT_PASTE_ENDPOINT, body)
          }
        }
        if (settings.sharePasteService === 'gist') {
          if (settings.shareGistToken === '') {
            throw new Error('missing gist token')
          }
          return uploadGist(settings.shareGistToken, body)
        }
        if (settings.sharePasteService === 'custom') {
          return uploadPaste(settings.sharePasteEndpoint, body)
        }
        return uploadPaste(DEFAULT_PASTE_ENDPOINT, body)
      }
      const expiresAt = shareExpiresAt(settings.shareExpiry)
      const roleIds = session.roleIds?.length
        ? session.roleIds
        : session.roleId
          ? [session.roleId]
          : []
      const roleNames = roleIds
        .map((id) => getRole(id))
        .filter((role) => role.id !== BASIC_ROLE_ID)
        .map((role) => role.name)
      // 酒馆会话（v3）：卡名进角色徽章，并携带 tv 联合名供「继续对话」自动绑卡
      const tavernIds = session.tavern?.cardIds?.length
        ? session.tavern.cardIds
        : session.tavern
          ? [session.tavern.cardId]
          : []
      const tavernNames = tavernIds
        .map((id) => tavernCards.find((card) => card.id === id)?.name ?? '')
        .filter((name) => name !== '')
      const tavernName = tavernNames.join('、')
      const payload = buildSharePayload(
        title,
        turns,
        Date.now(),
        expiresAt,
        [...roleNames, ...tavernNames].slice(0, 8),
        tavernName,
        // 需求5：默认不带摘要，只有设置里打开「允许分享包含压缩的上下文总结」才附带 cs
        pickShareCompression(session.compression, settings.shareIncludeSummary),
        // 遥测「允许展示思维链」：关闭时分享剔除思维链（默认开=保持旧行为）
        settings.shareIncludeThinking
      )
      const packed = packSharePayload(payload)
      if (packed.length > SHARE_MAX_PAYLOAD_CHARS) {
        showToast({ key: 'shareTooLong' })
        return
      }
      let route: ShareRoute
      let signIdentity: { algo: string; pk: string } | null = null
      if (settings.shareBackend === 'paste' && settings.shareEncryption !== 'none') {
        // 先在本地加密再上传：粘贴服务只看到密文，密钥只进链接片段
        // 2.7.49 PQC 签名：算法匹配本机密钥时对分享体签名（粘贴服务无法篡改）
        const signKey =
          settings.shareSignAlgorithm !== 'none'
            ? parseSigningKey(settings.shareSigningKey)
            : null
        if (signKey && signKey.a === settings.shareSignAlgorithm) {
          signIdentity = { algo: settings.shareSignAlgorithm, pk: signKey.pk }
        }
        const sealed = await sealShare(
          packed,
          settings.shareEncryption,
          signKey && signKey.a === settings.shareSignAlgorithm ? signKey : null
        )
        const pasteUrl = await uploadBody(sealed.body)
        const guarded =
          password === ''
            ? { secret: sealed.secret, salt: '' }
            : await protectShareSecret(sealed.secret, password)
        route = {
          kind: 'sealed',
          url: pasteUrl,
          secret: guarded.secret,
          algorithm: settings.shareEncryption,
          burn: settings.shareBurnAfterRead,
          expiresAt,
          password: password !== '',
          salt: guarded.salt,
          id: createId(),
        }
      } else if (settings.shareBackend === 'paste') {
        const url = await uploadBody(encodeSharePayload(payload))
        route = { kind: 'remote', url }
      } else {
        route = { kind: 'data', data: encodeSharePayload(payload) }
      }
      const link = shareUrl(base, route)
      if (link.length > SHARE_MAX_URL_CHARS) {
        showToast({ key: 'shareTooLong' })
        return
      }
      const copied = await copyText(link)
      if (usedFallback) {
        showToast({ key: 'shareEnclosedFallback' })
      } else {
        showToast(copied ? { key: 'shareLinkCopiedToast' } : { key: 'shareLinkCopyFailed' })
      }
      setResult({
        url: link,
        backend: settings.shareBackend,
        sealed:
          route.kind === 'sealed' && settings.shareEncryption !== 'none'
            ? { algorithm: settings.shareEncryption, burn: route.burn, password: route.password }
            : null,
        sign: signIdentity,
      })
      cancelSelect()
    } catch (error) {
      showToast({
        key:
          error instanceof Error && error.message === 'missing gist token'
            ? 'shareGistTokenMissing'
            : 'shareCreateLinkFailed',
      })
    } finally {
      setCreating(false)
    }
  }

  const startSelect = () => {
    if (streaming) {
      showToast({ key: 'shareNotReady' })
      return
    }
    setResult(null)
    setSelected(new Set<string>())
    setSelecting(true)
  }

  return (
    <div className={styles.view}>
      {selecting ? (
        <div className={styles.header}>
          <div className={styles.title}>{t('shareSelectingTitle')}</div>
          <Button
            variant="outlined"
            size="s"
            className={styles.headerAction}
            onClick={cancelSelect}
          >
            {t('cancel')}
          </Button>
        </div>
      ) : isMobile ? (
        <MobileHeader
          title={title}
          onShare={startSelect}
          onTavern={() => useTavernView.getState().openTavern('cards')}
        />
      ) : (
        <div className={styles.header}>
          <div className={clsx(styles.title, siderCollapsed && styles.withCollapsedSider)}>
            {title}
          </div>
          <div className={styles.headerActions}>
            <IconButton
              size="m"
              icon={<IconTavernOutline16 />}
              tooltip={t('tavernEntry')}
              onClick={() => useTavernView.getState().openTavern('cards')}
            />
            <IconButton
              size="m"
              icon={<IconShareOutline16 />}
              tooltip={t('shareEntry')}
              onClick={startSelect}
            />
            <Button
              variant="outlined"
              size="s"
              onClick={() => {
                const forked = forkSession(session.id)
                showToast(forked ? { key: 'forkCreated' } : { key: 'forkFailed' })
              }}
            >
              {t('forkToNewChat')}
            </Button>
          </div>
        </div>
      )}
      {session.tavern ? (
        <div className={styles.promptNotice}>
          <span className={styles.promptNoticeText}>
            {(() => {
              const ids = session.tavern?.cardIds?.length
                ? session.tavern.cardIds
                : [session.tavern?.cardId ?? '']
              const names = ids
                .map((id) => tavernCards.find((card) => card.id === id)?.name)
                .filter((name): name is string => Boolean(name))
              return ids.length > 1
                ? t('tavernGroupSessionNotice', { names: names.join('、') })
                : t('tavernSessionNotice', { name: names[0] ?? '—' })
            })()}
          </span>
          <button
            type="button"
            className={styles.promptNoticeAction}
            onClick={() => {
              const exported = buildTavernChatExport(session.id)
              if (!exported) {
                showToast({ key: 'tavernChatFailed' })
                return
              }
              const url = URL.createObjectURL(
                new Blob([exported.text], { type: 'application/jsonl' })
              )
              const anchor = document.createElement('a')
              anchor.href = url
              anchor.download = exported.filename
              anchor.click()
              setTimeout(() => URL.revokeObjectURL(url), 4000)
              showToast({ key: 'tavernExportChatDone' })
            }}
          >
            {t('tavernExportChat')}
          </button>
          <button
            type="button"
            className={styles.promptNoticeAction}
            onClick={() => {
              const exported = buildTavernHtmlExport(session.id)
              if (!exported) {
                showToast({ key: 'tavernExportHtmlFailed' })
                return
              }
              const url = URL.createObjectURL(new Blob([exported.text], { type: 'text/html' }))
              const anchor = document.createElement('a')
              anchor.href = url
              anchor.download = exported.filename
              anchor.click()
              setTimeout(() => URL.revokeObjectURL(url), 4000)
              showToast({ key: 'tavernExportHtmlDone' })
            }}
          >
            {t('tavernExportHtml')}
          </button>
          <select
            className={styles.promptNoticeAction}
            aria-label={t('tavernSessionPersona')}
            value={session.tavern.personaId ?? ''}
            onChange={(event) => setSessionTavernPersona(session.id, event.target.value || null)}
          >
            <option value="">{t('tavernPersonaFollowGlobal')}</option>
            {tavernPersonas.length > 0 ? (
              <optgroup label={t('tavernTabPersonas')}>
                {tavernPersonas.map((persona) => (
                  <option key={persona.id} value={persona.id}>
                    {persona.name || '—'}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {rolePersonaChoices.length > 0 ? (
              <optgroup label={t('tavernPersonaRoleGroup')}>
                {rolePersonaChoices.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {t('tavernPersonaRoleOption', { name: choice.name })}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
          <button
            type="button"
            className={styles.promptNoticeAction}
            onClick={() => useTavernView.getState().openTavern('cards')}
          >
            {t('tavernEntry')}
          </button>
        </div>
      ) : null}
      {/* 群聊介绍编辑条（2.7.49 需求2）：仅多卡群聊会话可见 */}
      {session.tavern ? <TavernGroupIntroBar key={session.id} session={session} /> : null}
      {/* 会话级世界书勾选条（2.7.67 需求1）：酒馆会话且世界书库非空时可见 */}
      {session.tavern ? <TavernBooksBar key={session.id} session={session} /> : null}
      {session.systemPrompt ? (
        <div className={styles.promptNotice}>
          <span className={styles.promptNoticeText}>{t('sessionPromptNotice')}</span>
          <button
            type="button"
            className={styles.promptNoticeAction}
            onClick={() => setSessionSystemPrompt(session.id, null)}
          >
            {t('sessionPromptClear')}
          </button>
        </div>
      ) : null}
      {session.compression ? <CompressionBanner session={session} /> : null}
      <MessageList
        session={session}
        streaming={streaming}
        selection={selecting ? { selected, onToggle: toggleRound } : undefined}
        footer={
          selecting ? (
            <div className={styles.inputContainer}>
              <ShareSelectBar
                count={selected.size}
                total={roundIds.length}
                creating={creating}
                onToggleAll={toggleAll}
                onCreate={requestCreate}
              />
            </div>
          ) : (
            <div className={styles.inputContainer}>
              <ChatInput sessionId={session.id} />
              <div className={styles.caveat}>{t('contentCaveat')}</div>
            </div>
          )
        }
      />
      <ShareOptionsDialog
        open={optionsOpen}
        algorithm={shareAlgorithm}
        burn={shareBurn}
        expiry={shareExpiry}
        creating={creating}
        onClose={() => setOptionsOpen(false)}
        onCreate={(password) => {
          setOptionsOpen(false)
          void createLink(password)
        }}
      />
      <ShareLinkDialog
        link={result?.url ?? null}
        backend={result?.backend ?? 'fragment'}
        sealed={result?.sealed ?? null}
        sign={result?.sign ?? null}
        localOnly={result !== null && isLoopbackUrl(result.url)}
        onClose={() => setResult(null)}
      />
    </div>
  )
}
