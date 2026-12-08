export const PC_MEDIA_REQUEST_HEADERS = ['Referer', 'User-Agent'] as const
export type PcMediaRequestHeader = typeof PC_MEDIA_REQUEST_HEADERS[number]

export interface MediaHeaderPlan {
  allowed: boolean
  headers: Partial<Record<PcMediaRequestHeader, string>>
  reason: string
}

function canonical(name: string) {
  const value = name.trim().toLowerCase()
  if (value === 'referer') return 'Referer' satisfies PcMediaRequestHeader
  if (value === 'user-agent') return 'User-Agent' satisfies PcMediaRequestHeader
  return null
}

/**
 * 标准浏览器把 Referer/User-Agent 视为禁止由页面设置的头。只有桌面主进程的
 * 精确源 webRequest 桥可以注入；浏览器模式必须显式失败，不能静默假装已携带。
 */
export function planMediaRequestHeaders(
  values: Record<string, string> | null | undefined,
  desktopAvailable: boolean,
): MediaHeaderPlan {
  const headers: Partial<Record<PcMediaRequestHeader, string>> = {}
  const entries = Object.entries(values ?? {})
  if (!entries.length) return { allowed: true, headers, reason: '' }
  if (!desktopAvailable) {
    return {
      allowed: false,
      headers,
      reason: '标准浏览器禁止为 HLS/DASH 设置 Referer 或 User-Agent，请使用桌面应用重试',
    }
  }
  for (const [rawName, rawValue] of Object.entries(values ?? {})) {
    const name = canonical(rawName)
    const value = String(rawValue ?? '').trim()
    if (!name || !value || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value)) {
      return { allowed: false, headers: {}, reason: `媒体请求头 ${rawName} 不受支持或内容无效` }
    }
    if (name === 'Referer') {
      try {
        const url = new URL(value)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('unsupported scheme')
      } catch {
        return { allowed: false, headers: {}, reason: '媒体 Referer 无效' }
      }
    }
    if (name === 'User-Agent' && value.length > 512) {
      return { allowed: false, headers: {}, reason: '媒体 User-Agent 过长' }
    }
    headers[name] = value
  }
  return { allowed: true, headers, reason: '' }
}
