export interface ExternalWatchHistory {
  key: string
  sourceUrl: string
  previewSourceUrl?: string
  alternativeSourceUrls?: string[]
  subscriptionUrl?: string
  sourceIndex?: number
  aggregate?: boolean
  generation?: string
  title: string
  coverUrl?: string
  episodeId: number
  episodeSourceUrl?: string
  episodeTitle: string
  positionSeconds: number
  durationSeconds: number
  completed: boolean
  updatedAt: number
}

const storageKey = 'sanye:external-watch-history:v1'
const maxAge = 30 * 24 * 60 * 60_000
const deletionKey = 'sanye:external-watch-deletions:v1'
function mutateHistory<Value>(operation: () => Value): Promise<Value> {
  if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('sanye-external-watch-history', operation)
  return Promise.resolve().then(operation)
}

function deletionState(): { clearedAt: number; entries: Record<string, number> } {
  try {
    const value = JSON.parse(localStorage.getItem(deletionKey) || '{}')
    const entries = Object.fromEntries(Object.entries(value.entries || {}).filter(([, time]) =>
      typeof time === 'number' && Number.isFinite(time) && Date.now() - time < maxAge)) as Record<string, number>
    return { clearedAt: Number.isFinite(value.clearedAt) ? value.clearedAt : 0, entries }
  } catch { return { clearedAt: 0, entries: {} } }
}

export function externalWatchKey(sourceUrl: string, subscriptionUrl?: string, sourceIndex?: number): string {
  return JSON.stringify([sourceUrl, subscriptionUrl || '', sourceIndex ?? ''])
}

/** 仅保留来源页与播放位置，不保存订阅内容、临时媒体地址或凭证。 */
export function readExternalWatchHistory(): ExternalWatchHistory[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]')
    if (!Array.isArray(entries)) return []
    return entries.filter((entry): entry is ExternalWatchHistory => entry
      && typeof entry.sourceUrl === 'string' && /^https:\/\//i.test(entry.sourceUrl)
      && typeof entry.key === 'string' && typeof entry.title === 'string'
      && typeof entry.episodeTitle === 'string' && typeof entry.completed === 'boolean'
      && (entry.aggregate === undefined || typeof entry.aggregate === 'boolean')
      && (entry.generation === undefined || typeof entry.generation === 'string')
      && (entry.previewSourceUrl === undefined || typeof entry.previewSourceUrl === 'string' && /^https:\/\//i.test(entry.previewSourceUrl))
      && (entry.alternativeSourceUrls === undefined || Array.isArray(entry.alternativeSourceUrls)
        && entry.alternativeSourceUrls.every((source: unknown) => typeof source === 'string' && /^https:\/\//i.test(source)))
      && Number.isFinite(entry.episodeId) && Number.isFinite(entry.positionSeconds) && entry.positionSeconds >= 0
      && Number.isFinite(entry.durationSeconds) && entry.durationSeconds >= 0
      && Number.isFinite(entry.updatedAt) && Date.now() - entry.updatedAt < maxAge)
      .sort((left, right) => right.updatedAt - left.updatedAt).slice(0, 24)
  } catch { return [] }
}

export function saveExternalWatchHistory(entry: ExternalWatchHistory, sessionStartedAt = Date.now()): Promise<void> {
  return mutateHistory(() => {
  try {
    const deleted = deletionState()
    if (sessionStartedAt <= Math.max(deleted.clearedAt, deleted.entries[entry.key] || 0)) return
    const entries = readExternalWatchHistory().filter(item => item.key !== entry.key)
    localStorage.setItem(storageKey, JSON.stringify([entry, ...entries].slice(0, 24)))
  } catch { /* 本地存储不可用时不阻塞观看。 */ }
  })
}

export function removeExternalWatchHistory(key?: string): Promise<boolean> {
  return mutateHistory(() => {
  try {
    const deleted = deletionState()
    if (key === undefined) deleted.clearedAt = Date.now()
    else deleted.entries[key] = Date.now()
    // 先留下删除屏障，其他标签页中尚未结束的播放器不能在下一次落盘时复活旧记录。
    localStorage.setItem(deletionKey, JSON.stringify(deleted))
    if (key === undefined) localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, JSON.stringify(readExternalWatchHistory().filter(item => item.key !== key)))
    return true
  } catch { return false }
  })
}

export function exportExternalWatchHistory(): string {
  return JSON.stringify({ format: 'sanye_external_history', version: 1, exportedAt: new Date().toISOString(),
    entries: readExternalWatchHistory().map(sanitizeBackupEntry) }, null, 2)
}

function publicSourceUrl(value: unknown, required = false): string | undefined {
  if (value === undefined && !required) return undefined
  if (typeof value !== 'string' || value.length > 4096) throw new Error('备份含无效来源地址')
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('备份含不受支持的来源地址')
  if (url.hash || [...url.searchParams.keys()].some(key => /(?:token|auth|credential|password|passwd|secret|signature|^sig$|^key$|api.?key|session)/i.test(key))) {
    throw new Error('来源地址含授权参数或片段，不能导出或导入该记录')
  }
  return url.href
}

