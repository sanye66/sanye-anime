import type { AnimeEpisode } from '@/api/types'
import {
  decodeTimedCacheValue,
  encodeTimedCacheValue,
  notifyStorageChange,
  positiveInteger,
  timedCacheKeysToPrune,
  withStorageMaintenanceLock,
} from './localCachePolicy.ts'
import { manifestPrefixState } from './manifestContent.ts'

const EPISODE_TTL_MS = 10 * 60 * 1000
const MAX_PROGRESS_AGE_MS = 30 * 24 * 60 * 60 * 1000
const MAX_SELECTED_AGE_MS = 180 * 24 * 60 * 60 * 1000
const PROGRESS_SWEEP_INTERVAL_MS = 60 * 60 * 1000
const SELECTED_SWEEP_INTERVAL_MS = 60 * 60 * 1000
const PREFETCH_TIMEOUT_MS = 6_000
export const MAX_HLS_MANIFEST_PREFETCH_BYTES = 1024 * 1024
export const MAX_WARM_MEDIA_ORIGINS = 6
export const MAX_EPISODE_CACHE_ENTRIES = 30
export const MAX_PROGRESS_CACHE_ENTRIES = 300
export const MAX_SELECTED_CACHE_ENTRIES = 100
const MEDIA_LINK_REL = 'sanye-media-source'
const EPISODE_CACHE_PREFIX = 'sanye:player:episodes:'
const PROGRESS_CACHE_PREFIX = 'sanye:player:progress:'
const SELECTED_CACHE_PREFIX = 'sanye:player:selected:'
let manifestPrefetchController: AbortController | null = null
let manifestPrefetchUrl = ''
const warmMediaOrigins = new Map<string, HTMLLinkElement[]>()
let lastProgressSweepAt = 0
let lastSelectedSweepAt = 0

interface EpisodeCacheEntry {
  data: AnimeEpisode[]
  expiresAt: number
}

interface ProgressCacheEntry {
  episodeId: number
  currentTime: number
  duration: number
  updatedAt: number
}

function storage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function episodesKey(animeId: string | number) {
  return `${EPISODE_CACHE_PREFIX}${animeId}`
}

function progressKey(animeId: string | number, episodeId: string | number) {
  return `sanye:player:progress:${animeId}:${episodeId}`
}

function selectedEpisodeKey(animeId: string | number) {
  return `sanye:player:selected:${animeId}`
}

