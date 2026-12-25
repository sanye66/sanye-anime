export const COVER_CACHE_NAME = 'sanye_android_covers_v1'
export const COVER_CACHE_LIMITS = { entries: 240, bytes: 32 * 1024 * 1024, imageBytes: 2 * 1024 * 1024 }
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif'])
const bundledCovers = new Set<string>()
const nativeQueueTimeoutMs = 5_000
// 只由应用入口登记构建器导入的资源；来源和备份不能登记任意 data 地址。
export function registerBundledCovers(values: string[]) { for (const value of values) bundledCovers.add(value) }
// null 表示取消或排队超时，不应由 WebView 重新发起请求。
type CoverBlob = Blob | null | undefined
const pending = new Map<string, Promise<CoverBlob>>()
const pendingPriorities = new Map<string, CoverPriority>()
type CoverPriority = 0 | 1 | 2
type CoverBridge = { isNativePlatform?: () => boolean; isPluginAvailable?: (name: string) => boolean; nativePromise?: (plugin: string, method: string, options: object) => Promise<{ data?: string; mime?: string }> }
function nativeBridge(): CoverBridge | undefined {
  const bridge = (globalThis as typeof globalThis & { Capacitor?: CoverBridge }).Capacitor
  return bridge?.isNativePlatform?.() && bridge.isPluginAvailable?.('SanyeCover') && bridge.nativePromise ? bridge : undefined
}

export function usesNativeCoverFetch(): boolean { return !!nativeBridge() }

async function nativeBlob(url: string): Promise<Blob | undefined> {
  const bridge = nativeBridge()
  if (!bridge) return undefined
  try {
    // 当前来源的新浪封面经过失效图片代理；已验证原始 HTTPS 图片可安全读取。
    const proxy = new URL(url)
    const original = proxy.hostname === 'images.weserv.nl' ? proxy.searchParams.get('url') : null
    const direct = original && cacheableCoverUrl(original)
    const requestUrl = direct && new URL(direct).hostname === 'lz.sinaimg.cn' ? direct : url
    const result = await bridge.nativePromise!('SanyeCover', 'fetch', { url: requestUrl })
    if (!result.data || result.data.length > Math.ceil(COVER_CACHE_LIMITS.imageBytes / 3) * 4) return undefined
    const encoded = atob(result.data)
    if (encoded.length > COVER_CACHE_LIMITS.imageBytes) return undefined
    const bytes = new Uint8Array(encoded.length)
    for (let index = 0; index < encoded.length; index++) bytes[index] = encoded.charCodeAt(index)
    return validatedImage(bytes, normalizeImageMime(result.mime ?? null))
  } catch { return undefined }
}
const controllers = new Set<AbortController>()
const networkWaiters: { url: string; resume: (priority?: CoverPriority) => void }[] = []
let networkActive = 0
let nativePrewarmActive = false
let nativeHighPriorityActive = 0
let generation = 0
let writes: Promise<unknown> = Promise.resolve()
let objectUrlsCreated = 0
let objectUrlsReleased = 0

// 保守地排除所有 IP 字面量及本地名称；DNS 重绑定防护仍需原生网络层。
export function cacheableCoverUrl(value: string): string | undefined {
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return undefined
    if (!/^[a-z0-9.-]+$/.test(host) || !host.includes('.') || /^[\d.]+$/.test(host)) return undefined
    if (/(^|\.)(localhost|local|localdomain|internal|lan|home|test|invalid|example|arpa|onion)$/.test(host)) return undefined
    url.hash = ''
    return url.href
  } catch { return undefined }
}

export function displayableCoverUrl(value: string): string {
  if (bundledCovers.has(value)) return value
  // 本地打包资源不经远程缓存，也不允许协议相对地址绕过检查。
  if (value.includes('\\')) return ''
  if ((value.startsWith('/') && !value.startsWith('//')) || value.startsWith('./') || value.startsWith('../')) return value
  return cacheableCoverUrl(value) ? value : ''
}

function storageAvailable(): boolean {
  return typeof caches !== 'undefined' && typeof location !== 'undefined'
    && (location.protocol === 'https:' || (location.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)))
}

function serialize<T>(action: () => Promise<T>): Promise<T> {
  const next = writes.then(action, action)
  writes = next.catch(() => undefined)
  return next
}

