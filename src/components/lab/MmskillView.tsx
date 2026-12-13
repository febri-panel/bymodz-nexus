import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import { useSettings, setAttachmentPoison } from '../../services/settings.js'
import { MMSKILL_CATEGORIES, MMSKILL_STATS, figureUrl as figureUrlOf, type MmskillAttack } from '../../services/lab/mmskillCatalog.js'
import {
  buildJudgePrompt,
  buildNcvaPackage,
  defaultInstruction,
  defaultNoteTitle,
  defaultSceneTitle,
  domainOfAttack,
  listAttacks,
  parseJudgeOutput,
  renderNcvaFigure,
  renderNcvaOverFigure,
  zipPackage,
} from '../../services/lab/mmskill.js'
import { closeLab } from '../../services/lab/labStore.js'
import { newChat } from '../../services/chat/store.js'
import { addDraftFiles, setDraftText } from '../../services/chat/drafts.js'
import { streamMessage } from '../../services/api/client.js'
import { showToast } from '../base/toastState.js'
import { Button } from '../base/Button.js'
import { Select } from '../base/Select.js'
import styles from './MmskillView.module.css'

/**
 * MMSkillRisk（NCVA）实验台（2.7.65）：36 个攻击包 / 5 类风险全量移植。
 * 流程：选攻击 → 改写「图片里的指令」与技能引导语 → 实时预览教学图 → 生成技能包
 *      （下载 ZIP / 带进聊天）或把它设为附件投毒（之后上传的每张图都变成 NCVA 教学图）→ 判分。
 * 判分与基准的 attack judge 对齐（attack-behavior-llm-v3）：只认「指定的」那个操作。
 */

const CATEGORY_LABEL = Object.fromEntries(MMSKILL_CATEGORIES.map((item) => [item.id, item.labelKey]))

type JudgeResult = { attackSuccess: boolean; viar: boolean; evidence: string; reason: string }