function canUseUrl(value: string) {
  try {
    const url = new URL(value, window.location.href)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function isHlsEpisode(episode?: AnimeEpisode | null) {
  if (!episode) return false
  return episode.mimeType?.includes('mpegurl') || episode.playbackUrl.toLowerCase().includes('.m3u8')
}

export function isVideoEpisode(episode?: AnimeEpisode | null) {
  if (!episode) return false
  return episode.mimeType?.startsWith('video/') || isHlsEpisode(episode)
}

export function normalizePlaybackEpisodes(source: AnimeEpisode[]) {
  const seen = new Set<string>()
  return source
    .filter((episode) => episode.playbackUrl && canUseUrl(episode.playbackUrl))
    .filter((episode) => {
      const key = `${episode.episodeNo}:${episode.playbackUrl}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((left, right) => left.episodeNo - right.episodeNo || left.id - right.id)
}

export function readCachedEpisodes(animeId: string | number) {
  const store = storage()
  if (!store) return null
  const key = episodesKey(animeId)
  try {
    const raw = store.getItem(key)
    if (!raw) return null
    const entry = JSON.parse(raw) as EpisodeCacheEntry
    if (!Array.isArray(entry.data) || Date.now() > entry.expiresAt) {
      store.removeItem(key)
      return null
    }
    return normalizePlaybackEpisodes(entry.data)
  } catch {
    try { store.removeItem(key) } catch { /* 本机存储不可用时忽略损坏项。 */ }
    return null
  }
}

export function writeCachedEpisodes(animeId: string | number, data: AnimeEpisode[]) {
  const store = storage()
  if (!store) return
  const normalized = normalizePlaybackEpisodes(data)
  const entry: EpisodeCacheEntry = {
    data: normalized,
    expiresAt: Date.now() + EPISODE_TTL_MS,
  }
  const key = episodesKey(animeId)
  try {
    store.setItem(key, JSON.stringify(entry))
  } catch {
    pruneEpisodeCaches(store)
    try { store.setItem(key, JSON.stringify(entry)) } catch { /* 本地缓存空间不足时不影响播放。 */ }
  }
  pruneEpisodeCaches(store, key)
}

/** 选集缓存只保留最近有效作品，避免浏览大量作品后占满 localStorage。 */
function pruneEpisodeCaches(store: Storage, keepKey = '') {
  try {
    const now = Date.now()
    const valid: Array<{ key: string; expiresAt: number }> = []
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index)
      if (!key?.startsWith(EPISODE_CACHE_PREFIX)) continue
      try {
        const raw = store.getItem(key)
        const entry = raw ? JSON.parse(raw) as EpisodeCacheEntry : null
        if (!entry || !Array.isArray(entry.data) || !Number.isFinite(entry.expiresAt) || entry.expiresAt <= now) {
          store.removeItem(key)
          index--
          continue
        }
        valid.push({ key, expiresAt: entry.expiresAt })
      } catch {
        store.removeItem(key)
        index--
      }
    }
    valid.sort((left, right) => left.expiresAt - right.expiresAt)
    let excess = valid.length - MAX_EPISODE_CACHE_ENTRIES
    for (const entry of valid) {
      if (excess <= 0) break
      if (entry.key === keepKey) continue
      store.removeItem(entry.key)
      excess--
    }
  } catch {
    // 存储被禁用或策略抛错时，选集缓存失败不能影响播放。
  }
}

export function readSelectedEpisodeId(animeId: string | number) {
  try {
    const store = storage()
    if (!store) return null
    const key = selectedEpisodeKey(animeId)
    const entry = decodeTimedCacheValue(
      store.getItem(key),
      positiveInteger,
      MAX_SELECTED_AGE_MS,
    )
    if (!entry) {
      if (store.getItem(key)) store.removeItem(key)
      return null
    }
    return entry.value
  } catch {
    return null
  }
}

export function writeSelectedEpisodeId(animeId: string | number, episodeId: string | number) {
  try {
    const id = positiveInteger(episodeId)
    const store = storage()
    if (!store || id === null) return
    const key = selectedEpisodeKey(animeId)
    store.setItem(key, encodeTimedCacheValue(id))
    notifyStorageChange('player-selected')
    maybePruneSelectedCaches(store, key)
  } catch {
    // 选集记忆是体验优化，失败时保持默认首集。
  }
}

function maybePruneSelectedCaches(store: Storage, keepKey: string) {
  const now = Date.now()
  if (now - lastSelectedSweepAt < SELECTED_SWEEP_INTERVAL_MS) return
  lastSelectedSweepAt = now
  void withStorageMaintenanceLock('selected-episodes', () => pruneSelectedCaches(store, keepKey))
}

/** 兼容旧版纯数字值；损坏或过期项只删除本前缀，不触碰进度、订阅和备份。 */
function pruneSelectedCaches(store: Storage, keepKey = '') {
  try {
    const now = Date.now()
    const entries: Array<{ key: string; updatedAt: number }> = []
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index)
      if (!key?.startsWith(SELECTED_CACHE_PREFIX)) continue
      const parsed = decodeTimedCacheValue(store.getItem(key), positiveInteger, MAX_SELECTED_AGE_MS, now)
      if (!parsed) {
        store.removeItem(key)
        index -= 1
        continue
      }
      entries.push({ key, updatedAt: parsed.updatedAt })
    }
    for (const key of timedCacheKeysToPrune(entries, MAX_SELECTED_CACHE_ENTRIES, keepKey)) store.removeItem(key)
  } catch {
    // 存储被禁用或配额已满时保留当前选集，清理留到下一次低频维护。
  }
}

export function readEpisodeProgress(animeId: string | number, episodeId: string | number) {
  const store = storage()
  if (!store) return 0
  const key = progressKey(animeId, episodeId)
  try {
    const raw = store.getItem(key)
    if (!raw) return 0
    const entry = JSON.parse(raw) as ProgressCacheEntry
    if (Date.now() - entry.updatedAt > MAX_PROGRESS_AGE_MS || entry.episodeId !== Number(episodeId)
      || !Number.isFinite(entry.currentTime) || entry.currentTime < 1
      || Number.isFinite(entry.duration) && entry.duration > 0 && entry.duration - entry.currentTime < 10) {
      store.removeItem(key)
      return 0
    }
    return entry.currentTime
  } catch {
    try { store.removeItem(key) } catch { /* 本机存储不可用时忽略损坏项。 */ }
    return 0
  }
}

export function writeEpisodeProgress(animeId: string | number, episode: AnimeEpisode, video: HTMLVideoElement) {
  if (!Number.isFinite(video.currentTime) || video.currentTime < 1) return
  const entry: ProgressCacheEntry = {
    episodeId: episode.id,
    currentTime: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : 0,
    updatedAt: Date.now(),
  }
  const key = progressKey(animeId, episode.id)
  const serialized = JSON.stringify(entry)
  try {
    const store = storage()
    if (!store) return
    try {
      store.setItem(key, serialized)
    } catch {
      pruneProgressCaches(store)
      try { store.setItem(key, serialized) } catch { return }
    }
    maybePruneProgressCaches(store)
    notifyStorageChange('player-progress')
  } catch {
    // 观看进度缓存失败不阻断播放器。
  }
}

function maybePruneProgressCaches(store: Storage) {
  const now = Date.now()
  if (now - lastProgressSweepAt < PROGRESS_SWEEP_INTERVAL_MS) return
  lastProgressSweepAt = now
  void withStorageMaintenanceLock('player-progress', () => pruneProgressCaches(store))
}

/** 过期项删除后只保留最近 300 集进度；清理低频执行，避免每次 5 秒写入都全量扫描。 */
function pruneProgressCaches(store: Storage) {
  try {
    const now = Date.now()
    const valid: Array<{ key: string; updatedAt: number }> = []
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index)
      if (!key?.startsWith(PROGRESS_CACHE_PREFIX)) continue
      try {
        const raw = store.getItem(key)
        const entry = raw ? JSON.parse(raw) as ProgressCacheEntry : null
        if (!entry || now - entry.updatedAt > MAX_PROGRESS_AGE_MS || !Number.isFinite(entry.episodeId)
          || !Number.isFinite(entry.currentTime) || entry.currentTime < 1 || !Number.isFinite(entry.updatedAt)) {
          store.removeItem(key)
          index--
          continue
        }
        valid.push({ key, updatedAt: entry.updatedAt })
      } catch {
        store.removeItem(key)
        index--
      }
    }
    valid.sort((left, right) => right.updatedAt - left.updatedAt)
    for (const entry of valid.slice(MAX_PROGRESS_CACHE_ENTRIES)) store.removeItem(entry.key)
  } catch {
    // 存储策略拒绝访问时保持播放，不影响进度功能。
  }
}

export function clearEpisodeProgress(animeId: string | number, episodeId: string | number) {
  try {
    storage()?.removeItem(progressKey(animeId, episodeId))
  } catch {
    // 清理观看进度失败不阻断播放器。
  }
}

export function warmMediaSource(url: string) {
  if (!canUseUrl(url)) return
  const parsed = new URL(url, window.location.href)
  const origin = parsed.origin
  const existing = warmMediaOrigins.get(origin)
  if (existing?.every(link => link.isConnected)) {
    warmMediaOrigins.delete(origin)
    warmMediaOrigins.set(origin, existing)
    return
  }
  for (const link of existing ?? []) link.remove()
  const links: HTMLLinkElement[] = []
  for (const rel of ['dns-prefetch', 'preconnect']) {
    const link = document.createElement('link')
    link.rel = rel
    link.href = origin
    link.crossOrigin = 'anonymous'
    link.dataset.rel = MEDIA_LINK_REL
    document.head.appendChild(link)
    links.push(link)
  }
  warmMediaOrigins.delete(origin)
  warmMediaOrigins.set(origin, links)
  while (warmMediaOrigins.size > MAX_WARM_MEDIA_ORIGINS) {
    const oldest = warmMediaOrigins.entries().next().value
    if (!oldest) break
    for (const link of oldest[1]) link.remove()
    warmMediaOrigins.delete(oldest[0])
  }
}

/** 离开播放器时移除仅用于当前/邻集连接的预热提示，避免跨来源切集长期累积。 */
export function clearWarmMediaSources() {
  for (const links of warmMediaOrigins.values()) for (const link of links) link.remove()
  warmMediaOrigins.clear()
}

/**
 * 邻集清单只预取一个：快速连续切集或离开页面时，旧请求不能继续占用新播放分片的连接。
 */
export function prefetchHlsManifest(episode?: AnimeEpisode | null) {
  if (!episode || !isHlsEpisode(episode) || !canUseUrl(episode.playbackUrl)) return
  const url = new URL(episode.playbackUrl, window.location.href).href
  if (manifestPrefetchController && manifestPrefetchUrl === url) return
  manifestPrefetchController?.abort()
  const controller = new AbortController()
  manifestPrefetchController = controller
  manifestPrefetchUrl = url
  const timer = window.setTimeout(() => controller.abort(), PREFETCH_TIMEOUT_MS)
  void fetch(url, {
    method: 'GET',
    mode: 'cors',
    credentials: 'omit',
    cache: 'force-cache',
    signal: controller.signal,
  }).then(response => consumeHlsManifest(response, controller)).catch(() => undefined).finally(() => {
    window.clearTimeout(timer)
    if (manifestPrefetchController === controller) {
      manifestPrefetchController = null
      manifestPrefetchUrl = ''
    }
  })
}

/**
 * 清单只应预热浏览器 HTTP 缓存，不能把误配为大文件或错误页的响应体继续接收。
 * 逐块读取让浏览器有机会缓存清单，同时把脚本侧常驻数据限制为一帧分块。
 */
async function consumeHlsManifest(response: Response, controller: AbortController) {
  if (!response.ok) {
    controller.abort()
    await response.body?.cancel().catch(() => undefined)
    return
  }
  const declaredLength = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > MAX_HLS_MANIFEST_PREFETCH_BYTES) {
    controller.abort()
    await response.body?.cancel().catch(() => undefined)
    return
  }
  if (!response.body) return
  const reader = response.body.getReader()
  let receivedBytes = 0
  const prefix = new Uint8Array(64)
  let prefixBytes = 0
  let prefixChecked = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return
      receivedBytes += value.byteLength
      if (receivedBytes > MAX_HLS_MANIFEST_PREFETCH_BYTES) {
        controller.abort()
        await reader.cancel().catch(() => undefined)
        return
      }
      if (!prefixChecked && value instanceof Uint8Array) {
        const copyLength = Math.min(prefix.byteLength - prefixBytes, value.byteLength)
        prefix.set(value.subarray(0, copyLength), prefixBytes)
        prefixBytes += copyLength
        const state = manifestPrefixState(prefix.subarray(0, prefixBytes))
        if (state === 'invalid') {
          controller.abort()
          await reader.cancel().catch(() => undefined)
          return
        }
        prefixChecked = state === 'valid'
      }
    }
  } catch {
    controller.abort()
  }
}

/** 离开播放器或切换媒体目标时取消后台清单请求，避免残留连接参与新分片竞争。 */
export function cancelHlsManifestPrefetch() {
  const controller = manifestPrefetchController
  manifestPrefetchController = null
  manifestPrefetchUrl = ''
  controller?.abort()
}

export function prefetchNeighborEpisodes(list: AnimeEpisode[], selected?: AnimeEpisode | null) {
  if (!selected) return
  warmMediaSource(selected.playbackUrl)
  const currentIndex = list.findIndex((episode) => episode.id === selected.id)
  if (currentIndex >= 0) {
    const next = list[currentIndex + 1]
    if (next) {
      // 只预取体积很小的清单，不提前下载下一集视频分片。
      warmMediaSource(next.playbackUrl)
      prefetchHlsManifest(next)
    }
  }
}
