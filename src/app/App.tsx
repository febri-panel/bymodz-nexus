import clsx from 'clsx'
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  type ReactNode,
  type TouchEvent,
} from 'react'
import { useTranslate } from '../i18n/index.js'
import { useSettings } from '../services/settings.js'
import {
  useIsMobile,
  useMobileViewport,
  usePreventPageScroll,
  useSiderCollapsed,
} from './viewport.js'
import {
  bindChatPersistence,
  initChat,
  retrySaveSessions,
  selectSession,
  useChatStore,
} from '../services/chat/store.js'
import { SearchPanel } from '../components/search/SearchPanel.js'
import { closeSearchPanel } from '../components/search/searchPanelState.js'
import { SessionView } from '../components/session/SessionView.js'
import { MobileHeader } from '../components/session/MobileHeader.js'
import { Welcome } from '../components/session/Welcome.js'
import {
  ensureApiKey,
  openSettings,
  useSettingsDialog,
} from '../components/settings/settingsDialogState.js'
import { consumeOpenParam } from '../services/telegram/vmJump.js'
import { parseDecryptLink } from '../services/telegram/share.js'
import { setClosingConfirmation } from '../services/telegram/actions.js'
import { ToolApprovalDialog } from '../components/agent/ToolApprovalDialog.js'
import { useStatsDialog } from '../components/session/statsDialogState.js'
import { useDeveloperTools } from '../components/session/developerToolsState.js'
import { BetaModeDialog } from '../components/sider/BetaModeDialog.js'
import { VoiceCallOverlay } from '../components/chatInput/VoiceCallOverlay.js'
import { useShareRoute } from '../services/share/route.js'
import { useTavern, useTavernView } from '../services/tavern/tavernStore.js'
import { useDocs, closeDocs } from '../services/docs/docsStore.js'
import { useBackHandler } from '../services/nativeBack.js'
import { ErrorBoundary } from '../components/base/ErrorBoundary.js'
import { closeLab, useLab } from '../services/lab/labStore.js'
import { syncBridge } from '../services/mcpBridge/executor.js'
import { Toast } from '../components/base/Toast.js'
import { showToast } from '../components/base/toastState.js'
import { onUploadNotice } from '../services/attachments.js'
import { Button } from '../components/base/Button.js'
import { stopReadAloud } from '../services/speech/readAloud.js'
import { CollapsedSider } from '../components/sider/CollapsedSider.js'
import {
  closeMobileSider,
  openMobileSider,
  useMobileSider,
} from '../components/sider/mobileSiderState.js'
import { MobileSider, Sider } from '../components/sider/Sider.js'
import { openSessionSearch } from '../components/sider/sessionSearchState.js'
import { isMac } from '../utils/platform.js'
import { ViewLoader } from '../components/base/ViewLoader.js'
import { NanoVMHost } from '../components/nanovm/NanoVMHost.js'
import { PullToUnkernel } from '../components/unkernel/PullToUnkernel.js'
import { UnkernelPanel } from '../components/unkernel/UnkernelPanel.js'
import { isLocalModel, isWebllmModel, webllmModelId } from '../services/local/catalog.js'
import { loadModel, refreshDownloaded } from '../services/local/engine.js'
import { useLocalModels } from '../services/local/store.js'
import styles from './App.module.css'

/**
 * 重面板按需加载（2.7.67 需求3）：文档（docsContent + docsTW ≈273KB）、酒馆（≈1MB 组件树）、
 * 实验台、分享页、解密页、设置弹窗（含记忆/RAG 等全部设置分区）都是条件挂载的界面，
 * 打进首屏 main.js 只让冷启动多背几百 KB gzip——用 React.lazy 拆成 async chunk，
 * 只在对应状态首次为真时拉取。UnkernelPanel/PullToUnkernel 不拆：它们要在应用启动即
 * 注册 distro 修复 SW 并常驻手势层，延后挂载会破坏「首开即赶上切片」的时序。
 */