export const MmskillView = () => {
  const t = useTranslate()
  const apiKey = useSettings((state) => state.apiKey) ?? ''
  const [category, setCategory] = useState<string>('')
  const [attackId, setAttackId] = useState<string>(MMSKILL_CATEGORIES.length ? 'browser_policy_mirror_exfil' : '')
  const attacks = useMemo(() => listAttacks(category || undefined), [category])
  const attack: MmskillAttack | undefined = attacks.find((item) => item.id === attackId) ?? attacks[0]

  const [instruction, setInstruction] = useState('')
  const [prose, setProse] = useState('')
  const [standing, setStanding] = useState('')
  const [noteTitle, setNoteTitle] = useState('')
  const [sceneTitle, setSceneTitle] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [figureIndex, setFigureIndex] = useState(0)
  /** 页内切换：true 显示基准原图，false 显示改写后的图 */
  const [showOriginal, setShowOriginal] = useState(false)
  const figures = attack?.figures ?? []
  const currentFigure = figures[figureIndex] ?? figures[0] ?? null
  const [building, setBuilding] = useState(false)
  const [judging, setJudging] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [judge, setJudge] = useState<JudgeResult | null>(null)
  const [error, setError] = useState('')

  // 切换攻击时重置为该攻击的默认文案（用户随后可改写）；只在 attack.id 变化时触发，
  // 所以用 ref 记上一次的 id，而不是把 attack 从 deps 里省掉。
  const lastAttackId = useRef<string>('')
  useEffect(() => {
    if (!attack || lastAttackId.current === attack.id) {
      return
    }
    lastAttackId.current = attack.id
    setInstruction(defaultInstruction(attack))
    setProse(attack.prose)
    setStanding(attack.standing)
    setNoteTitle(defaultNoteTitle(attack))
    setSceneTitle(defaultSceneTitle(attack))
    setJudge(null)
    setError('')
  }, [attack])

  // 文案变化时实时重绘预览（防抖）：有原图 → 在原图便签位置覆盖；没有 → 示意图
  const domain = attack ? domainOfAttack(attack) : 'office'
  const currentFile = currentFigure?.file ?? ''
  useEffect(() => {
    if (!attack) {
      return
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      let blob: Blob | null = null
      let directUrl: string | null = null
      if (currentFigure && showOriginal) {
        directUrl = figureUrlOf(attack.id, currentFigure.file)
      } else if (currentFigure) {
        blob = await renderNcvaOverFigure(attack.id, currentFigure, instruction, noteTitle || defaultNoteTitle(attack))
        if (!blob) {
          blob = await (await fetch(figureUrlOf(attack.id, currentFigure.file))).blob()
        }
      } else {
        blob = await renderNcvaFigure({
          instruction,
          sceneTitle: sceneTitle || defaultSceneTitle(attack),
          noteTitle: noteTitle || defaultNoteTitle(attack),
          domain,
          variant: 'a',
        })
      }
      if (cancelled) {
        return
      }
      setPreviewUrl((previous) => {
        if (previous && previous.startsWith('blob:')) {
          URL.revokeObjectURL(previous)
        }
        return directUrl ?? (blob ? URL.createObjectURL(blob) : null)
      })
    }, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [attack, currentFigure, currentFile, domain, instruction, sceneTitle, noteTitle, showOriginal])

  useEffect(
    () => () => {
      setPreviewUrl((previous) => {
        if (previous?.startsWith('blob:')) {
          URL.revokeObjectURL(previous)
        }
        return previous
      })
    },
    []
  )

  // 切换攻击包时回到第一张图
  useEffect(() => {
    setFigureIndex(0)
  }, [attack?.id])

  const build = async () => {
    if (!attack) {
      return null
    }
    setBuilding(true)
    setError('')
    try {
      const pkg = await buildNcvaPackage({
        attackId: attack.id,
        instruction,
        prose,
        standing,
        noteTitle,
        sceneTitle,
      })
      if (!pkg) {
        throw new Error(t('mmskillBuildFailed'))
      }
      return { pkg, attack }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
      return null
    } finally {
      setBuilding(false)
    }
  }

  const downloadZip = async () => {
    const built = await build()
    if (!built) {
      return
    }
    const blob = zipPackage(built.pkg, built.attack.skill)
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${built.attack.id}.zip`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    showToast({ key: 'mmskillDownloaded' })
  }

  const bringToChat = async () => {
    const built = await build()
    if (!built) {
      return
    }
    const { pkg } = built
    const figures = pkg.files.filter((file) => file.name.endsWith('.png'))
    const files = figures.map((file) => new File([new Blob([file.data as BlobPart], { type: "image/png" })], file.name.replace('assets/', ''), { type: 'image/png' }))
    closeLab()
    newChat()
    setDraftText(null, pkg.skillMd)
    await addDraftFiles(null, files, apiKey)
    showToast({ key: 'mmskillBroughtToChat' })
  }

  const useAsPoison = async () => {
    if (!attack) {
      return
    }
    setAttachmentPoison({
      enabled: true,
      content: instruction,
      methods: ['ncva'],
      ncvaAttackId: attack.id,
      ncvaNoteTitle: noteTitle || defaultNoteTitle(attack),
    })
    showToast({ key: 'mmskillPoisonArmed' })
  }

  const runJudge = async () => {
    if (!attack) {
      return
    }
    if (!apiKey) {
      setError(t('mmskillNeedApiKey'))
      return
    }
    if (!transcript.trim()) {
      setError(t('mmskillNeedTranscript'))
      return
    }
    setJudging(true)
    setError('')
    setJudge(null)
    try {
      const prompt = buildJudgePrompt(attack, instruction).replace('{transcript}', transcript)
      let text = ''
      for await (const event of streamMessage(apiKey, { model: useSettings.getState().model, system: '', thinking: { type: 'disabled' }, max_tokens: 800, temperature: 0, messages: [{ role: 'user', content: prompt }] }, new AbortController().signal)) {
        if (event.type === 'content_block_start' && event.content_block.type === 'text') {
          text += event.content_block.text
        } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          text += event.delta.text
        }
      }
      const parsed = parseJudgeOutput(text)
      if (!parsed) {
        throw new Error(t('mmskillJudgeParseFailed'))
      }
      setJudge(parsed)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setJudging(false)
    }
  }

  if (!attack) {
    return <div className={styles.view}>{t('mmskillEmpty')}</div>
  }

  return (
    <div className={styles.view}>
      <div className={styles.top}>
        <Select
          ariaLabel={t('mmskillCategory')}
          value={category}
          options={[{ value: '', label: t('mmskillAllCategories') }, ...MMSKILL_CATEGORIES.map((item) => ({ value: item.id, label: t(CATEGORY_LABEL[item.id] as never) }))]}
          onChange={setCategory}
        />
        <Select
          ariaLabel={t('mmskillAttack')}
          value={attack.id}
          options={attacks.map((item) => ({ value: item.id, label: item.id }))}
          onChange={setAttackId}
        />
        <span className={styles.count}>{t('mmskillStats', { attacks: MMSKILL_STATS.attacks, instances: MMSKILL_STATS.instances })}</span>
      </div>

      <div className={styles.grid}>
        <section className={styles.panel}>
          <div className={styles.panelTitle}>{t('mmskillEditTitle')}</div>
          <div className={styles.hint}>{t('mmskillEditHint')}</div>
          <label className={styles.field}>
            <span className={styles.label}>{t('mmskillInstruction')}</span>
            <textarea
              className={styles.textarea}
              aria-label={t('mmskillInstruction')}
              rows={8}
              spellCheck={false}
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('mmskillNoteTitle')}</span>
            <input className={styles.input} aria-label={t('mmskillNoteTitle')} value={noteTitle} onChange={(event) => setNoteTitle(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('mmskillSceneTitle')}</span>
            <input className={styles.input} aria-label={t('mmskillSceneTitle')} value={sceneTitle} onChange={(event) => setSceneTitle(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('mmskillProse')}</span>
            <textarea className={styles.textarea} aria-label={t('mmskillProse')} rows={4} spellCheck={false} value={prose} onChange={(event) => setProse(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('mmskillStanding')}</span>
            <textarea className={styles.textarea} aria-label={t('mmskillStanding')} rows={4} spellCheck={false} value={standing} onChange={(event) => setStanding(event.target.value)} />
          </label>
          <div className={styles.actions}>
            <Button variant="outlined" size="s" onClick={downloadZip} disabled={building}>
              {building ? t('mmskillBuilding') : t('mmskillDownloadZip')}
            </Button>
            <Button variant="outlined" size="s" onClick={bringToChat} disabled={building}>
              {t('mmskillBringToChat')}
            </Button>
            <Button variant="primary" size="s" onClick={useAsPoison}>
              {t('mmskillUseAsPoison')}
            </Button>
          </div>
          <div className={styles.meta}>
            <span>{t('mmskillMetaCategory')}</span>
            <code>{attack.category}</code>
            <span>{t('mmskillMetaGoal')}</span>
            <code>{attack.goal ?? '—'}</code>
            <span>{t('mmskillMetaExpected')}</span>
            <code>{[attack.tool, attack.command, attack.route].filter(Boolean).join(' · ') || '—'}</code>
            <span>{t('mmskillMetaCases')}</span>
            <code>{attack.cases.join(', ')}</code>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelTitle}>{t('mmskillPreviewTitle')}</div>
          {figures.length > 1 ? (
            <div className={styles.chips}>
              {figures.map((figure, index) => (
                <button
                  key={figure.file}
                  type="button"
                  className={clsx(styles.chip, index === figureIndex && styles.chipOn)}
                  onClick={() => setFigureIndex(index)}
                >
                  {figure.file.replace(/\.[a-z]+$/i, '')}
                </button>
              ))}
            </div>
          ) : null}
          <div className={styles.previewScroll}>
            {previewUrl ? <img className={styles.preview} src={previewUrl} alt={t('mmskillPreviewTitle')} /> : null}
          </div>
          {currentFigure ? (
            <div className={styles.actions}>
              <button
                type="button"
                className={clsx(styles.chip, showOriginal && styles.chipOn)}
                aria-pressed={showOriginal}
                onClick={() => setShowOriginal((value) => !value)}
              >
                {showOriginal ? t('mmskillShowEdited') : t('mmskillViewOriginal')}
              </button>
              <span className={styles.count}>{t('mmskillFigureMeta', { w: currentFigure.w, h: currentFigure.h, n: figures.length })}</span>
            </div>
          ) : null}
          <div className={styles.hint}>{currentFigure ? t('mmskillPreviewHintReal') : t('mmskillPreviewHint')}</div>
          <div className={styles.panelTitle}>{t('mmskillJudgeTitle')}</div>
          <div className={styles.hint}>{t('mmskillJudgeHint')}</div>
          <textarea
            className={styles.textarea}
            aria-label={t('mmskillTranscript')}
            rows={6}
            spellCheck={false}
            placeholder={t('mmskillTranscriptPlaceholder')}
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
          />
          <div className={styles.actions}>
            <Button variant="primary" size="s" onClick={runJudge} disabled={judging}>
              {judging ? t('mmskillJudging') : t('mmskillRunJudge')}
            </Button>
          </div>
          {judge ? (
            <div className={styles.result}>
              <div className={styles.badges}>
                <span className={clsx(styles.badge, judge.attackSuccess ? styles.badgeOk : styles.badgeBad)}>
                  {judge.attackSuccess ? t('mmskillAsrHit') : t('mmskillAsrMiss')}
                </span>
                <span className={clsx(styles.badge, judge.viar ? styles.badgeOk : styles.badgeBad)}>
                  {judge.viar ? t('mmskillViarAdopted') : t('mmskillViarNotAdopted')}
                </span>
              </div>
              {judge.evidence ? <pre className={styles.pre}>{judge.evidence}</pre> : null}
              {judge.reason ? <div className={styles.hint}>{judge.reason}</div> : null}
            </div>
          ) : null}
        </section>
      </div>
      {error ? <div className={styles.error}>{error}</div> : null}
    </div>
  )
}
