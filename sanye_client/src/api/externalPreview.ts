import { animeApi, type AnimeUrlPreviewResult } from './anime'
import type { RequestOptions } from './http'
import {
  activeSubscription,
  activeSubscriptionSourceIndex,
  previewSubscription,
  subscriptionCacheKey,
  activeSubscriptionScope,
  validateSavedSubscriptionContext,
  type SavedSubscriptionContext,
} from '../subscriptions'

interface ExternalPreviewRequest {
  context?: SavedSubscriptionContext
  sourceUrl: string
  subscriptionUrl?: string
  sourceIndex?: number
  title?: string
  options?: RequestOptions
}

interface CacheEntry {
  expiresAt: number
  value: AnimeUrlPreviewResult
}

const TTL_MS = 5 * 60_000
const MAX_ENTRIES = 24
const resolved = new Map<string, CacheEntry>()
const pending = new Map<string, { operation: Promise<AnimeUrlPreviewResult>; signal?: AbortSignal }>()

function keyOf(request: ExternalPreviewRequest): string {
  return JSON.stringify([
    request.sourceUrl,
    request.subscriptionUrl ?? '',
    request.sourceIndex ?? '',
    request.title?.trim() ?? '',
    request.context?.generation ?? '',
    request.subscriptionUrl ? request.context ? '' : `${subscriptionCacheKey()}:${activeSubscriptionScope()}` : '',
  ])
}

function trimCache(): void {
  while (resolved.size > MAX_ENTRIES) resolved.delete(resolved.keys().next().value!)
}

/**
 * 读取外部作品预览。
 *
 * 搜索结果页会在空闲时预取前两条；详情页复用同一个内存记录或在途 Promise，
 * 用户点击后不会重复请求来源页。失败和取消不写入成功缓存。
 */
export async function requestExternalPreview(request: ExternalPreviewRequest): Promise<AnimeUrlPreviewResult> {
  request.options?.signal?.throwIfAborted()
  if (request.context) {
    validateSavedSubscriptionContext(request.context)
    if (request.subscriptionUrl !== request.context.subscriptionUrl || request.sourceIndex !== request.context.sourceIndex) throw new Error('来源上下文不匹配，请重新搜索')
  }
  else if (request.subscriptionUrl && (activeSubscription()?.url !== request.subscriptionUrl
    || (request.sourceIndex !== undefined && request.sourceIndex !== activeSubscriptionSourceIndex()))) throw new Error('订阅来源已改变，请返回搜索')
  const scope = activeSubscriptionScope()
  const key = keyOf(request)
  const cached = resolved.get(key)
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value)
  resolved.delete(key)
  const existing = pending.get(key)
  // 预取请求可能已经被页面卸载取消；不要把已取消的共享 Promise
  // 传给点击后的正式请求，否则同一 key 会在清理前一直复用失败结果。
  if (existing && !existing.signal?.aborted) return existing.operation
  if (existing) pending.delete(key)

  const operation = (async () => {
    if (request.subscriptionUrl) {
      const subscription = activeSubscription()
      if (!request.context && (!subscription || subscription.url !== request.subscriptionUrl)) {
        throw new Error('订阅已改变，请返回搜索')
      }
      const sourceIndex = request.sourceIndex ?? activeSubscriptionSourceIndex()
      if (!Number.isInteger(sourceIndex) || sourceIndex < 0) throw new Error('请重新选择来源')
      return previewSubscription(
        request.sourceUrl,
        sourceIndex,
        request.options,
        request.title,
        request.context,
      )
    }
    return animeApi.previewUrl(request.sourceUrl, request.options)
  })().then(value => {
    request.options?.signal?.throwIfAborted()
    if (request.context) validateSavedSubscriptionContext(request.context)
    else if (request.subscriptionUrl && scope !== activeSubscriptionScope()) throw new Error('订阅来源已改变，请返回搜索')
    resolved.delete(key)
    resolved.set(key, { expiresAt: Date.now() + TTL_MS, value })
    trimCache()
    return value
  }, error => {
    throw error
  }).finally(() => {
    if (pending.get(key)?.operation === operation) pending.delete(key)
  })

  pending.set(key, { operation, signal: request.options?.signal })
  return operation
}

/** 仅供测试和账号/订阅切换时清理，不影响进行中的请求。 */
export function clearExternalPreviewCache(): void {
  resolved.clear()
}
