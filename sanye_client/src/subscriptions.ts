import { ref } from 'vue'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { http } from './api/http'

export interface SubscriptionSource { name: string; factoryId: string; version: number; retired?: boolean; provisional?: boolean }
export interface Subscription { url: string; name: string; sources: SubscriptionSource[]; content?: string; updatedAt?: number; localEdited?: boolean }
const key = 'sanye:subscriptions:v1'
const sitePresetKey = 'sanye:subscriptions:site-presets:v1'
const fengcheUrl = 'https://apps.fengctv.com.cn/'
const gongheguoUrl = 'https://v.dm-ghg.cn/'
export const kazumiPresetUrl = 'https://raw.githubusercontent.com/JHeyzo/KazumiRules/main/index.json'
// 站内公告指向 fcccc.cc；使用已核对的搜索、详情、选集、媒体和目录路径。
const fengcheContent = JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [{
  factoryId: 'web-selector', version: 2, arguments: {
    name: '风车动漫',
    searchConfig: {
      searchUrl: 'https://fcccc.cc/u/?wd={keyword}', subjectFormatId: 'a',
      selectorSubjectFormatA: { selectLists: 'article.u-movie > a[title][href^="/p/"]' },
      channelFormatId: 'no-channel',
      selectorChannelFormatNoChannel: { selectEpisodes: '#video_list_li .vlink a', selectEpisodeLinks: '' },
      matchVideo: { addHeadersToVideo: { referer: 'https://fcccc.cc/' } },
    },
    repositoryConfig: {
      version: 1, url: 'https://fcccc.cc/k/1-{page}/', subjectFormatId: 'a',
      selectorSubjectFormatA: { selectLists: 'article.u-movie > a[title][href^="/p/"]' },
      selectNextPage: 'li.next-page a:contains(下一页)',
    },
  },
}] } })
function fengchePreset(): Subscription {
  return { url: fengcheUrl, name: '风车动漫', content: fengcheContent,
    sources: parseSubscription(fengcheContent), updatedAt: Date.now() }
}
const gongheguoContent = JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [{
  factoryId: 'web-selector', version: 2, arguments: {
    name: '动漫共和国',
    searchConfig: {
      searchUrl: 'https://omofun.org.cn/u/?wd={keyword}', subjectFormatId: 'a',
      selectorSubjectFormatA: { selectLists: 'article.u-movie > a[title][href^="/p/"]' },
      channelFormatId: 'no-channel',
      selectorChannelFormatNoChannel: { selectEpisodes: '#video_list_li .vlink a', selectEpisodeLinks: '' },
      matchVideo: { addHeadersToVideo: { referer: 'https://omofun.org.cn/' } },
    },
    repositoryConfig: {
      version: 1, url: 'https://omofun.org.cn/h/1-{page}/', subjectFormatId: 'a',
      selectorSubjectFormatA: { selectLists: 'article.u-movie > a[title][href^="/p/"]' },
      selectNextPage: 'li.next-page a:contains(下一页)',
    },
  },
}] } })
function gongheguoPreset(): Subscription {
  return { url: gongheguoUrl, name: '动漫共和国', content: gongheguoContent,
    sources: parseSubscription(gongheguoContent), updatedAt: Date.now() }
}
function kazumiPreset(): Subscription {
  // 只转换已核对的公开直链规则。保留 KazumiRules 优化版仓库作为来源标识。
  const apiSource = (name: string, host: string, road: string) => {
    const endpoint = `https://${host}/api.php/provide/vod/`
    return { factoryId: 'web-json-api', version: 1, arguments: {
      name, apiConfig: {
        searchUrl: endpoint + '?ac=videolist&wd={keyword}',
        listPath: '$.list[*]', namePath: '$.vod_name', sourcePath: '$.vod_id',
        sourceTemplate: endpoint + '?ac=detail&ids={source}',
        titlePath: '$.list[0].vod_name', detailCoverPath: '$.list[0].vod_pic',
        summaryPath: '$.list[0].vod_blurb',
        delimitedRoad: { namesPath: '$.list[0].vod_play_from', urlsPath: '$.list[0].vod_play_url', name: road },
      },
    } }
  }
  const content = JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [
    apiSource('光速资源', 'api.guangsuapi.com', 'gsm3u8'),
    apiSource('魔都资源', 'www.mdzyapi.com', 'modum3u8'),
  ] } })
  return { url: kazumiPresetUrl, name: 'Kazumi 优选线路', content, sources: parseSubscription(content), updatedAt: Date.now() }
}
function sitePreset(url: string) {
  if (url === fengcheUrl) return fengchePreset()
  if (url === gongheguoUrl) return gongheguoPreset()
  if (url === kazumiPresetUrl) return kazumiPreset()
}
const defaults: Subscription[] = [
  { url: 'https://sub.creamycake.org/v1/css1.json', name: '网页来源订阅', sources: [] },
]
const bridge = registerPlugin<{ fetchSubscription(options: { url: string }): Promise<{ content: string }> }>('SanyeSource')
export function subscriptionUrl(value: string): string {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('订阅地址不正确，请填写完整网址。') }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || !url.hostname.includes('.') || /^(localhost|127\.|0\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.hostname) || url.hostname.endsWith('.local')) throw new Error('请填写以 https:// 开头的公开订阅网址。')
  return url.toString()
}
export function genericWebsiteContent(url: string, html = ''): string {
  const parsed = new URL(url)
  const origin = parsed.origin
  const form = html.match(/<form\b[^>]*>[\s\S]*?<\/form>/i)?.[0] || ''
  const action = form.match(/\baction\s*=\s*["']([^"']+)["']/i)?.[1] || ''
  const method = form.match(/\bmethod\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() || 'get'
  const inputNames = [...form.matchAll(/<input\b[^>]*\bname\s*=\s*["']([^"']+)["']/gi)].map(match => match[1]!)
  const keywordName = inputNames.find(name => /^(wd|q|keyword|query|search|s)$/i.test(name))
  let searchUrl = ''
  if (keywordName && method === 'get') {
    const target = new URL(action || parsed.pathname, parsed)
    if (target.origin === origin && target.protocol === 'https:') {
      target.searchParams.set(keywordName, '{keyword}')
      searchUrl = target.href.replace('%7Bkeyword%7D', '{keyword}')
    }
  }
  const recognized = !!searchUrl
  const cards = html.includes('u-movie') ? 'article.u-movie > a[title]'
    : html.includes('stui-vodlist') ? '.stui-vodlist__detail h4.title a'
      : 'a[href*="/p/"], a[href*="/vod"], a[href*="/detail"], a[href*="/anime"]'
  return JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [{
    factoryId: recognized ? 'web-selector' : 'sanye-pending', version: recognized ? 2 : 1, arguments: {
      name: parsed.hostname,
      searchConfig: {
        searchUrl: searchUrl || `${origin}/`,
        subjectFormatId: 'a',
        selectorSubjectFormatA: { selectLists: cards },
        channelFormatId: 'no-channel',
        selectorChannelFormatNoChannel: { selectEpisodes: 'a[href*="/v/"], a[href*="/play"], a[href*="/episode"]', selectEpisodeLinks: '' },
        matchVideo: { addHeadersToVideo: { referer: `${origin}/` } },
      },
      ...(recognized ? { repositoryConfig: {
        version: 1, url: `${origin}/page/{page}`, subjectFormatId: 'a',
        selectorSubjectFormatA: { selectLists: cards },
        selectNextPage: 'a:contains(下一页), a:contains(下页), a[rel="next"]',
      } } : {}),
      importStatus: recognized ? '待验证' : '规则待识别',
    },
  }] } })
}
function isHtmlDocument(value: string): boolean {
  return /^\s*(?:<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>])/i.test(value)
}
export function normalizeSubscriptionContent(url: string, content: string): string {
  try { parseSubscription(content); return content } catch (cause) {
    if (isHtmlDocument(content)) return genericWebsiteContent(url, content)
    throw cause
  }
}
export function parseSubscription(content: string): SubscriptionSource[] {
  if (new TextEncoder().encode(content).byteLength > 2 * 1024 * 1024) throw new Error('订阅文件太大，不能超过 2MB。')
  let data
  try { data = JSON.parse(content) } catch { throw new Error('订阅文件格式不正确，请检查地址。') }
  const list = data?.exportedMediaSourceDataList?.mediaSources
  if (!Array.isArray(list) || !list.length || list.length > 100) throw new Error('订阅需包含 1 至 100 个来源，请检查文件。')
  return list.map((source: { factoryId?: unknown; version?: unknown; arguments?: { name?: unknown; importStatus?: unknown } }) => {
    if (!source || typeof source.factoryId !== 'string' || !source.factoryId.trim() || typeof source.version !== 'number' || !Number.isInteger(source.version) || source.version < 1 || typeof source.arguments?.name !== 'string' || !source.arguments.name.trim()) throw new Error('订阅内容不完整，请更换订阅。')
    return { name: source.arguments.name.slice(0, 120), factoryId: source.factoryId, version: source.version,
      ...(source.arguments.importStatus === '待验证' ? { provisional: true } : {}),
      ...(source.factoryId === 'sanye-retired' ? { retired: true } : {}) }
  })
}
/** 本地规则编辑器与文件导入共用的校验入口；只解析本机内容，不访问共享规则仓库。 */
export function validateSubscriptionContent(content: string): SubscriptionSource[] {
  return parseSubscription(content.trim())
}
/**
 * 保存本机编辑后的规则并重新计算来源身份。
 * 当来源名称、站点或可用规则发生变化时沿用统一的选择保留逻辑，不会自动换到另一站点。
 */