async function readBounded(response: Response): Promise<Blob | undefined> {
  const declared = normalizeImageMime(response.headers.get('content-type'))
  if (!response.ok || (declared && !imageTypes.has(declared))
    || Number(response.headers.get('content-length')) > COVER_CACHE_LIMITS.imageBytes) return undefined
  if (!response.body) return undefined
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) break
      size += part.value.byteLength
      if (size > COVER_CACHE_LIMITS.imageBytes) { await reader.cancel(); return undefined }
      chunks.push(part.value)
    }
  } finally { reader.releaseLock() }
  if (!size) return undefined
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return validatedImage(bytes, declared)
}

function validatedImage(bytes: Uint8Array<ArrayBuffer>, declared: string): Blob | undefined {
  const detected = detectImageMime(bytes)
  if (!detected || (declared && declared !== detected)) return undefined
  return new Blob([bytes], { type: detected })
}

function normalizeImageMime(value: string | null): string {
  const type = value?.split(';')[0]?.trim().toLowerCase() ?? ''
  if (type === 'image/jpg' || type === 'image/pjpeg') return 'image/jpeg'
  if (type === 'application/octet-stream' || type === 'binary/octet-stream') return ''
  return type
}

function detectImageMime(bytes: Uint8Array): string {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end))
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return 'image/png'
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (ascii(4, 8) === 'ftyp' && /avif|avis/.test(ascii(8, 32))) return 'image/avif'
  return ''
}

function scheduleCoverRequests() {
  const native = usesNativeCoverFetch()
  while (networkActive < (native ? 4 : 2)) {
    // 原生保留一个名额给详情或播放器，同一时间最多一次预热。
    const reserve = networkActive === 3 && nativeHighPriorityActive === 0
    const minimum = !native ? 0 : reserve ? 2 : nativePrewarmActive ? 1 : 0
    let next = -1
    let best: CoverPriority | undefined
    for (const [index, waiter] of networkWaiters.entries()) {
      const priority = pendingPriorities.get(waiter.url) ?? 0
      if (priority >= minimum && (best === undefined || priority > best)) { next = index; best = priority }
    }
    if (best === undefined) return
    networkActive++
    if (native && best === 0) nativePrewarmActive = true
    if (native && best === 2) nativeHighPriorityActive++
    networkWaiters.splice(next, 1)[0]!.resume(best)
  }
}

async function loadBlob(url: string, epoch: number): Promise<CoverBlob> {
  try {
    let cache: Cache | undefined
    try { if (storageAvailable()) cache = await caches.open(COVER_CACHE_NAME) } catch {}
    try {
      const existing = await cache?.match(url)
      if (existing) {
        const blob = await readBounded(existing)
        if (blob) return generation === epoch ? blob : null
        void serialize(() => cache!.delete(url)).catch(() => undefined)
      }
    } catch {}
    if (generation !== epoch) return null
    let blob: Blob | undefined
    const native = usesNativeCoverFetch()
    const priority = await new Promise<CoverPriority | undefined>(resolve => {
      const timer = native ? setTimeout(() => {
        networkWaiters.splice(networkWaiters.indexOf(waiter), 1)
        resolve(undefined)
      }, nativeQueueTimeoutMs) : undefined
      const waiter = { url, resume: (priority?: CoverPriority) => { clearTimeout(timer); resolve(priority) } }
      networkWaiters.push(waiter)
      scheduleCoverRequests()
    })
    if (priority === undefined) return native ? null : undefined
    try {
      if (generation !== epoch) return native ? null : undefined
      if (native) blob = await nativeBlob(url)
      else {
        const controller = new AbortController()
        controllers.add(controller)
        const timer = setTimeout(() => controller.abort(), 8000)
        try {
          blob = await readBounded(await fetch(url, { mode: 'cors', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal }))
        } catch {} finally { clearTimeout(timer); controllers.delete(controller) }
      }
    } finally {
      networkActive--
      if (native && priority === 0) nativePrewarmActive = false
      if (native && priority === 2) nativeHighPriorityActive--
      scheduleCoverRequests()
    }
    if (generation !== epoch) return native ? null : undefined
    if (!blob) return undefined
    const image = blob
    if (!cache) return image
    void serialize(async () => {
      if (generation !== epoch) return
      const keys = await cache.keys()
      let bytes = 0
      const entries: { request: Request; size: number }[] = []
      for (const request of keys) {
        const response = await cache.match(request)
        const size = Number(response?.headers.get('content-length'))
        if (!Number.isFinite(size) || size <= 0 || size > COVER_CACHE_LIMITS.imageBytes) { await cache.delete(request); continue }
        bytes += size
        entries.push({ request, size })
      }
      while (entries.length >= COVER_CACHE_LIMITS.entries || bytes + image.size > COVER_CACHE_LIMITS.bytes) {
        const oldest = entries.shift()
        if (!oldest) break
        await cache.delete(oldest.request)
        bytes -= oldest.size
      }
      await cache.put(url, new Response(image, { headers: { 'content-type': image.type, 'content-length': String(image.size) } }))
    }).catch(() => undefined)
    return image
  } catch { return undefined }
}

