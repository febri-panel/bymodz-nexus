import { useTranslate } from '../../i18n/index.js'
import {
  setAsrChannel,
  setImageGenChannel,
  setTtsChannel,
  setVoiceAutoSend,
  setVoiceBargeIn,
  setVoiceCallEnabled,
  setVoiceSilenceMs,
  setVoiceSystemPrompt,
  setWebSearchChannel,
  useSettings,
} from '../../services/settings.js'
import type {
  ImageGenChannelConfig,
  ServiceChannelConfig,
  TtsChannelConfig,
  WebSearchChannelConfig,
} from '../../services/settings.js'
import { Select } from '../base/Select.js'
import { Switch } from '../base/Switch.js'
import { ParamControl } from './ParamControls.js'
import styles from './Settings.module.css'

/**
 * 服务通道与语音通话设置（2.7.68）——视觉统一重制版：
 * 不再自造卡片样式，全部走设置页既有原语——
 * `cell`（带自动分隔线的区块）、`row + text/label/description + 右侧控件`
 * （SettingCell 同款行）、`connectorRow / connectorField + telemetryInput`
 * （同页 MCP 连接器区块的字段形态）、`poisonTextarea`（关键词拒答同款文本域）、
 * `ParamControl`（数值滑杆，与每日用量限制一致）。
 */

const ModeSelect = ({
  title,
  mode,
  onChange,
}: {
  title: string
  mode: ServiceChannelConfig['mode']
  onChange: (next: ServiceChannelConfig['mode']) => void
}) => {
  const t = useTranslate()
  return (
    <Select
      value={mode}
      options={[
        { value: 'inherit', label: t('channelModeInherit') },
        { value: 'custom', label: t('channelModeCustom') },
      ]}
      ariaLabel={title}
      onChange={(value) => onChange(value === 'custom' ? 'custom' : 'inherit')}
    />
  )
}