const DocsView = lazy(() =>
  import('../components/docs/DocsView.js').then((m) => ({ default: m.DocsView }))
)
const TavernView = lazy(() =>
  import('../components/tavern/TavernView.js').then((m) => ({ default: m.TavernView }))
)
const LabView = lazy(() =>
  import('../components/lab/LabView.js').then((m) => ({ default: m.LabView }))
)
const ShareView = lazy(() =>
  import('../components/share/ShareView.js').then((m) => ({ default: m.ShareView }))
)
const TgDecryptView = lazy(() =>
  import('../components/telegram/TgDecryptView.js').then((m) => ({ default: m.TgDecryptView }))
)
const SettingsDialog = lazy(() =>
  import('../components/settings/SettingsDialog.js').then((m) => ({ default: m.SettingsDialog }))
)
const StatsDialog = lazy(() =>
  import('../components/session/StatsDialog.js').then((m) => ({ default: m.StatsDialog }))
)
const DeveloperToolsDialog = lazy(() =>
  import('../components/session/DeveloperToolsDialog.js').then((m) => ({
    default: m.DeveloperToolsDialog,
  }))
)

/** 懒挂载面板的统一兜底（2.7.67 反馈1）：与主界面同款的居中加载动画，不再是空白闪烁 */
const Lazy = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<ViewLoader />}>{children}</Suspense>
)