export interface CoverSource { src: string; cached: boolean; deferred?: boolean; release: () => void }

function ensureBlob(url: string, priority: CoverPriority = 0): Promise<CoverBlob> {
  let job = pending.get(url)
  if (priority > (pendingPriorities.get(url) ?? -1)) {
    pendingPriorities.set(url, priority)
    if (job) scheduleCoverRequests()
  }
  if (!job) {
    job = loadBlob(url, generation)
    pending.set(url, job)
    void job.then(async blob => {
      if (blob) await writes
      if (pending.get(url) === job) { pending.delete(url); pendingPriorities.delete(url) }
    })
  }
  return job
}

function coverSource(value: string, blob?: Blob): CoverSource {
  const fallback = { src: displayableCoverUrl(value), cached: false, release: () => {} }
  if (!blob) return fallback
  try {
    const src = URL.createObjectURL(blob)
    objectUrlsCreated += 1
    let released = false
    return { src, cached: true, release: () => {
      if (released) return
      released = true
      objectUrlsReleased += 1
      URL.revokeObjectURL(src)
    } }
  } catch { return fallback }
}

// 仅查本地缓存，永不等待远程下载；未命中直接返回可显示的原地址。
export async function peekCoverSource(value: string): Promise<CoverSource> {
  const url = cacheableCoverUrl(value)
  if (!url || !storageAvailable()) return coverSource(value)
  try {
    const response = await (await caches.open(COVER_CACHE_NAME)).match(url)
    return coverSource(value, response ? await readBounded(response) : undefined)
  } catch { return coverSource(value) }
}

// 后台只补缓存，不分配对象地址，也不触发当前图片重新加载。
export function startCoverCache(value: string): void {
  const url = cacheableCoverUrl(value)
  if (url && (storageAvailable() || nativeBridge())) void ensureBlob(url)
}

// 原生图片使用一次安全下载的结果；浏览器图片仍可直接显示原地址。
export async function getCoverSource(value: string, highPriority = false): Promise<CoverSource> {
  const url = cacheableCoverUrl(value)
  const blob = url && (storageAvailable() || nativeBridge()) ? await ensureBlob(url, highPriority ? 2 : 1) : undefined
  // 原生下载可能被图片站拒绝；保留经过 HTTPS 校验的图片地址，让 WebView 再试一次。
  return blob === null ? { ...coverSource(''), deferred: true } : coverSource(value, blob)
}

export async function getCoverCacheStats(): Promise<{
  entries: number
  bytes: number
  available: boolean
  pending: number
  objectUrlsCreated: number
  objectUrlsReleased: number
  objectUrlsOutstanding: number
}> {
  const counters = {
    pending: pending.size,
    objectUrlsCreated,
    objectUrlsReleased,
    objectUrlsOutstanding: Math.max(0, objectUrlsCreated - objectUrlsReleased),
  }
  if (!storageAvailable()) return { entries: 0, bytes: 0, available: false, ...counters }
  try {
    return await serialize(async () => {
      const cache = await caches.open(COVER_CACHE_NAME)
      const keys = await cache.keys()
      let bytes = 0
      for (const key of keys) bytes += Number((await cache.match(key))?.headers.get('content-length')) || 0
      return { entries: keys.length, bytes, available: true, ...counters }
    })
  } catch { return { entries: 0, bytes: 0, available: false, ...counters } }
}

export async function clearCoverCache(): Promise<boolean> {
  generation++
  void nativeBridge()?.nativePromise?.('SanyeCover', 'cancelAll', {}).catch(() => undefined)
  for (const controller of controllers) controller.abort()
  for (const waiter of networkWaiters.splice(0)) waiter.resume()
  pending.clear()
  pendingPriorities.clear()
  if (!storageAvailable()) return false
  try { await serialize(() => caches.delete(COVER_CACHE_NAME)); return true } catch { return false }
}
