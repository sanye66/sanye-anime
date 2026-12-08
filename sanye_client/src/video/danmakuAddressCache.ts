import {
  decodeTimedCacheValue,
  encodeTimedCacheValue,
  nonEmptyString,
  notifyStorageChange,
  timedCacheKeysToPrune,
  withStorageMaintenanceLock,
} from './localCachePolicy'

export const DANMAKU_ADDRESS_PREFIX = 'sanye:danmaku:v1:'
export const MAX_DANMAKU_ADDRESSES = 50
const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000
const SWEEP_INTERVAL_MS = 60 * 60 * 1000
let lastSweepAt = 0

function store() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function key(playbackKey: string) {
  return `${DANMAKU_ADDRESS_PREFIX}${playbackKey}`
}

export function readDanmakuAddress(playbackKey: string) {
  try {
    const storage = store()
    if (!storage) return ''
    const storageKey = key(playbackKey)
    const parsed = decodeTimedCacheValue(storage.getItem(storageKey), nonEmptyString, MAX_AGE_MS)
    if (!parsed) {
      if (storage.getItem(storageKey)) storage.removeItem(storageKey)
      return ''
    }
    return parsed.value
  } catch {
    return ''
  }
}

export function writeDanmakuAddress(playbackKey: string, address: string) {
  try {
    const value = nonEmptyString(address)
    const storage = store()
    if (!storage || !value) return
    const storageKey = key(playbackKey)
    storage.setItem(storageKey, encodeTimedCacheValue(value))
    notifyStorageChange('danmaku-address')
    maybePrune(storage, storageKey)
  } catch {
    // 弹幕地址记忆失败不能阻断播放器。
  }
}

export function clearDanmakuAddress(playbackKey: string) {
  try {
    store()?.removeItem(key(playbackKey))
    notifyStorageChange('danmaku-address')
  } catch {
    // 清理失败时下次低频维护会再次处理。
  }
}

function maybePrune(storage: Storage, keepKey: string) {
  const now = Date.now()
  if (now - lastSweepAt < SWEEP_INTERVAL_MS) return
  lastSweepAt = now
  void withStorageMaintenanceLock('danmaku-addresses', () => prune(storage, keepKey))
}

function prune(storage: Storage, keepKey = '') {
  try {
    const now = Date.now()
    const entries: Array<{ key: string; updatedAt: number }> = []
    for (let index = 0; index < storage.length; index += 1) {
      const storageKey = storage.key(index)
      if (!storageKey?.startsWith(DANMAKU_ADDRESS_PREFIX)) continue
      const parsed = decodeTimedCacheValue(storage.getItem(storageKey), nonEmptyString, MAX_AGE_MS, now)
      if (!parsed) {
        storage.removeItem(storageKey)
        index -= 1
        continue
      }
      entries.push({ key: storageKey, updatedAt: parsed.updatedAt })
    }
    for (const storageKey of timedCacheKeysToPrune(entries, MAX_DANMAKU_ADDRESSES, keepKey)) {
      storage.removeItem(storageKey)
    }
  } catch {
    // 配额不足或存储被禁用时保留当前值，不触碰其他缓存域。
  }
}
