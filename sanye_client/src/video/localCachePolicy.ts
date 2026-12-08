export interface TimedCacheValue<T> {
  value: T
  updatedAt: number
}

export interface StorageDomainUsage {
  prefix: string
  entries: number
  bytes: number
}

export interface TimedCacheCandidate {
  key: string
  updatedAt: number
}

const utf8 = new TextEncoder()

export function encodeTimedCacheValue<T>(value: T, updatedAt = Date.now()) {
  return JSON.stringify({ value, updatedAt } satisfies TimedCacheValue<T>)
}

/**
 * 旧版本曾直接保存数字或字符串。解析时保留只读兼容，写回后才迁移为带时间的结构。
 */
export function decodeTimedCacheValue<T>(
  raw: string | null,
  normalize: (value: unknown) => T | null,
  maxAgeMs: number,
  now = Date.now(),
): TimedCacheValue<T> | null {
  if (raw === null || raw === '') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && 'value' in parsed && 'updatedAt' in parsed) {
      const entry = parsed as { value?: unknown; updatedAt?: unknown }
      const value = normalize(entry.value)
      const updatedAt = Number(entry.updatedAt)
      if (value === null || !Number.isFinite(updatedAt) || updatedAt <= 0 || now - updatedAt > maxAgeMs) return null
      return { value, updatedAt }
    }
    const value = normalize(parsed)
    return value === null ? null : { value, updatedAt: now }
  } catch {
    const value = normalize(raw)
    return value === null ? null : { value, updatedAt: now }
  }
}

export function positiveInteger(value: unknown) {
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

export function nonEmptyString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/**
 * 返回按时间从旧到新排列、应被删除的键；keepKey 永远不进入删除清单。
 */
export function timedCacheKeysToPrune(
  entries: readonly TimedCacheCandidate[],
  maxEntries: number,
  keepKey = '',
) {
  const limit = Math.max(0, Math.floor(maxEntries))
  const sorted = [...entries].sort((left, right) => left.updatedAt - right.updatedAt)
  let excess = Math.max(0, sorted.length - limit)
  const removed: string[] = []
  for (const entry of sorted) {
    if (excess <= 0) break
    if (entry.key === keepKey) continue
    removed.push(entry.key)
    excess -= 1
  }
  return removed
}

export function storageDomainUsage(store: Storage, prefixes: readonly string[]) {
  const result = new Map<string, StorageDomainUsage>(
    prefixes.map(prefix => [prefix, { prefix, entries: 0, bytes: 0 }]),
  )
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index)
    if (!key) continue
    const prefix = prefixes.find(candidate => key.startsWith(candidate))
    if (!prefix) continue
    const usage = result.get(prefix)
    if (!usage) continue
    usage.entries += 1
    usage.bytes += utf8.encode(key).byteLength + utf8.encode(store.getItem(key) ?? '').byteLength
  }
  return [...result.values()]
}

export function safeStorageSnapshot(prefixes: readonly string[]) {
  try {
    return { available: true, domains: storageDomainUsage(window.localStorage, prefixes) }
  } catch {
    return { available: false, domains: [] as StorageDomainUsage[] }
  }
}

/**
 * 多标签页只串行化低频维护，不阻塞播放器每 5 秒一次的进度写入。
 * 不支持 Web Locks 时仍走单次原子重读-合并-写入的调用方逻辑。
 */
export async function withStorageMaintenanceLock(name: string, operation: () => void | Promise<void>) {
  try {
    if (navigator.locks) {
      await navigator.locks.request(`sanye-storage:${name}`, operation)
      return
    }
  } catch {
    // 锁服务异常不能阻断本地缓存维护，退回单页执行。
  }
  await operation()
}

const storageChannelName = 'sanye-storage-change'
let storageChannel: BroadcastChannel | null | undefined

export function notifyStorageChange(domain: string) {
  try {
    if (storageChannel === undefined) {
      storageChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(storageChannelName)
      ;(storageChannel as BroadcastChannel & { unref?: () => void } | null)?.unref?.()
    }
    storageChannel?.postMessage({ domain, at: Date.now() })
  } catch {
    // 本地缓存更新仍是成功的；跨标签通知失败只影响另一页立即刷新。
  }
}