export const App = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const locale = useSettings((state) => state.locale)
  // 移动端侧边栏以独立抽屉管理开合状态；桌面收起态由共享 hook 判定
  const siderCollapsed = useSiderCollapsed()
  const ready = useChatStore((state) => state.ready)
  const initError = useChatStore((state) => state.initError)
  const saveError = useChatStore((state) => Object.values(state.sessionSaveErrors).some(Boolean))
  const importingHistory = useChatStore((state) => state.importingHistory)
  const session = useChatStore((state) =>
    state.activeId !== null && Object.hasOwn(state.sessionCache, state.activeId)
      ? state.sessionCache[state.activeId]
      : undefined
  )
  const sessionLoadError = useChatStore((state) =>
    state.activeId === null ? false : state.sessionLoadErrors[state.activeId] === true
  )
  const frameRef = useMobileViewport(isMobile)
  const streaming = useChatStore((state) =>
    state.activeId === null ? false : Object.hasOwn(state.streaming, state.activeId)
  )
  const activeId = useChatStore((state) => state.activeId)
  const labOpen = useLab((state) => state.open)
  const docsOpen = useDocs((state) => state.open)
  const tavernOpen = useTavernView((state) => state.open)
  // 懒挂载面板的门控标志：状态 store 文件都是几十行的 zustand，静态引入无成本
  const settingsOpen = useSettingsDialog((state) => state.open)
  const statsOpen = useStatsDialog((state) => state.open)
  const devToolsOpen = useDeveloperTools((state) => state.open)
  const mobileSiderOpen = useMobileSider((state) => state.open) && isMobile
  const shareRoute = useShareRoute()
  // APK 返回手势：先关最上层浮层（抽屉 / 项目文档 / 实验台），都不开时才走历史或退出
  useBackHandler(mobileSiderOpen, closeMobileSider)
  useBackHandler(docsOpen && !shareRoute, closeDocs)
  useBackHandler(labOpen && !shareRoute, closeLab)
  useBackHandler(tavernOpen && !shareRoute, () => useTavernView.getState().closeTavern())
  // 2.7.56 TMA 深链：外部浏览器跳转按钮落地 ?open=<vm>，这里消费并直达对应设置区
  useEffect(() => {
    const target = consumeOpenParam()
    if (target === 'webvm' || target === 'nanovm') {
      openSettings('nanovm')
    } else if (target === 'unkernel') {
      openSettings('unkernel')
    }
  }, [])
  // 流式生成期间开启 Mini App 关闭确认，防误滑丢回答（非 TMA 空操作）
  useEffect(() => {
    setClosingConfirmation(streaming)
  }, [streaming])
  const mainRef = useRef<HTMLElement>(null)
  const gestureRef = useRef<{
    startX: number
    startY: number
    startTime: number
    initialOpen: boolean
    drawerWidth: number
    offset: number
    axis: 'pending' | 'x' | 'y'
  } | null>(null)

  /** 抽屉边缘手势：避免和聊天区 / 代码块里的横向滚动抢事件 */
  const hasHorizontalScroll = (target: EventTarget | null) => {
    let node = target as HTMLElement | null
    while (node && node !== mainRef.current) {
      if (node.scrollWidth > node.clientWidth + 2) {
        const overflowX = getComputedStyle(node).overflowX
        if (overflowX === 'auto' || overflowX === 'scroll') {
          return true
        }
      }
      node = node.parentElement
    }
    return false
  }

  const onTouchStart = (event: TouchEvent<HTMLElement>) => {
    if (!isMobile || event.touches.length !== 1) {
      return
    }
    const touch = event.touches[0]
    const initialOpen = useMobileSider.getState().open
    if (!initialOpen && hasHorizontalScroll(event.target)) {
      return
    }
    const drawerWidth = Math.min(300, window.innerWidth - 56)
    gestureRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      initialOpen,
      drawerWidth,
      offset: initialOpen ? drawerWidth : 0,
      axis: 'pending',
    }
  }

  const onTouchMove = (event: TouchEvent<HTMLElement>) => {
    const gesture = gestureRef.current
    const main = mainRef.current
    if (!gesture || !main || event.touches.length !== 1) {
      return
    }
    const touch = event.touches[0]
    const dx = touch.clientX - gesture.startX
    const dy = touch.clientY - gesture.startY
    if (gesture.axis === 'pending') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
        return
      }
      if (Math.abs(dy) >= Math.abs(dx) || (!gesture.initialOpen && dx <= 0)) {
        gesture.axis = 'y'
        return
      }
      gesture.axis = 'x'
    }
    if (gesture.axis !== 'x') {
      return
    }
    const offset = gesture.initialOpen
      ? Math.max(0, Math.min(gesture.drawerWidth, gesture.drawerWidth + dx))
      : Math.max(0, Math.min(gesture.drawerWidth, dx))
    gesture.offset = offset
    const radius = Math.min(20, (offset / gesture.drawerWidth) * 20)
    main.style.transition = 'none'
    main.style.transform = `translate3d(${offset}px, 0, 0)`
    main.style.borderRadius = `${radius}px`
  }

  const finishTouch = () => {
    const gesture = gestureRef.current
    const main = mainRef.current
    gestureRef.current = null
    if (!gesture || !main || gesture.axis !== 'x') {
      return
    }
    main.style.transition = ''
    main.style.transform = ''
    main.style.borderRadius = ''
    const elapsed = Math.max(1, Date.now() - gesture.startTime)
    const startOffset = gesture.initialOpen ? gesture.drawerWidth : 0
    const velocity = (gesture.offset - startOffset) / elapsed
    let nextOpen: boolean
    if (velocity > 0.35) {
      nextOpen = true
    } else if (velocity < -0.35) {
      nextOpen = false
    } else {
      nextOpen = gesture.initialOpen
        ? gesture.offset > gesture.drawerWidth * 0.7
        : gesture.offset > gesture.drawerWidth * 0.28
    }
    if (nextOpen) {
      openMobileSider()
    } else {
      closeMobileSider()
    }
  }

  usePreventPageScroll(isMobile)

  // 首屏加载页：界面已经提交到 DOM，先推满进度再等一帧淡出，避免淡出动画盖住首帧绘制
  useEffect(() => {
    const boot = window.__boot
    if (!boot) {
      return
    }
    boot.progress(0.94)
    const frame = requestAnimationFrame(() => boot.ready())
    return () => cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  // 文件数、存储空间达到上限时，附件上只显示「上传失败」，原因用 toast 说明
  useEffect(() => onUploadNotice(showToast), [])
  useEffect(bindChatPersistence, [])
  // 2.7.55 MCP 浏览器执行器：持久化开启后，刷新即自动回连 Worker（无需进设置页）
  useEffect(() => {
    syncBridge()
  }, [])

  // 搜索结果面板只属于当前会话
  useEffect(closeSearchPanel, [activeId])
  // 切换会话时停止朗读
  useEffect(stopReadAloud, [activeId])
  // 移动端选中会话、切换布局后收起抽屉
  // 全局快捷键：Ctrl/⌘+K 打开会话搜索
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const matched = isMac() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
      if (!matched || event.key.toLowerCase() !== 'k') {
        return
      }
      event.preventDefault()
      openSessionSearch()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(closeMobileSider, [activeId, isMobile])

  useEffect(() => {
    void initChat()
    // 酒馆（SillyTavern 移植）：角色卡 / 世界书从 localStorage 恢复，坏数据整段回默认
    useTavern.getState().hydrate()
    // 分享页是只读的公共页面：不弹 API Key，也不该在别人打开链接时提示登录
    const sharing = window.location.hash.startsWith('#/share/')
    // 首次打开先在设置里输入 API Key；选中本地模型时不需要云端 Key
    if (!sharing && !isLocalModel(useSettings.getState().model)) {
      ensureApiKey()
    }
  }, [])

  // 自动加载：开启后刷新页面即把上次的浏览器模型放进显存，失败时静默（设置页能看到原因）
  useEffect(() => {
    const model = useSettings.getState().model
    if (!useLocalModels.getState().autoLoad || !isWebllmModel(model)) {
      return
    }
    const modelId = webllmModelId(model)
    void (async () => {
      if (!useLocalModels.getState().catalogSynced) {
        await refreshDownloaded([modelId])
      }
      if (useLocalModels.getState().downloaded[modelId]) {
        await loadModel(modelId)
      }
    })().catch(() => {})
  }, [])

  if (shareRoute !== null) {
    return (
      <Lazy>
        <ShareView route={shareRoute} />
      </Lazy>
    )
  }

  // 加密分享深链（?tgdec=1&ref=…#k=…）：整页短路到解密视图
  const decryptLink = parseDecryptLink(window.location.search, window.location.hash)
  if (decryptLink !== null) {
    return (
      <Lazy>
        <TgDecryptView target={decryptLink} />
      </Lazy>
    )
  }
  return (
    <>
      <div ref={frameRef} className={styles.frame}>
        {isMobile ? <MobileSider /> : siderCollapsed ? null : <Sider />}
        <main
          ref={mainRef}
          className={clsx(
            styles.main,
            isMobile && styles.mobileMain,
            mobileSiderOpen && styles.mobileMainOpen
          )}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={finishTouch}
          onTouchCancel={finishTouch}
        >
          {saveError ? (
            <div className={styles.saveError} role="alert">
              <span>{t('sessionSaveFailed')}</span>
              <Button
                variant="outlined"
                size="s"
                disabled={importingHistory}
                onClick={retrySaveSessions}
              >
                {t('retry')}
              </Button>
            </div>
          ) : null}
          <div className={styles.workspace}>
            <div className={styles.content}>
              {siderCollapsed ? <CollapsedSider /> : null}
              {docsOpen ? (
                <Lazy>
                  <DocsView />
                </Lazy>
              ) : tavernOpen ? (
                <Lazy>
                  <TavernView />
                </Lazy>
              ) : labOpen ? (
                <ErrorBoundary
                  fallback={(error) => (
                    <div className={styles.labFallback}>
                      <div>{t('labRenderError')}</div>
                      <pre className={styles.labFallbackDetail}>{error.message}</pre>
                      <Button variant="outlined" size="m" onClick={closeLab}>
                        {t('labBack')}
                      </Button>
                    </div>
                  )}
                >
                  <Lazy>
                    <LabView />
                  </Lazy>
                </ErrorBoundary>
              ) : !ready || (activeId !== null && !session) ? (
                <div className={styles.loadingView}>
                  {isMobile ? <MobileHeader /> : null}
                  <div className={styles.loadingState} role="status" aria-live="polite">
                    <span>
                      {(!ready ? initError : sessionLoadError)
                        ? t(!ready ? 'sessionListLoadFailed' : 'sessionLoadFailed')
                        : t('sessionLoading')}
                    </span>
                    {(!ready ? initError : sessionLoadError) ? (
                      <Button
                        variant="outlined"
                        size="m"
                        onClick={() => {
                          if (!ready) {
                            void initChat()
                          } else if (activeId !== null) {
                            selectSession(activeId)
                          }
                        }}
                      >
                        {t('retry')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : session ? (
                <SessionView
                  session={session}
                  streaming={streaming}
                  siderCollapsed={siderCollapsed}
                />
              ) : (
                <Welcome />
              )}
            </div>
            <PullToUnkernel />
            <NanoVMHost />
          </div>
          {mobileSiderOpen ? (
            <div className={styles.mobileBackdrop} onClick={closeMobileSider} aria-hidden />
          ) : null}
        </main>
        <SearchPanel />
      </div>
      <UnkernelPanel />
      {/* 弹窗仅在最第一次打开时拉取自身 chunk（未开的懒组件不挂载，避免首屏就加载） */}
      {settingsOpen ? (
        <Lazy>
          <SettingsDialog />
        </Lazy>
      ) : null}
      {statsOpen ? (
        <Lazy>
          <StatsDialog />
        </Lazy>
      ) : null}
      {devToolsOpen ? (
        <Lazy>
          <DeveloperToolsDialog />
        </Lazy>
      ) : null}
      <BetaModeDialog />
      <VoiceCallOverlay />
      <ToolApprovalDialog />
      <Toast />
    </>
  )
}