/** 一个子能力通道卡：行头（标题+说明+模式选择），custom 时展开字段组 */
const ChannelCard = <T extends ServiceChannelConfig>({
  title,
  description,
  channel,
  modelPlaceholder,
  withVoice = false,
  onChange,
}: {
  title: string
  description: string
  channel: T
  modelPlaceholder: string
  withVoice?: boolean
  onChange: (next: T) => void
}) => {
  const t = useTranslate()
  return (
    <div className={styles.cell}>
      <div className={styles.connectorRow}>
        <span className={styles.text}>
          <span className={styles.label}>{title}</span>
          <span className={styles.description}>{description}</span>
        </span>
        <ModeSelect
          title={title}
          mode={channel.mode}
          onChange={(mode) => onChange({ ...channel, mode })}
        />
      </div>
      {channel.mode === 'custom' ? (
        <>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelBaseUrlLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="url"
              spellCheck={false}
              placeholder="https://api.example.com"
              value={channel.baseUrl}
              onChange={(event) => onChange({ ...channel, baseUrl: event.target.value })}
            />
          </label>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelApiKeyLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="sk-..."
              value={channel.apiKey}
              onChange={(event) => onChange({ ...channel, apiKey: event.target.value })}
            />
          </label>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelModelLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder={modelPlaceholder}
              value={channel.model}
              onChange={(event) => onChange({ ...channel, model: event.target.value })}
            />
          </label>
          {withVoice && 'voice' in channel ? (
            <label className={styles.connectorField}>
              <span className={styles.label}>{t('channelVoiceLabel')}</span>
              <input
                className={styles.telemetryInput}
                spellCheck={false}
                placeholder="alloy"
                value={(channel as TtsChannelConfig).voice}
                onChange={(event) =>
                  onChange({ ...channel, voice: event.target.value || 'alloy' } as T)
                }
              />
            </label>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

const ImageGenCard = () => {
  const t = useTranslate()
  const channel = useSettings((state) => state.imageGenChannel)
  const patch = (part: Partial<ImageGenChannelConfig>) =>
    setImageGenChannel({ ...channel, ...part })
  return (
    <div className={styles.cell}>
      <div className={styles.connectorRow}>
        <span className={styles.text}>
          <span className={styles.label}>{t('channelImageGenTitle')}</span>
          <span className={styles.description}>{t('channelImageGenDesc')}</span>
        </span>
        <Switch
          checked={channel.enabled}
          onChange={(enabled) => patch({ enabled })}
          label={t('channelImageGenTitle')}
        />
      </div>
      {channel.enabled ? (
        <>
          <div className={styles.connectorRow}>
            <span className={styles.text}>
              <span className={styles.label}>{t('channelProtocolLabel')}</span>
            </span>
            <Select
              value={channel.protocol}
              options={[
                { value: 'auto', label: t('channelProtocolAuto') },
                { value: 'images', label: t('channelProtocolImages') },
                { value: 'responses', label: t('channelProtocolResponses') },
              ]}
              ariaLabel={t('channelProtocolLabel')}
              onChange={(protocol) =>
                patch({
                  protocol:
                    protocol === 'images' || protocol === 'responses' ? protocol : 'auto',
                })
              }
            />
          </div>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelBaseUrlLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="url"
              spellCheck={false}
              placeholder="https://api.example.com"
              value={channel.baseUrl}
              onChange={(event) => patch({ baseUrl: event.target.value })}
            />
          </label>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelApiKeyLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="sk-..."
              value={channel.apiKey}
              onChange={(event) => patch({ apiKey: event.target.value })}
            />
          </label>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelModelLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder="gemini-2.5-flash-image / doubao-seedream / ..."
              value={channel.model}
              onChange={(event) => patch({ model: event.target.value })}
            />
          </label>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelSizeLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder="1024x1024"
              value={channel.size}
              onChange={(event) => patch({ size: event.target.value })}
            />
          </label>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelHeadersLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder={t('channelHeadersHint')}
              value={channel.customHeaders}
              onChange={(event) => patch({ customHeaders: event.target.value })}
            />
          </label>
          <div className={styles.connectorRow}>
            <span className={styles.text}>
              <span className={styles.label}>{t('channelRequireConfirmLabel')}</span>
              <span className={styles.description}>{t('channelRequireConfirmDesc')}</span>
            </span>
            <Switch
              checked={channel.requireConfirm}
              onChange={(requireConfirm) => patch({ requireConfirm })}
              label={t('channelRequireConfirmLabel')}
            />
          </div>
        </>
      ) : null}
    </div>
  )
}

const WebSearchCard = () => {
  const t = useTranslate()
  const channel = useSettings((state) => state.webSearchChannel)
  const patch = (part: Partial<WebSearchChannelConfig>) =>
    setWebSearchChannel({ ...channel, ...part })
  return (
    <div className={styles.cell}>
      <div className={styles.connectorRow}>
        <span className={styles.text}>
          <span className={styles.label}>{t('channelWebSearchTitle')}</span>
          <span className={styles.description}>{t('channelWebSearchDesc')}</span>
        </span>
        <ModeSelect
          title={t('channelWebSearchTitle')}
          mode={channel.mode}
          onChange={(mode) => patch({ mode })}
        />
      </div>
      {channel.mode === 'custom' ? (
        <>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelEndpointLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="url"
              spellCheck={false}
              placeholder="https://searx.example.com/search?format=json"
              value={channel.endpoint}
              onChange={(event) => patch({ endpoint: event.target.value })}
            />
          </label>
          <div className={styles.connectorRow}>
            <span className={styles.text}>
              <span className={styles.label}>{t('channelMethodLabel')}</span>
            </span>
            <Select
              value={channel.method}
              options={[
                { value: 'POST', label: 'POST' },
                { value: 'GET', label: 'GET' },
              ]}
              ariaLabel={t('channelMethodLabel')}
              onChange={(method) => patch({ method: method === 'GET' ? 'GET' : 'POST' })}
            />
          </div>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelApiKeyLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={channel.apiKey}
              onChange={(event) => patch({ apiKey: event.target.value })}
            />
          </label>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelQueryParamLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder="query"
              value={channel.queryParam}
              onChange={(event) => patch({ queryParam: event.target.value })}
            />
          </label>
          <div className={styles.connectorRow}>
            <span className={styles.text}>
              <span className={styles.label}>{t('channelMaxResultsLabel')}</span>
            </span>
            <ParamControl
              label={t('channelMaxResultsLabel')}
              value={channel.maxResults}
              min={1}
              max={20}
              step={1}
              onChange={(value) => patch({ maxResults: value ?? 5 })}
            />
          </div>
          <label className={styles.connectorField}>
            <span className={styles.label}>{t('channelHeadersLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder={t('channelHeadersHint')}
              value={channel.customHeaders}
              onChange={(event) => patch({ customHeaders: event.target.value })}
            />
          </label>
        </>
      ) : null}
    </div>
  )
}

/** 模型分组末尾的「服务通道」小节 */
export const ServiceChannelsSetting = () => {
  const t = useTranslate()
  const asrChannel = useSettings((state) => state.asrChannel)
  const ttsChannel = useSettings((state) => state.ttsChannel)
  return (
    <>
      <div className={styles.groupLabel}>{t('modelSettingsChannelsTitle')}</div>
      <ChannelCard
        title={t('channelAsrTitle')}
        description={t('channelAsrDesc')}
        channel={asrChannel}
        modelPlaceholder="whisper-1"
        onChange={setAsrChannel}
      />
      <ChannelCard
        title={t('channelTtsTitle')}
        description={t('channelTtsDesc')}
        channel={ttsChannel}
        modelPlaceholder="tts-1"
        withVoice
        onChange={setTtsChannel}
      />
      <ImageGenCard />
      <WebSearchCard />
    </>
  )
}

/** 通用分组的「语音通话」小节 */
export const VoiceCallSetting = () => {
  const t = useTranslate()
  const voiceCallEnabled = useSettings((state) => state.voiceCallEnabled)
  const voiceSystemPrompt = useSettings((state) => state.voiceSystemPrompt)
  const voiceAutoSend = useSettings((state) => state.voiceAutoSend)
  const voiceBargeIn = useSettings((state) => state.voiceBargeIn)
  const voiceSilenceMs = useSettings((state) => state.voiceSilenceMs)
  return (
    <>
      <div className={styles.cell}>
        <div className={styles.row}>
          <span className={styles.text}>
            <span className={styles.label}>{t('voiceCallEnabledLabel')}</span>
            <span className={styles.description}>{t('voiceCallEnabledDesc')}</span>
          </span>
          <Switch
            checked={voiceCallEnabled}
            onChange={setVoiceCallEnabled}
            label={t('voiceCallEnabledLabel')}
          />
        </div>
      </div>
      {voiceCallEnabled ? (
        <>
          <div className={styles.cell}>
            <div className={styles.row}>
              <span className={styles.text}>
                <span className={styles.label}>{t('voiceAutoSendLabel')}</span>
                <span className={styles.description}>{t('voiceAutoSendDesc')}</span>
              </span>
              <Switch
                checked={voiceAutoSend}
                onChange={setVoiceAutoSend}
                label={t('voiceAutoSendLabel')}
              />
            </div>
          </div>
          <div className={styles.cell}>
            <div className={styles.row}>
              <span className={styles.text}>
                <span className={styles.label}>{t('voiceBargeInLabel')}</span>
                <span className={styles.description}>{t('voiceBargeInDesc')}</span>
              </span>
              <Switch
                checked={voiceBargeIn}
                onChange={setVoiceBargeIn}
                label={t('voiceBargeInLabel')}
              />
            </div>
          </div>
        </>
      ) : null}
      <div className={styles.cell}>
        <div className={styles.text}>
          <div className={styles.label}>{t('voiceSystemPromptLabel')}</div>
          <div className={styles.description}>{t('voiceSystemPromptHint')}</div>
          <textarea
            className={styles.poisonTextarea}
            rows={4}
            maxLength={4000}
            placeholder={t('voiceSystemPromptPlaceholder')}
            value={voiceSystemPrompt}
            onChange={(event) => setVoiceSystemPrompt(event.target.value)}
            aria-label={t('voiceSystemPromptLabel')}
            spellCheck={false}
            disabled={!voiceCallEnabled}
          />
        </div>
      </div>
      <div className={styles.cell}>
        <div className={styles.connectorRow}>
          <span className={styles.text}>
            <span className={styles.label}>{t('voiceSilenceLabel')}</span>
            <span className={styles.description}>{t('voiceSilenceDesc')}</span>
          </span>
          <ParamControl
            label={t('voiceSilenceLabel')}
            value={voiceSilenceMs}
            min={400}
            max={4000}
            step={100}
            onChange={(value) => setVoiceSilenceMs(value ?? 900)}
          />
        </div>
      </div>
    </>
  )
}
