/** Keys shared by the settings writer and storage repair. Raw text must never be parsed as JSON. */
export const jsonSettings = {
  location: 'chat-demo:location',
  customTool: 'chat-demo:custom-injection',
  searchPoison: 'chat-demo:search-poison',
  attachmentPoison: 'chat-demo:attachment-poison',
  outputRegexes: 'chat-demo:output-regexes',
  pricingRules: 'chat-demo:pricing-rules',
  snippets: 'chat-demo:snippets',
  composerButtons: 'chat-demo:composer-buttons',
  stmModules: 'chat-demo:stm-modules',
  crossChatMemorySessionIds: 'chat-demo:cross-chat-memory-session-ids',
  asrChannel: 'chat-demo:asr-channel',
  ttsChannel: 'chat-demo:tts-channel',
  imageGenChannel: 'chat-demo:image-gen-channel',
  webSearchChannel: 'chat-demo:web-search-channel',
} as const

export const jsonSettingKeys: ReadonlySet<string> = new Set(Object.values(jsonSettings))
