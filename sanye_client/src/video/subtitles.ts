export interface SubtitleCue { start: number; end: number; text: string }

const ASS_DEFAULT_FIELDS = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text']

function assTimestamp(value: string): number {
  const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)\.(\d{1,3})$/.exec(value.trim())
  if (!match) return NaN
  const fraction = Number(match[4]) * 10 ** (3 - match[4]!.length)
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + fraction / 1000
}

function assText(value: string): string {
  // 绘图指令不是可读字幕；直接跳过，避免把矢量路径当成文字显示。
  if (/\\p[1-9]/i.test(value)) return ''
  return value
    .replace(/\{[^}]*\}/g, '')
    .replace(/\\[Nn]/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/<[^>]*>/g, '')
    .trim()
}

function parseAssSubtitles(normalized: string): SubtitleCue[] {
  const cues: SubtitleCue[] = []
  let inEvents = false
  let fields: string[] | undefined
  for (const line of normalized.split('\n')) {
    const trimmed = line.trim()
    if (/^\[.*\]$/.test(trimmed)) {
      inEvents = trimmed.toLowerCase() === '[events]'
      continue
    }
    if (!inEvents) continue
    if (/^format\s*:/i.test(trimmed)) {
      fields = trimmed.slice(trimmed.indexOf(':') + 1).split(',').map(value => value.trim().toLowerCase())
      continue
    }
    if (!/^dialogue\s*:/i.test(trimmed)) continue
    const activeFields = fields ?? ASS_DEFAULT_FIELDS
    const startIndex = activeFields.indexOf('start')
    const endIndex = activeFields.indexOf('end')
    const textIndex = activeFields.indexOf('text')
    if (startIndex < 0 || endIndex < 0 || textIndex < 0) throw new Error('ASS 字幕缺少开始、结束或文本字段')
    const values = trimmed.slice(trimmed.indexOf(':') + 1).split(',')
    if (values.length < activeFields.length) throw new Error('ASS 字幕行字段不完整')
    const start = assTimestamp(values[startIndex] ?? '')
    const end = assTimestamp(values[endIndex] ?? '')
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end > 86400) throw new Error('ASS 字幕时间范围无效')
    const rawText = textIndex === activeFields.length - 1
      ? values.slice(textIndex).join(',')
      : values[textIndex] ?? ''
    const text = assText(rawText)
    if (!text) continue
    if (text.length > 4096) throw new Error('字幕内容无效')
    cues.push({ start, end, text })
    if (cues.length > 10000) throw new Error('字幕条目不能超过 10000 条')
  }
  if (!cues.length) throw new Error('请选择 SRT、WebVTT、ASS 或 SSA 字幕')
  return cues.sort((a, b) => a.start - b.start)
}

/** 解析本地字幕；ASS/SSA 只保留可读文本，不持久化或上传字幕正文。 */
export function parseSubtitles(content: string): SubtitleCue[] {
  if (new TextEncoder().encode(content).length > 2 * 1024 * 1024) throw new Error('字幕文件不能超过 2 MiB')
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  if (/^\[script info\]/i.test(normalized) || (/^\[events\]/im.test(normalized) && /^dialogue\s*:/im.test(normalized))) {
    return parseAssSubtitles(normalized)
  }
  const timestamp = (value: string) => {
    const match = /^(?:(\d{1,3}):)?(\d{2}):(\d{2})[.,](\d{3})$/.exec(value)
    if (!match || Number(match[2]) > 59 || Number(match[3]) > 59) return NaN
    return Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000
  }
  const cues: SubtitleCue[] = []
  for (const block of normalized.split(/\n[ \t]*\n/)) {
    const lines = block.split('\n')
    const timing = lines.findIndex(line => line.includes('-->'))
    if (timing < 0) continue
    const match = /^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines[timing]!)
    if (!match) throw new Error('字幕时间格式无效')
    const start = timestamp(match[1]!), end = timestamp(match[2]!)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end > 86400) throw new Error('字幕时间范围无效')
    const text = lines.slice(timing + 1).join('\n').replace(/<[^>]*>/g, '').trim()
    if (!text || text.length > 4096) throw new Error('字幕内容无效')
    cues.push({ start, end, text })
    if (cues.length > 10000) throw new Error('字幕条目不能超过 10000 条')
  }
  if (!cues.length) throw new Error('请选择 SRT、WebVTT、ASS 或 SSA 字幕')
  return cues.sort((a, b) => a.start - b.start)
}
