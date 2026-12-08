export interface DiagnosticError {
  at: string
  stage: string
  code?: string
  message: string
}

export interface PlayerDiagnosticsInput {
  platform: 'pc' | 'android'
  route: string
  media?: {
    container?: string
    codec?: string
    width?: number
    height?: number
    hdr?: boolean
    tenBit?: boolean
  }
  quality?: unknown
  enhancement?: unknown
  network?: unknown
  storage?: unknown
  device?: unknown
  extra?: Record<string, unknown>
}

export interface PlayerDiagnosticsSnapshot extends PlayerDiagnosticsInput {
  version: 1
  createdAt: string
  errors: DiagnosticError[]
}

const MAX_ERRORS = 40
const MAX_DEPTH = 5
const MAX_ARRAY_ITEMS = 80
const MAX_OBJECT_KEYS = 120
const SECRET_KEY = /token|authorization|cookie|secret|password|api[-_]?key|header/i

/**
 * 单次排障快照：唯一 URL 处理是脱敏，错误有上限，嵌套对象有深度和键数上限。
 */
export function sanitizeDiagnosticValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return redactDiagnosticText(value)
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value
  if (depth >= MAX_DEPTH) return '[depth-limit]'
  if (Array.isArray(value)) return value.slice(0, MAX_ARRAY_ITEMS).map(item => sanitizeDiagnosticValue(item, depth + 1))
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, MAX_OBJECT_KEYS)) {
      result[key] = SECRET_KEY.test(key) ? '[redacted]' : sanitizeDiagnosticValue(item, depth + 1)
    }
    return result
  }
  return String(value)
}

export function redactDiagnosticText(value: string) {
  return value
    .replace(/\b(https?:\/\/)([^/\s?#]+)([^\s?#]*)(?:\?[^\s#]*)?/gi, (_match, scheme, host, path) => {
      return `${scheme}${host}${path}?[redacted]`
    })
    .replace(/((?:token|authorization|cookie|secret|password|api[-_]?key)=)[^&\s]+/gi, '$1[redacted]')
    .slice(0, 2_048)
}

export class PlayerDiagnostics {
  private readonly errors: DiagnosticError[] = []
  private readonly startedAt = new Date().toISOString()

  recordError(stage: string, error: unknown, code = '') {
    const message = error instanceof Error ? error.message : String(error ?? '未知错误')
    this.errors.push({
      at: new Date().toISOString(),
      stage: redactDiagnosticText(stage).slice(0, 120),
      ...(code ? { code: redactDiagnosticText(code).slice(0, 120) } : {}),
      message: redactDiagnosticText(message),
    })
    if (this.errors.length > MAX_ERRORS) this.errors.splice(0, this.errors.length - MAX_ERRORS)
  }

  snapshot(input: PlayerDiagnosticsInput): PlayerDiagnosticsSnapshot {
    return sanitizeDiagnosticValue({
      ...input,
      version: 1,
      startedAt: this.startedAt,
      createdAt: new Date().toISOString(),
      errors: [...this.errors],
    }) as PlayerDiagnosticsSnapshot
  }
}
