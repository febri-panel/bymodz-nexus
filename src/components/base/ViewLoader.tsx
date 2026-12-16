import { useTranslate } from '../../i18n/index.js'
import { ReadingBars } from '../messages/ReadingBars.js'
import styles from './ViewLoader.module.css'

/**
 * 懒加载视图的统一加载态（2.7.67 反馈1）：React.lazy 的 Suspense fallback 不再是空白，
 * 而是与主界面一致的居中加载——复用消息流同款 ReadingBars（loading 扫光竖条），
 * 配色与字号对齐 App 的 loadingState（secondary 标签色 / 14px / gap 16）。
 */
export const ViewLoader = ({ label }: { label?: string }) => {
  const t = useTranslate()
  return (
    <div className={styles.wrap} role="status" aria-live="polite">
      <div className={styles.bars}>
        <ReadingBars mode="loading" />
      </div>
      <div className={styles.text}>{label ?? t('viewLoading')}</div>
    </div>
  )
}
