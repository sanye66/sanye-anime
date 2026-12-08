export type CapabilityState = 'supported' | 'unsupported' | 'unknown'

export interface MediaCapabilityInput {
  mimeType: string
  codecs?: string
  width?: number
  height?: number
  frameRate?: number
  bitrate?: number
  contentType?: 'file' | 'media-source'
}

export interface MediaCapabilityResult extends MediaCapabilityInput {
  state: CapabilityState
  reason: string
}

function safeType(input: MediaCapabilityInput) {
  return [input.mimeType, input.codecs].filter(Boolean).join(input.codecs?.startsWith(';') ? '' : '; codecs="') +
    (input.codecs && !input.codecs.startsWith(';') ? '"' : '')
}

export function canPlayMediaType(video: Pick<HTMLVideoElement, 'canPlayType'>, input: MediaCapabilityInput) {
  try {
    const answer = video.canPlayType(safeType(input))
    return answer === 'probably' ? 'supported' : answer === 'maybe' ? 'unknown' : 'unsupported'
  } catch {
    return 'unknown'
  }
}

export async function probeMediaCapabilities(
  video: Pick<HTMLVideoElement, 'canPlayType'>,
  inputs: readonly MediaCapabilityInput[],
  mediaCapabilities?: { decodingInfo?: (configuration: MediaDecodingConfiguration) => Promise<MediaCapabilitiesDecodingInfo> },
) {
  const results: MediaCapabilityResult[] = []
  for (const input of inputs) {
    const fallback = canPlayMediaType(video, input)
    if (!mediaCapabilities?.decodingInfo) {
      results.push({ ...input, state: fallback, reason: fallback === 'unsupported' ? '浏览器 canPlayType 不支持' : '仅能确认容器/编码声明' })
      continue
    }
    try {
      const info = await mediaCapabilities.decodingInfo({
        type: input.contentType ?? 'file',
        video: {
          contentType: safeType(input),
          width: input.width ?? 1920,
          height: input.height ?? 1080,
          bitrate: input.bitrate ?? 8_000_000,
          framerate: input.frameRate ?? 60,
        },
      })
      results.push({
        ...input,
        state: info.supported ? 'supported' : 'unsupported',
        reason: info.supported ? 'MediaCapabilities 支持' : 'MediaCapabilities 明确不支持',
      })
    } catch {
      results.push({ ...input, state: fallback, reason: fallback === 'unknown' ? '能力探测失败，只能读取 canPlayType' : 'MediaCapabilities 探测失败' })
    }
  }
  return results
}
