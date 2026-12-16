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
import styles from './Settings.module.css'

/**
 * 服务通道设置（2.7.68 移植自 DeepChat ModelSettings 通道区）：
 * 语音识别 / 语音合成 / 生图 / 联网搜索四个子能力各自可「跟随主服务」或
 * 「自定义渠道」（OpenAI 兼容端点 / 任意 HTTP 搜索端点）。
 * 通道字段全部即时写 localStorage；密钥只存本机，不进导出历史包以外的任何远端。
 */

const ChannelCard = <T extends ServiceChannelConfig>({
  title,
  channel,
  modelPlaceholder,
  withVoice = false,
  onChange,
}: {
  title: string
  channel: T
  modelPlaceholder: string
  withVoice?: boolean
  onChange: (next: T) => void
}) => {
  const t = useTranslate()
  return (
    <div className={styles.settingsCard}>
      <div className={styles.telemetryField}>
        <span className={styles.telemetryFieldLabel}>{title}</span>
        <Select
          value={channel.mode}
          options={[
            { value: 'inherit', label: t('channelModeInherit') },
            { value: 'custom', label: t('channelModeCustom') },
          ]}
          ariaLabel={title}
          onChange={(mode) => onChange({ ...channel, mode: mode === 'custom' ? 'custom' : 'inherit' })}
        />
      </div>
      {channel.mode === 'custom' ? (
        <div className={styles.telemetryFields}>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelBaseUrlLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="url"
              spellCheck={false}
              placeholder="https://api.example.com"
              value={channel.baseUrl}
              onChange={(event) => onChange({ ...channel, baseUrl: event.target.value })}
            />
          </label>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelApiKeyLabel')}</span>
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
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelModelLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder={modelPlaceholder}
              value={channel.model}
              onChange={(event) => onChange({ ...channel, model: event.target.value })}
            />
          </label>
          {withVoice && 'voice' in channel ? (
            <label className={styles.telemetryField}>
              <span className={styles.telemetryFieldLabel}>{t('channelVoiceLabel')}</span>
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
        </div>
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
    <div className={styles.settingsCard}>
      <div className={styles.telemetryField}>
        <span className={styles.telemetryFieldLabel}>{t('channelImageGenTitle')}</span>
        <Switch
          checked={channel.enabled}
          onChange={(enabled) => patch({ enabled })}
          label={t('channelImageGenTitle')}
        />
      </div>
      {channel.enabled ? (
        <div className={styles.telemetryFields}>
          <div className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelProtocolLabel')}</span>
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
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelBaseUrlLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="url"
              spellCheck={false}
              placeholder="https://api.example.com"
              value={channel.baseUrl}
              onChange={(event) => patch({ baseUrl: event.target.value })}
            />
          </label>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelApiKeyLabel')}</span>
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
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelModelLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder="gemini-2.5-flash-image / doubao-seedream / ..."
              value={channel.model}
              onChange={(event) => patch({ model: event.target.value })}
            />
          </label>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelSizeLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder="1024x1024"
              value={channel.size}
              onChange={(event) => patch({ size: event.target.value })}
            />
          </label>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelHeadersLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder={t('channelHeadersHint')}
              value={channel.customHeaders}
              onChange={(event) => patch({ customHeaders: event.target.value })}
            />
          </label>
          <div className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelRequireConfirmLabel')}</span>
            <Switch
              checked={channel.requireConfirm}
              onChange={(requireConfirm) => patch({ requireConfirm })}
              label={t('channelRequireConfirmLabel')}
            />
          </div>
        </div>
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
    <div className={styles.settingsCard}>
      <div className={styles.telemetryField}>
        <span className={styles.telemetryFieldLabel}>{t('channelWebSearchTitle')}</span>
        <Select
          value={channel.mode}
          options={[
            { value: 'inherit', label: t('channelModeInherit') },
            { value: 'custom', label: t('channelModeCustom') },
          ]}
          ariaLabel={t('channelWebSearchTitle')}
          onChange={(mode) => patch({ mode: mode === 'custom' ? 'custom' : 'inherit' })}
        />
      </div>
      {channel.mode === 'custom' ? (
        <div className={styles.telemetryFields}>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelEndpointLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="url"
              spellCheck={false}
              placeholder="https://searx.example.com/search?format=json"
              value={channel.endpoint}
              onChange={(event) => patch({ endpoint: event.target.value })}
            />
          </label>
          <div className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelMethodLabel')}</span>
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
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelApiKeyLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={channel.apiKey}
              onChange={(event) => patch({ apiKey: event.target.value })}
            />
          </label>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelQueryParamLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder="query"
              value={channel.queryParam}
              onChange={(event) => patch({ queryParam: event.target.value })}
            />
          </label>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelMaxResultsLabel')}</span>
            <input
              className={styles.telemetryInput}
              type="number"
              min={1}
              max={20}
              value={channel.maxResults}
              onChange={(event) => patch({ maxResults: Number(event.target.value) })}
            />
          </label>
          <label className={styles.telemetryField}>
            <span className={styles.telemetryFieldLabel}>{t('channelHeadersLabel')}</span>
            <input
              className={styles.telemetryInput}
              spellCheck={false}
              placeholder={t('channelHeadersHint')}
              value={channel.customHeaders}
              onChange={(event) => patch({ customHeaders: event.target.value })}
            />
          </label>
        </div>
      ) : null}
    </div>
  )
}

/** 模型分组的「服务通道」小节 */
export const ServiceChannelsSetting = () => {
  const t = useTranslate()
  const asrChannel = useSettings((state) => state.asrChannel)
  const ttsChannel = useSettings((state) => state.ttsChannel)
  return (
    <>
      <div className={styles.groupLabel}>{t('modelSettingsChannelsTitle')}</div>
      <div className={styles.description}>{t('modelSettingsChannelsHint')}</div>
      <ChannelCard
        title={t('channelAsrTitle')}
        channel={asrChannel}
        modelPlaceholder="whisper-1"
        onChange={setAsrChannel}
      />
      <ChannelCard
        title={t('channelTtsTitle')}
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

/** 通用分组的「语音通话」小节（2.7.68，含 dsh-Go 风格通话参数） */
export const VoiceCallSetting = () => {
  const t = useTranslate()
  const voiceCallEnabled = useSettings((state) => state.voiceCallEnabled)
  const voiceSystemPrompt = useSettings((state) => state.voiceSystemPrompt)
  const voiceAutoSend = useSettings((state) => state.voiceAutoSend)
  const voiceBargeIn = useSettings((state) => state.voiceBargeIn)
  const voiceSilenceMs = useSettings((state) => state.voiceSilenceMs)
  return (
    <>
      <div className={styles.groupLabel}>{t('voiceCallSectionTitle')}</div>
      <div className={styles.settingsCard}>
        <div className={styles.telemetryField}>
          <span className={styles.telemetryFieldLabel}>{t('voiceCallEnabledLabel')}</span>
          <Switch
            checked={voiceCallEnabled}
            onChange={setVoiceCallEnabled}
            label={t('voiceCallEnabledLabel')}
          />
        </div>
        <div className={styles.telemetryField}>
          <span className={styles.telemetryFieldLabel}>{t('voiceAutoSendLabel')}</span>
          <Switch
            checked={voiceAutoSend}
            onChange={setVoiceAutoSend}
            label={t('voiceAutoSendLabel')}
          />
        </div>
        <div className={styles.telemetryField}>
          <span className={styles.telemetryFieldLabel}>{t('voiceBargeInLabel')}</span>
          <Switch
            checked={voiceBargeIn}
            onChange={setVoiceBargeIn}
            label={t('voiceBargeInLabel')}
          />
        </div>
        <label className={styles.telemetryField}>
          <span className={styles.telemetryFieldLabel}>
            {t('voiceSilenceLabel')}（{voiceSilenceMs} ms）
          </span>
          <input
            className={styles.telemetryInput}
            type="range"
            min={400}
            max={4000}
            step={100}
            value={voiceSilenceMs}
            onChange={(event) => setVoiceSilenceMs(Number(event.target.value))}
          />
        </label>
        <div className={styles.systemPromptWrapper}>
          <span className={styles.systemPromptLabel}>{t('voiceSystemPromptLabel')}</span>
          <div className={styles.systemPromptDescription}>{t('voiceSystemPromptHint')}</div>
          <textarea
            className={styles.systemPromptTextarea}
            rows={4}
            maxLength={4000}
            placeholder={t('voiceSystemPromptPlaceholder')}
            value={voiceSystemPrompt}
            onChange={(event) => setVoiceSystemPrompt(event.target.value)}
            aria-label={t('voiceSystemPromptLabel')}
          />
        </div>
      </div>
    </>
  )
}
