const ALLOWED = new Set(['Referer', 'User-Agent'])
const TTL_MS = 30 * 60 * 1000

function publicHttpsOrigin(value) {
  const url = new URL(value)
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443') throw new Error('媒体请求头只支持公网 HTTPS 源')
  if (!host.includes('.') || /^[\d.]+$/.test(host) || /(^|\.)(localhost|local|internal|lan|home|test|invalid|arpa|onion)$/.test(host)) {
    throw new Error('媒体请求头不支持私网或保留地址')
  }
  return url.origin
}

function normalizedHeaders(value) {
  const result = {}
  for (const [rawName, rawValue] of Object.entries(value || {})) {
    const name = rawName === 'referer' ? 'Referer' : rawName === 'user-agent' ? 'User-Agent' : rawName
    if (!ALLOWED.has(name)) throw new Error(`不支持的媒体请求头：${rawName}`)
    const text = String(rawValue ?? '').trim()
    if (!text || text.length > 2048 || /[\u0000-\u001f\u007f]/.test(text)) throw new Error('媒体请求头内容无效')
    if (name === 'Referer') {
      const referer = new URL(text)
      if (referer.protocol !== 'https:' && referer.protocol !== 'http:') throw new Error('Referer 无效')
    }
    if (name === 'User-Agent' && text.length > 512) throw new Error('User-Agent 过长')
    result[name] = text
  }
  return Object.freeze(result)
}

function createMediaHeaderStore(now = () => Date.now()) {
  const entries = new Map()
  return {
    set(sourceUrl, headers) {
      const origin = publicHttpsOrigin(sourceUrl)
      const normalized = normalizedHeaders(headers)
      entries.set(origin, { headers: normalized, expiresAt: now() + TTL_MS })
      return { origin, headers: { ...normalized } }
    },
    clear(origin) {
      if (!origin) entries.clear()
      else entries.delete(origin)
    },
    forUrl(url, at = now()) {
      const origin = new URL(url).origin
      const entry = entries.get(origin)
      if (!entry) return null
      if (entry.expiresAt <= at) {
        entries.delete(origin)
        return null
      }
      return { ...entry.headers }
    },
    size() { return entries.size },
  }
}

function injectHeaders(requestHeaders, mediaHeaders) {
  return mediaHeaders ? { ...requestHeaders, ...mediaHeaders } : requestHeaders
}

module.exports = { createMediaHeaderStore, injectHeaders, normalizedHeaders, publicHttpsOrigin }
