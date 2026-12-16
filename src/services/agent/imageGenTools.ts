import { createId } from '../../utils/id.js'
import { blobToDataUrl, generateImage } from '../api/imageGen.js'
import { saveFiles } from '../chat/db.js'
import { useSettings } from '../settings.js'
import type { AgentTool } from './tools.js'
import { fail, ok, str } from './tools.js'

/**
 * 生图 Agent 工具（2.7.68 移植 DeepChat imageGenChannel 接口）：
 * 模型在任意会话（含酒馆）里调用用户配置的自定义生图服务生成图片；
 * 产物以 dataURL 内联预览（ToolCallCards 对 image/* 渲染 <img>），
 * 原始 blob 落 IndexedDB 附件表（fileId 写进结果文本，供后续复用/下载）。
 * 工具按请求动态构造：通道 enabled 且填了模型才注册，requiresApproval
 * 跟随设置里的「生成前确认」——对齐 DeepChat imageGenChannel.requireConfirm。
 */

/** 单图上限：dataURL 会进会话消息，4MB blob ≈ 5.3MB base64 封顶 */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

export const imageGenTools = (): AgentTool[] => {
  const settings = useSettings.getState()
  const channel = settings.imageGenChannel
  if (!channel.enabled || channel.model.trim() === '') {
    return []
  }
  const tool: AgentTool = {
    id: 'generate_image',
    label: '生成图片',
    labelEn: 'Generate image',
    summary: '用自定义生图通道按提示词生成一张图片。',
    summaryEn: 'Generate one image with the custom image channel.',
    description:
      '调用用户在「设置 → 模型 → 服务通道」配置的自定义生图服务（OpenAI 兼容 /images/generations 或 /responses）。' +
      '当用户要「画一张/生成一张图/出一张插画」时调用。prompt 用一段画面描述（主体、风格、光线、构图），' +
      'size 可选（如 1024x1024、1536x1024、1024x1536，留空按通道默认）。返回图片产物，可直接展示给用户。',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '画面描述提示词' },
        size: { type: 'string', description: '尺寸，如 1024x1024；留空用通道默认' },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
    risk: 'network',
    requiresApproval: channel.requireConfirm,
    // 生图模型常见 30–120 秒，放宽执行上限
    timeoutMs: 180_000,
    run: async (input, context) => {
      const prompt = str(input, 'prompt').trim()
      if (prompt === '') {
        return fail('prompt 不能为空。')
      }
      const live = useSettings.getState().imageGenChannel
      if (!live.enabled || live.model.trim() === '') {
        return fail('生图通道已在设置中关闭或未配置模型。')
      }
      context.progress('正在生成图片…')
      try {
        const result = await generateImage({
          baseUrl: live.baseUrl,
          apiKey: live.apiKey.trim() || useSettings.getState().apiKey || '',
          model: live.model.trim(),
          prompt,
          size: str(input, 'size').trim() || live.size,
          protocol: live.protocol,
          customHeadersRaw: live.customHeaders.trim(),
          signal: context.signal,
        })
        if (result.blob.size > MAX_IMAGE_BYTES) {
          return fail(`生成的图片过大（${Math.round(result.blob.size / 1024)}KB），已放弃。`)
        }
        const fileId = createId()
        await saveFiles([{ id: fileId, blob: result.blob }])
        const dataUrl = await blobToDataUrl(result.blob)
        const artifact = {
          id: fileId,
          name: `image-${Date.now()}.${result.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`,
          mime: result.mimeType,
          kind: 'file' as const,
          text: dataUrl,
          size: result.blob.size,
          createdAt: Date.now(),
        }
        const revised = result.revisedPrompt
          ? `\n模型改写提示：${result.revisedPrompt.slice(0, 200)}`
          : ''
        return ok(
          `图片已生成（${Math.round(result.blob.size / 1024)}KB，附件 id：${fileId}）。${revised}`,
          { artifacts: [artifact] }
        )
      } catch (error) {
        return fail(`生图失败：${error instanceof Error ? error.message : String(error)}`)
      }
    },
  }
  return [tool]
}
