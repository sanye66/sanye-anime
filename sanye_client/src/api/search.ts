import { http, type RequestOptions } from './http'
import type { PageResult } from './types'
import { activeSubscription, searchSubscription, subscriptionCacheKey, savedSubscriptionContexts, searchSavedSubscription } from '../subscriptions'

export interface SearchHit {
  id: number
  title: string
  titleHighlight?: string
  originalTitle: string
  type: string
  year: number
  score: number
  status: string
  coverUrl?: string
  tags: string[]
  updateText?: string
  summaryHighlight?: string
}

export interface ExternalSearchHit {
  subscriptionUrl?: string
  sourceName?: string
  generation?: string
  title: string
  sourceUrl: string
  alternativeSourceUrls?: string[]
  coverUrl?: string
  summary?: string
  type?: string
  sourceIndex?: number
  kind?: 'web' | 'resource'
  resourceUrl?: string
}

export interface AggregateSourceStatus {
  subscriptionUrl: string
  sourceIndex: number
  sourceName: string
  status: 'queued' | 'loading' | 'success' | 'empty' | 'error' | 'invalid' | 'timeout' | 'cancelled'
  count: number
}

export async function searchAllSavedSubscriptions(keyword: string, onUpdate: (hits: ExternalSearchHit[], states: AggregateSourceStatus[]) => void, options?: RequestOptions): Promise<void> {
  const contexts = savedSubscriptionContexts()
  const states: AggregateSourceStatus[] = contexts.map(context => ({ ...context, status: 'queued', count: 0 }))
  const hits: ExternalSearchHit[] = []
  let next = 0
  const publish = () => {
    if (!options?.signal?.aborted) onUpdate([...hits], states.map(state => ({ ...state })))
  }
  publish()
  await Promise.all(Array.from({ length: Math.min(3, contexts.length) }, async () => {
    while (next < contexts.length && !options?.signal?.aborted) {
      const index = next++
      const context = contexts[index]!
      const state = states[index]!
      const controller = new AbortController()
      const abort = () => controller.abort()
      options?.signal?.addEventListener('abort', abort, { once: true })
      let timer: ReturnType<typeof setTimeout> | undefined
      let timedOut = false
      state.status = 'loading'
      publish()
      try {
        const result = await Promise.race([
          searchSavedSubscription(keyword, context, { ...options, signal: controller.signal, timeout: options?.timeout ?? 15_000 }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => { timedOut = true; controller.abort(); reject(new Error('来源搜索超时')) }, options?.timeout ?? 15_000)
            controller.signal.addEventListener('abort', () => reject(new Error('搜索已取消')), { once: true })
          }),
        ])
        if (controller.signal.aborted) continue
        hits.push(...result.map(hit => ({ ...hit, subscriptionUrl: context.subscriptionUrl, sourceName: context.sourceName, generation: context.generation })))
        state.status = result.length ? 'success' : 'empty'
        state.count = result.length
      } catch (failure) {
        const message = failure instanceof Error ? failure.message : String(failure)
        state.status = timedOut ? 'timeout'
          : /JSONPath|API 来源|来源规则|订阅规则|格式无效|契约|sourceTemplate|选择器/i.test(message) ? 'invalid' : 'error'
      } finally {
        clearTimeout(timer)
        options?.signal?.removeEventListener('abort', abort)
        publish()
      }
    }
  }))
}

export interface SearchParams {
  keyword?: string
  type?: string
  status?: string
  year?: number
  yearBefore?: number
  page?: number
  size?: number
}

interface ExternalCacheEntry {
  expiresAt: number
  hits: ExternalSearchHit[]
}

const externalCacheKey = 'sanye:external-search-cache:v1'
const externalCache = new Map<string, ExternalCacheEntry>()

function loadExternalCache(): void {
  if (typeof localStorage === 'undefined') return
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(externalCacheKey) || 'null')
    if (!Array.isArray(saved)) return
    const now = Date.now()
    for (const entry of saved.slice(-64)) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Array.isArray(entry[1]?.hits)) continue
      if (!Number.isFinite(entry[1]?.expiresAt) || entry[1].expiresAt <= now) continue
      externalCache.set(entry[0], { expiresAt: entry[1].expiresAt, hits: entry[1].hits })
    }
  } catch { /* 本地缓存损坏不影响实时搜索。 */ }
}

function persistExternalCache(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(externalCacheKey, JSON.stringify([...externalCache]))
  } catch { /* 容量不足时保留内存缓存。 */ }
}

loadExternalCache()

async function externalSearch(query: URLSearchParams, options?: RequestOptions): Promise<ExternalSearchHit[]> {
  options?.signal?.throwIfAborted()
  const key = `${subscriptionCacheKey()}:${query}`
  const cached = externalCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.hits
  externalCache.delete(key)
  persistExternalCache()
  const hits = activeSubscription()
    ? await searchSubscription(query.get('keyword') || '', options)
    : await http.get<ExternalSearchHit[]>(`/search/external?${query}`, options)
  // Only successful, nonempty public results are reusable; failures remain retryable.
  if (hits.length && !options?.signal?.aborted) {
    // 与服务端外部搜索缓存保持一致，短时间内切换页面或重复搜索不再回源。
    externalCache.set(key, { expiresAt: Date.now() + 120_000, hits })
    if (externalCache.size > 64) externalCache.delete(externalCache.keys().next().value!)
    persistExternalCache()
  }
  return hits
}

export const searchApi = {
  // 搜索参数使用 URLSearchParams 编码，避免中文关键词破坏查询串。
  /** 执行全文搜索并返回分页结果。 */
  search: (params: SearchParams = {}, options?: RequestOptions) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') qs.set(key, String(value))
    })
    const query = qs.toString()
    return http.get<PageResult<SearchHit>>(`/search${query ? `?${query}` : ''}`, options)
  },
  /** 查询授权外部搜索页候选，点击后可导入观看。 */
  external: (keyword: string, size = 20, type?: string, options?: RequestOptions) => {
    const qs = new URLSearchParams({ keyword, size: String(size) })
    if (type) qs.set('type', type)
    return externalSearch(qs, options)
  },
  /** 只读取别名对应的最高相关结果，完整原词结果由 external 随后补齐。 */
  externalPreferred: (keyword: string, size = 20, type?: string, options?: RequestOptions) => {
    const qs = new URLSearchParams({ keyword, size: String(size), preferredOnly: 'true' })
    if (type) qs.set('type', type)
    return externalSearch(qs, options)
  },
}