function sanitizeBackupEntry(input: unknown): ExternalWatchHistory {
  const entry = input as ExternalWatchHistory
  if (!entry || typeof entry !== 'object' || typeof entry.title !== 'string' || !entry.title.trim()
    || entry.title.length > 300 || typeof entry.episodeTitle !== 'string' || entry.episodeTitle.length > 300
    || !Number.isSafeInteger(entry.episodeId) || entry.episodeId < 0
    || !Number.isFinite(entry.positionSeconds) || entry.positionSeconds < 0
    || !Number.isFinite(entry.durationSeconds) || entry.durationSeconds < 0
    || !Number.isFinite(entry.updatedAt) || entry.updatedAt <= 0 || entry.updatedAt > Date.now() + 300_000
    || typeof entry.completed !== 'boolean') throw new Error('备份中的观看记录格式不正确')
  const sourceUrl = publicSourceUrl(entry.sourceUrl, true)!
  const subscriptionUrl = publicSourceUrl(entry.subscriptionUrl)
  const sourceIndex = entry.sourceIndex
  if (sourceIndex !== undefined && (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex > 999)) throw new Error('备份中的来源编号不正确')
  if (entry.aggregate && (!subscriptionUrl || sourceIndex === undefined || typeof entry.generation !== 'string'
    || !entry.generation || entry.generation.length > 200)) throw new Error('聚合来源备份缺少完整身份，请重新导出')
  if (entry.alternativeSourceUrls !== undefined && (!Array.isArray(entry.alternativeSourceUrls) || entry.alternativeSourceUrls.length > 4)) throw new Error('备份中的备用来源不正确')
  // 显式选择字段：不导出未知附加属性、订阅规则、媒体直链或凭证。
  return { key: externalWatchKey(sourceUrl, subscriptionUrl, sourceIndex), sourceUrl, subscriptionUrl, sourceIndex,
    aggregate: entry.aggregate === true || undefined,
    generation: typeof entry.generation === 'string' && entry.generation.length <= 200 ? entry.generation : undefined,
    previewSourceUrl: publicSourceUrl(entry.previewSourceUrl),
    alternativeSourceUrls: entry.alternativeSourceUrls?.map(url => publicSourceUrl(url, true)!),
    title: entry.title, episodeId: entry.episodeId, episodeSourceUrl: publicSourceUrl(entry.episodeSourceUrl),
    episodeTitle: entry.episodeTitle, positionSeconds: Math.floor(entry.positionSeconds),
    durationSeconds: Math.floor(entry.durationSeconds), completed: entry.completed, updatedAt: entry.updatedAt }
}

export function importExternalWatchHistory(text: string): Promise<number> {
  return mutateHistory(() => {
  if (new TextEncoder().encode(text).byteLength > 512 * 1024) throw new Error('备份文件不得超过 512 KiB')
  let data
  try { data = JSON.parse(text) } catch { throw new Error('备份不是有效的 JSON 文件') }
  if (data?.format !== 'sanye_external_history' || data.version !== 1 || !Array.isArray(data.entries)
    || data.entries.length > 200) throw new Error('请选择 sanye_anime 导出的观看记录备份')
  const imported = data.entries.map(sanitizeBackupEntry).filter((entry: ExternalWatchHistory) => Date.now() - entry.updatedAt < maxAge)
  const merged = new Map(readExternalWatchHistory().map(entry => [entry.key, entry]))
  const importedKeys: string[] = []
  let count = 0
  for (const entry of imported) {
    const previous = merged.get(entry.key)
    if (!previous || entry.updatedAt > previous.updatedAt) { merged.set(entry.key, entry); importedKeys.push(entry.key); count++ }
  }
  // 完整校验后一次写入，任何损坏条目都不会清空现有历史。
  if (importedKeys.length) {
    const deleted = deletionState()
    for (const key of importedKeys) deleted.entries[key] = Date.now()
    localStorage.setItem(deletionKey, JSON.stringify(deleted))
  }
  localStorage.setItem(storageKey, JSON.stringify([...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 24)))
  return count
  })
}

export function externalWatchLocation(item: ExternalWatchHistory) {
  return { name: 'externalWatch', query: {
    sourceUrl: item.sourceUrl, title: item.title,
    alternatives: [...new Set([item.previewSourceUrl, ...(item.alternativeSourceUrls || [])]
      .filter((source): source is string => typeof source === 'string' && /^https:\/\//i.test(source) && source !== item.sourceUrl))].slice(0, 3),
    subscription: item.subscriptionUrl, sourceIndex: item.sourceIndex,
    aggregate: item.aggregate ? 'saved' : undefined, generation: item.aggregate ? item.generation : undefined,
  } }
}
