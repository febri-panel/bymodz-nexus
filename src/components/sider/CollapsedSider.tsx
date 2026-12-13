import {
  IconFlaskOutline16,
  IconThinkOutline16,
  IconPanelLeftOutline16,
  IconSearchOutline16,
  IconTavernOutline16,
  NewChatIcon,
} from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { setSiderCollapsed } from '../../services/settings.js'
import { newChat } from '../../services/chat/store.js'
import { openBetaModeDialog } from './betaModeState.js'
import { useSettings } from '../../services/settings.js'
import { showToast } from '../base/toastState.js'
import { closeLab, openLab, useLab } from '../../services/lab/labStore.js'
import { closeDocs } from '../../services/docs/docsStore.js'
import { useTavernView } from '../../services/tavern/tavernStore.js'
import { shortcutLabel } from '../../utils/platform.js'
import { IconButton } from '../base/IconButton.js'
import { SessionSearch } from './SessionSearch.js'
import { closeSessionSearch, openSessionSearch, useSessionSearch } from './sessionSearchState.js'
import styles from './Sider.module.css'

/** 收起后左上角的按钮组 */
export const CollapsedSider = () => {
  const t = useTranslate()
  const searchOpen = useSessionSearch((state) => state.open)
  return (
    <div className={styles.collapsed}>
      {searchOpen ? <SessionSearch onClose={closeSessionSearch} /> : null}
      <div className={styles.collapsedGroup}>
        <IconButton
          size="m"
          tone="primary"
          icon={<IconPanelLeftOutline16 />}
          tooltip={t('expandSiderbarButton')}
          onClick={() => setSiderCollapsed(false)}
        />
        <IconButton
          size="m"
          tone="primary"
          icon={<IconSearchOutline16 />}
          tooltip={`${t('historySearchTriggerButton')} ${shortcutLabel('K')}`}
          onClick={openSessionSearch}
        />
        <IconButton
          size="m"
          tone="primary"
          icon={<NewChatIcon />}
          tooltip={t('newChat')}
          onClick={() => {
            closeLab()
            newChat()
          }}
        />
        <IconButton
          size="m"
          tone="primary"
          icon={<IconTavernOutline16 />}
          tooltip={t('tavernEntry')}
          onClick={() => useTavernView.getState().openTavern('cards')}
        />
        <IconButton
          size="m"
          tone="primary"
          icon={<IconThinkOutline16 />}
          tooltip={t('labEntry')}
          onClick={() => {
            if (useLab.getState().open) {
              closeLab()
            } else {
              closeDocs()
              openLab()
            }
          }}
        />
        <IconButton
          size="m"
          tone="primary"
          icon={<IconFlaskOutline16 />}
          tooltip={t('betaDialogTitle')}
          onClick={() => {
            if (useSettings.getState().apiProvider === 'other') {
              showToast({ key: 'apiOfficialOnly', type: 'error' })
              return
            }
            openBetaModeDialog()
          }}
        />
      </div>
    </div>
  )
}