export function updateSubscriptionContent(url: string, content: string, name?: string): Subscription {
  url = subscriptionUrl(url)
  const current = subscriptionState.value.items.find(item => item.url === url)
  if (!current) throw new Error('订阅不存在，请刷新后再编辑。')
  const nextContent = pruneSubscriptionContent(url, content.trim())
  const sources = validateSubscriptionContent(nextContent)
  const nextItem: Subscription = {
    ...current,
    name: name?.trim().slice(0, 80) || current.name,
    content: nextContent,
    sources,
    updatedAt: Date.now(),
    localEdited: true,
  }
  const items = subscriptionState.value.items.map(item => item.url === url ? nextItem : item)
  persist({ ...subscriptionState.value, ...retainSourceSelection(items), items })
  return nextItem
}
/** 导出单个订阅的原始规则，便于离线备份、外部审阅和重新导入。 */
export function exportSubscriptionContent(url: string): string {
  url = subscriptionUrl(url)
  const item = subscriptionState.value.items.find(entry => entry.url === url)
  if (!item?.content) throw new Error('这个订阅还没有可导出的规则，请先刷新。')
  return item.content
}
export interface SubscriptionChoice { url: string; sourceIndex: number; name: string; subscriptionName: string; recommended: boolean }
function sourceReady(source?: Pick<SubscriptionSource, 'factoryId' | 'version'>) {
  return source?.factoryId === 'web-selector' && source.version === 2
    || source?.factoryId === 'web-json-api' && source.version === 1
}
// 默认合集只提供本轮模拟器实际解码并连续播放的站点；保留正文和原索引用于历史恢复。
const verifiedDefaultSources = new Set(['wedm'])
// 默认来源的真实分页目录；保留远端规则的原索引，历史记录仍指向同一站点。
const wedmRepositoryConfig = {
  version: 1,
  url: 'https://www.vdm5.com/show_ribendongman--------{page}---.html',
  subjectFormatId: 'a',
  selectorSubjectFormatA: { selectLists: '.stui-vodlist__box .stui-vodlist__detail h4.title a' },
  selectNextPage: 'a:contains(下一页)',
}
/** 删除已复测失败的默认规则；保留空槽位置，历史原索引不能被挪到别的站点。 */
export function pruneSubscriptionContent(url: string, content: string): string {
  if (url !== defaults[0].url) return content
  parseSubscription(content)
  const data = JSON.parse(content)
  let changed = false
  data.exportedMediaSourceDataList.mediaSources = data.exportedMediaSourceDataList.mediaSources.map((source: { factoryId: string; version: number; arguments: { name: string; repositoryConfig?: typeof wedmRepositoryConfig } }) => {
    if (source.factoryId === 'sanye-retired') return source
    if (sourceReady(source) && verifiedDefaultSources.has(source.arguments.name)) {
      if (source.arguments.name !== 'wedm' || source.arguments.repositoryConfig) return source
      changed = true
      return { ...source, arguments: { ...source.arguments, repositoryConfig: wedmRepositoryConfig } }
    }
    changed = true
    return { factoryId: 'sanye-retired', version: 1, arguments: { name: '已移除节点' } }
  })
  return changed ? JSON.stringify(data) : content
}
function sourceSelectable(item: Subscription | undefined, index: number) {
  const source = item?.sources[index]
  return sourceReady(source) && (item?.url !== defaults[0].url || verifiedDefaultSources.has(source!.name))
}
function firstSourceIndex(item?: Subscription) { return item?.sources.findIndex((_, index) => sourceSelectable(item, index)) ?? -1 }
export function sourceIdentities(item?: Subscription): Array<string | undefined> {
  if (!item?.content) return []
  try {
    return JSON.parse(item.content).exportedMediaSourceDataList.mediaSources.map((source: {
      factoryId: string
      arguments: { name: string; searchConfig?: { searchUrl?: string }; apiConfig?: { searchUrl?: string; sourceTemplate?: string } }
    }) => {
      try {
        const config = source.factoryId === 'web-json-api' ? source.arguments.apiConfig : source.arguments.searchConfig
        const endpoint = new URL(config?.searchUrl || '')
        if (endpoint.protocol !== 'https:' && endpoint.protocol !== 'http:') return undefined
        const template = source.factoryId === 'web-json-api' && config && 'sourceTemplate' in config
          ? new URL(String(config.sourceTemplate || '').replace('{source}', 'source')).origin
          : ''
        return JSON.stringify([source.factoryId, source.arguments.name, endpoint.origin, template])
      } catch { return undefined }
    })
  } catch { return [] }
}
function retainSourceSelection(items: Subscription[]) {
  const state = subscriptionState.value
  if (!state.active || state.sourceSelectionRequired) {
    return { activeSourceIndex: state.activeSourceIndex, sourceSelectionRequired: state.sourceSelectionRequired }
  }
  const previous = state.items.find(item => item.url === state.active)
  const next = items.find(item => item.url === state.active)
  if (previous === next || (!!previous?.content && previous.content === next?.content)) {
    return { activeSourceIndex: state.activeSourceIndex, sourceSelectionRequired: false }
  }
  if (state.activeSourceIndex < 0) return { activeSourceIndex: firstSourceIndex(next), sourceSelectionRequired: false }
  const identities = sourceIdentities(previous)
  const identity = identities[state.activeSourceIndex]
  const nextIdentities = sourceIdentities(next)
  const index = identity ? nextIdentities.indexOf(identity) : -1
  const valid = !!identity && identities.filter(value => value === identity).length === 1
    && nextIdentities.filter(value => value === identity).length === 1 && sourceSelectable(next, index)
  return { activeSourceIndex: valid ? index : -1, sourceSelectionRequired: !valid }
}
function load(): { items: Subscription[]; active: string; activeSourceIndex: number; sourceSelectionRequired: boolean } {
  try {
    const data = JSON.parse(localStorage.getItem(key) || 'null')
    if (!Array.isArray(data?.items) || data.items.length > 20) throw new Error()
    const allItems: Subscription[] = data.items.map((item: Subscription) => {
      const url = subscriptionUrl(item.url)
      const preset = sitePreset(url)
      const name = typeof item.name === 'string' ? item.name.slice(0, 80) : preset?.name || '来源订阅'
      let content = item.content, sources: SubscriptionSource[] = []
      try { if (content) { content = pruneSubscriptionContent(url, content); sources = parseSubscription(content) } }
      catch { content = undefined }
      // 旧版内置订阅只能通过本机编辑写入不同的有效规则。
      const localEdited = !!content && (item.localEdited === true
        || (item.localEdited === undefined && !!preset && content !== preset.content))
      if (preset && !content) return { ...preset, name, localEdited }
      return { url, name, content, updatedAt: content ? item.updatedAt : undefined, sources, localEdited }
    })
    const items = [...allItems]
    if (localStorage.getItem(sitePresetKey) !== '1') {
      if (items.length < 20 && !items.some(item => item.url === fengcheUrl)) items.push(fengchePreset())
      if (items.length < 20 && !items.some(item => item.url === gongheguoUrl)) items.push(gongheguoPreset())
      try { localStorage.setItem(sitePresetKey, '1') } catch {}
    }
    const active = items.some((item: Subscription) => item.url === data.active) ? data.active : ''
    const item = items.find(item => item.url === active)
    const sourceSelectionRequired = !!active && data.sourceSelectionRequired === true
    const activeSourceIndex = sourceSelectionRequired ? -1 : active && Number.isInteger(data.activeSourceIndex) && sourceSelectable(item, data.activeSourceIndex)
      ? data.activeSourceIndex : firstSourceIndex(item)
    const migrated = { items, active, activeSourceIndex, sourceSelectionRequired }
    try { localStorage.setItem(key, JSON.stringify(migrated)) } catch {}
    return migrated
  } catch {
    try { localStorage.setItem(sitePresetKey, '1') } catch {}
    return { items: [...defaults, fengchePreset(), gongheguoPreset()], active: '', activeSourceIndex: -1, sourceSelectionRequired: false }
  }
}
export const subscriptionState = ref(load())
export const subscriptionRequests = ref<Record<string, { loading: boolean; error: string }>>({})
const refreshes = new Map<string, Promise<void>>()
const refreshAttempts = new Map<string, number>()
/** 安卓管理入口每天更新缓存；失败后短暂退避，重新打开不会连续请求。 */
export function subscriptionNeedsRefresh(item: Subscription) {
  if (item.localEdited) return false
  if (item.url === fengcheUrl || item.url === gongheguoUrl) return !item.content
  return (!item.content || !item.updatedAt || Date.now() - item.updatedAt >= 24 * 60 * 60 * 1000)
    && Date.now() - (refreshAttempts.get(item.url) || 0) >= 60_000
}
/** 以完整配置隔离搜索缓存；同一地址刷新后也不能继续使用旧规则。 */
export function activeSubscription() {
  return subscriptionState.value.items.find(item => item.url === subscriptionState.value.active && (item.content || subscriptionState.value.sourceSelectionRequired))
}
export function activeSubscriptionContent() { return activeSubscription()?.content || '' }
export function activeSubscriptionSourceIndex() { return subscriptionState.value.activeSourceIndex }
export function subscriptionChoices(): SubscriptionChoice[] {
  return subscriptionState.value.items.flatMap(item => item.sources.flatMap((source, sourceIndex) => sourceSelectable(item, sourceIndex)
    ? [{ url: item.url, sourceIndex, name: item.url === defaults[0].url && source.name === '樱花动漫' ? '樱花动漫（订阅）' : source.name,
      subscriptionName: item.name, recommended: item.url === defaults[0].url && source.name === 'wedm' }] : []))
}
/** 地址也属于选择身份；两个订阅正文相同仍是一次真实切换。 */
export function activeSubscriptionScope() { return `${subscriptionState.value.active}\u0000${activeSubscriptionSourceIndex()}\u0000${activeSubscriptionContent()}` }
export function subscriptionCacheKey() {
  const item = activeSubscription()
  return item ? `${item.url}:${activeSubscriptionSourceIndex()}:${item.updatedAt}` : 'builtin'
}
export interface SubscriptionHit {
  title: string; sourceUrl: string; coverUrl?: string; summary?: string
  sourceIndex: number; kind?: 'web' | 'resource'; resourceUrl?: string
}
export interface SavedSubscriptionContext {
  subscriptionUrl: string
  sourceIndex: number
  generation: string
}
const generationCache = new WeakMap<Subscription, { content?: string; updatedAt?: number; generation: string }>()
export function savedSubscriptionGeneration(item: Subscription): string {
  const cached = generationCache.get(item)
  if (cached && cached.content === item.content && cached.updatedAt === item.updatedAt) return cached.generation
  let hash = 2166136261
  let second = 5381
  for (const character of item.content || '') {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
    second = Math.imul(second, 33) ^ character.charCodeAt(0)
  }
  const generation = `${item.updatedAt || 0}:${hash >>> 0}:${second >>> 0}`
  generationCache.set(item, { content: item.content, updatedAt: item.updatedAt, generation })
  return generation
}
export function savedSubscriptionContexts() {
  const web = subscriptionChoices().flatMap(choice => {
    const item = subscriptionState.value.items.find(item => item.url === choice.url)
    return item?.content ? [{ subscriptionUrl: choice.url, sourceIndex: choice.sourceIndex,
      generation: savedSubscriptionGeneration(item), sourceName: choice.name, subscriptionName: choice.subscriptionName }] : []
  })
  return [...web, ...subscriptionState.value.items.flatMap(item => item.content ? item.sources.flatMap((source, sourceIndex) =>
    source.factoryId === 'rss' && source.version === 1 && !source.retired
      ? [{ subscriptionUrl: item.url, sourceIndex, generation: savedSubscriptionGeneration(item), sourceName: source.name, subscriptionName: item.name }] : []) : [])]
}
export function validateSavedSubscriptionContext(context: SavedSubscriptionContext): Subscription {
  const item = subscriptionState.value.items.find(item => item.url === context.subscriptionUrl)
  const source = item?.sources[context.sourceIndex]
  if (!item?.content || !Number.isInteger(context.sourceIndex) || !(sourceSelectable(item, context.sourceIndex) || source?.factoryId === 'rss' && source.version === 1)
    || context.generation !== savedSubscriptionGeneration(item)) throw new Error('来源已变更，请重新搜索。')
  return item
}
export async function searchSavedSubscription(keyword: string, context: SavedSubscriptionContext, options?: import('./api/http').RequestOptions): Promise<SubscriptionHit[]> {
  const item = validateSavedSubscriptionContext(context)
  const hits = await http.post<Array<SubscriptionHit & { type?: string }>>('/search/subscription/search', {
    content: item.content, keyword, sourceIndex: context.sourceIndex,
  }, { ...options, timeout: options?.timeout ?? 15_000, retries: 0 })
  options?.signal?.throwIfAborted()
  validateSavedSubscriptionContext(context)
  return hits.map(hit => ({ ...hit, type: undefined, sourceIndex: context.sourceIndex, kind: hit.type === 'resource' ? 'resource' : 'web' }))
}
export async function searchSubscription(keyword: string, options?: import('./api/http').RequestOptions): Promise<SubscriptionHit[]> {
  if (subscriptionState.value.sourceSelectionRequired) throw new Error('来源已变更，请重新选择一个可用来源。')
  const item = activeSubscription()
  if (!item?.content) return []
  const sourceIndex = activeSubscriptionSourceIndex()
  // 没有可选在线规则时仅检索 RSS 资源，不能借用订阅内其他在线规则。
  const hits = await http.post<Array<SubscriptionHit & { type?: string }>>('/search/subscription/search', {
    content: item.content, keyword, sourceIndex,
  }, { ...options, timeout: options?.timeout ?? 40_000, retries: 0 })
  return hits.map(hit => ({ ...hit, type: undefined, sourceIndex: sourceIndex >= 0 ? sourceIndex : 0, kind: hit.type === 'resource' ? 'resource' : 'web' }))
}
export async function previewSubscription(sourceUrl: string, sourceIndex: number, options?: import('./api/http').RequestOptions, title?: string, context?: SavedSubscriptionContext) {
  if (!context && subscriptionState.value.sourceSelectionRequired) throw new Error('来源已变更，请重新选择一个可用来源。')
  const scope = activeSubscriptionScope()
  const item = context ? validateSavedSubscriptionContext(context) : activeSubscription()
  if (!item?.content) throw new Error('请重新选择订阅。')
  if (context && !sourceSelectable(item, sourceIndex)) throw new Error('资源订阅不支持在线播放。')
  if (context ? sourceIndex !== context.sourceIndex : sourceIndex !== activeSubscriptionSourceIndex()) throw new Error('订阅来源已改变')
  const result = await http.post<import('./api/anime').AnimeUrlPreviewResult>('/search/subscription/preview', { content: item.content, sourceIndex, sourceUrl, title }, { ...options, timeout: options?.timeout ?? 30_000, retries: 0 })
  options?.signal?.throwIfAborted()
  if (context) validateSavedSubscriptionContext(context)
  else if (scope !== activeSubscriptionScope()) throw new Error('订阅来源已改变')
  return result
}
export async function resolveSubscription(sourceUrl: string, sourceIndex: number, options?: import('./api/http').RequestOptions, context?: SavedSubscriptionContext) {
  if (!context && subscriptionState.value.sourceSelectionRequired) throw new Error('来源已变更，请重新选择一个可用来源。')
  const scope = activeSubscriptionScope()
  const item = context ? validateSavedSubscriptionContext(context) : activeSubscription()
  if (!item?.content) throw new Error('请重新选择订阅。')
  if (context && !sourceSelectable(item, sourceIndex)) throw new Error('资源订阅不支持在线播放。')
  if (context ? sourceIndex !== context.sourceIndex : sourceIndex !== activeSubscriptionSourceIndex()) throw new Error('订阅来源已改变')
  const result = await http.post<{ url: string; mimeType: string; warnings?: string[] }>('/search/subscription/resolve', { content: item.content, sourceIndex, sourceUrl }, { ...options, timeout: options?.timeout ?? 30_000, retries: 0 })
  options?.signal?.throwIfAborted()
  if (context) validateSavedSubscriptionContext(context)
  else if (scope !== activeSubscriptionScope()) throw new Error('订阅来源已改变')
  return result
}
function persist(next: typeof subscriptionState.value) {
  localStorage.setItem(key, JSON.stringify(next))
  subscriptionState.value = next
}
export function refreshSubscription(url: string, name?: string) {
  return fetchSubscription(url, name)
}
/** 显式恢复订阅的原始规则，覆盖本机编辑。 */
export function restoreSubscriptionRules(url: string) {
  return fetchSubscription(url, undefined, true)
}
async function fetchSubscription(url: string, name?: string, restore = false) {
  url = subscriptionUrl(url)
  const existingItem = subscriptionState.value.items.find(item => item.url === url)
  if (restore && !existingItem) throw new Error('订阅不存在。')
  if (existingItem?.localEdited && !restore) {
    subscriptionRequests.value[url] = { loading: refreshes.has(url), error: '' }
    return
  }
  const existingRequest = refreshes.get(url)
  if (existingRequest) return existingRequest
  refreshAttempts.set(url, Date.now())
  subscriptionRequests.value[url] = { loading: true, error: '' }
  const currentItem = () => subscriptionState.value.items.find(item => item.url === url)
  const canApply = () => currentItem() === existingItem
  const refresh = (async () => {
    const preset = sitePreset(url)
    const pending = preset?.content ? Promise.resolve({ content: preset.content }) : Capacitor.isNativePlatform()
      ? bridge.fetchSubscription({ url })
      : http.get<{ content: string }>(`/search/subscription?url=${encodeURIComponent(url)}`, { timeout: 15_000 })
    let timer: ReturnType<typeof setTimeout> | undefined
    const request = await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('订阅加载超时，请重试。原订阅未改变。')), 15_000)
    })]).finally(() => clearTimeout(timer))
    if (!canApply()) return
    const content = pruneSubscriptionContent(url, normalizeSubscriptionContent(url, request.content))
    const sources = parseSubscription(content)
    const existing = currentItem()
    const items = subscriptionState.value.items
    if (!existing && items.length >= 20) throw new Error('最多保存 20 个订阅')
    const item = { url, name: name?.trim().slice(0, 80) || existing?.name || preset?.name || new URL(url).hostname, sources, content, updatedAt: Date.now(), localEdited: false }
    const nextItems = existing ? items.map(entry => entry.url === url ? item : entry) : [...items, item]
    persist({ ...subscriptionState.value, ...retainSourceSelection(nextItems), items: nextItems })
  })()
  refreshes.set(url, refresh)
  try { await refresh }
  catch (cause) {
    if (!canApply()) return
    const message = cause instanceof Error ? cause.message : ''
    subscriptionRequests.value[url].error = /订阅地址发生重定向/.test(message)
      ? '该地址当前跳转到其他网站，无法导入为订阅。'
      : /订阅服务器未返回成功响应|订阅内容必须是单个 JSON/.test(message)
        ? '该地址未返回订阅规则，无法导入。'
        : /^(订阅地址不正确|请填写以 https:\/\/|订阅文件太大|订阅文件格式不正确|订阅需包含|订阅内容不完整|订阅加载超时|最多保存 20 个订阅)/.test(message)
          ? message : '订阅加载失败，请重试。原订阅未改变。'
    throw cause
  } finally {
    subscriptionRequests.value[url].loading = false
    refreshes.delete(url)
  }
}
export function addSitePreset(url: string, name?: string): boolean {
  url = subscriptionUrl(url)
  const preset = sitePreset(url)
  if (!preset) return false
  const items = subscriptionState.value.items
  const existing = items.find(item => item.url === url)
  if (!existing && items.length >= 20) throw new Error('最多保存 20 个订阅')
  const label = name?.trim().slice(0, 80)
  if (existing?.content && (!label || label === existing.name)) return true
  const item = { ...(existing?.content ? existing : preset), name: label || existing?.name || preset.name }
  const nextItems = existing ? items.map(entry => entry.url === url ? item : entry) : [...items, item]
  persist({ ...subscriptionState.value, ...retainSourceSelection(nextItems), items: nextItems })
  return true
}
export function selectSubscription(url: string, sourceIndex?: number) {
  if (url && !subscriptionState.value.items.some(item => item.url === url)) throw new Error('订阅不存在。')
  if (url && url === subscriptionState.value.active && subscriptionState.value.sourceSelectionRequired && sourceIndex === undefined) throw new Error('来源已变更，请重新选择一个可用来源。')
  const item = subscriptionState.value.items.find(item => item.url === url)
  const index = url ? sourceIndex ?? firstSourceIndex(item) : -1
  if (url && sourceIndex !== undefined && (!Number.isInteger(index) || !sourceSelectable(item, index))) throw new Error('来源不可用，请重新选择。')
  persist({ ...subscriptionState.value, active: url, activeSourceIndex: index, sourceSelectionRequired: false })
}
export function removeSubscription(url: string) {
  persist({ ...subscriptionState.value, items: subscriptionState.value.items.filter(item => item.url !== url), active: subscriptionState.value.active === url ? '' : subscriptionState.value.active, activeSourceIndex: subscriptionState.value.active === url ? -1 : subscriptionState.value.activeSourceIndex, sourceSelectionRequired: subscriptionState.value.active === url ? false : subscriptionState.value.sourceSelectionRequired })
}
/** 备份合并不删除本机订阅，不覆盖较新的缓存，也不自动切换当前来源。 */
export function mergeSubscriptionBackup(items: Subscription[]) {
  const merged = new Map(subscriptionState.value.items.map(item => [item.url, item]))
  for (const input of items) {
    const url = subscriptionUrl(input.url)
    const content = input.content ? pruneSubscriptionContent(url, input.content) : undefined
    const sources = content ? parseSubscription(content) : []
    const current = merged.get(url)
    if (current && (current.updatedAt || 0) >= (input.updatedAt || 0)) continue
    merged.set(url, { url, name: input.name.slice(0, 80), content, updatedAt: input.updatedAt, sources })
  }
  if (merged.size > 20) throw new Error('合并后订阅超过 20 个，请先整理本机订阅。')
  const nextItems = [...merged.values()]
  persist({ ...subscriptionState.value, ...retainSourceSelection(nextItems), items: nextItems })
}
