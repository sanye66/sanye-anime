const dgram = require('node:dgram')
const http = require('node:http')
const https = require('node:https')
const crypto = require('node:crypto')
const { URL } = require('node:url')

const MAX_DESCRIPTION_BYTES = 256 * 1024
const DESCRIPTION_TIMEOUT_MS = 3_000
const SOAP_TIMEOUT_MS = 5_000
const DISCOVERY_TIMEOUT_MS = 2_800
const MAX_LOCATIONS = 16
const MAX_DEVICES = 8
const MEDIA_TYPES = new Set([
  'application/x-mpegURL',
  'application/vnd.apple.mpegurl',
  'application/dash+xml',
  'video/mp4',
])

function xml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function normalizedHostname(url) {
  return url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
}

function isLocalHostname(hostname) {
  const host = String(hostname).replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || host === '::1') return true
  if (host.includes(':')) {
    return host.startsWith('fc') || host.startsWith('fd')
      || host.startsWith('fe8') || host.startsWith('fe9')
      || host.startsWith('fea') || host.startsWith('feb')
  }
  const octets = host.split('.').map(Number)
  if (octets.length !== 4 || octets.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return false
  return octets[0] === 10 || octets[0] === 127
    || (octets[0] === 169 && octets[1] === 254)
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168)
}

function assertLocalUrl(url, message) {
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error(message)
  }
  if (!isLocalHostname(normalizedHostname(url))) throw new Error(message)
}

function ssdpLocation(response) {
  if (!/^HTTP\/1\.[01] 200(?: .*)?$/s.test(response)) throw new Error('SSDP 响应无效')
  for (const line of response.split(/\r?\n/)) {
    const colon = line.indexOf(':')
    if (colon <= 0 || line.slice(0, colon).trim().toLowerCase() !== 'location') continue
    let url
    try {
      url = new URL(line.slice(colon + 1).trim())
    } catch {
      throw new Error('SSDP 设备地址无效')
    }
    assertLocalUrl(url, 'SSDP 设备地址无效')
    return url.toString()
  }
  throw new Error('SSDP 响应缺少设备地址')
}

function xmlText(xmlSource, tag) {
  const match = xmlSource.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'))
  return match ? match[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim() : ''
}

function renderer(location, xmlSource, { maxBytes = MAX_DESCRIPTION_BYTES } = {}) {
  if (Buffer.byteLength(xmlSource) > maxBytes) throw new Error('设备描述过大')
  const base = new URL(location)
  assertLocalUrl(base, '设备地址不是当前局域网')
  const block = xmlSource.match(/<device(?:\s[^>]*)?>([\s\S]*?)<\/device>/i)?.[1] || ''
  const type = xmlText(block, 'deviceType')
  const name = xmlText(block, 'friendlyName')
  const model = xmlText(block, 'modelName') || name
  const udn = xmlText(block, 'UDN')
  if (!/mediarenderer/i.test(type) || !name) throw new Error('设备不是媒体渲染器')
  const services = [...block.matchAll(/<service(?:\s[^>]*)?>([\s\S]*?)<\/service>/gi)].map(match => match[1])
  const av = services.find(service => /avtransport/i.test(xmlText(service, 'serviceType')))
  const control = av && xmlText(av, 'controlURL')
  if (!control) throw new Error('设备未提供 AVTransport')
  let controlUrl
  try {
    controlUrl = new URL(control, base)
  } catch {
    throw new Error('设备控制地址无效')
  }
  assertLocalUrl(controlUrl, '设备控制地址无效')
  if (normalizedHostname(controlUrl) !== normalizedHostname(base)) {
    throw new Error('设备控制地址与描述不在同一主机')
  }
  const id = crypto.createHash('sha256').update(`${udn}\n${controlUrl}`).digest('hex').slice(0, 32)
  return { id, name: name.slice(0, 120), model: model.slice(0, 120), controlUrl: controlUrl.toString(), location }
}

function fetchText(location, {
  maxBytes = MAX_DESCRIPTION_BYTES,
  timeoutMs = DESCRIPTION_TIMEOUT_MS,
} = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(location)
    assertLocalUrl(url, '设备地址不是当前局域网')
    const request = (url.protocol === 'https:' ? https : http).get(url, {
      timeout: timeoutMs,
      headers: { Accept: 'text/xml,application/xml' },
    }, response => {
      if (response.statusCode !== 200) {
        response.resume()
        reject(new Error('设备描述读取失败'))
        return
      }
      const declaredLength = Number(response.headers['content-length'])
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        response.resume()
        reject(new Error('设备描述过大'))
        return
      }
      const chunks = []
      let size = 0
      response.on('data', chunk => {
        size += chunk.length
        if (size > maxBytes) request.destroy(new Error('设备描述过大'))
        else chunks.push(chunk)
      })
      response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      response.on('error', reject)
    })
    request.on('timeout', () => request.destroy(new Error('设备描述读取超时')))
    request.on('error', reject)
  })
}

async function discoverLocations({
  timeoutMs = DISCOVERY_TIMEOUT_MS,
  maxLocations = MAX_LOCATIONS,
  socketFactory = () => dgram.createSocket('udp4'),
} = {}) {
  const socket = socketFactory()
  const locations = new Set()
  try {
    socket.on('message', message => {
      try {
        locations.add(ssdpLocation(message.toString('ascii')))
      } catch {
        // 非本协议响应或公网地址不进入候选集合。
      }
    })
    await new Promise((resolve, reject) => {
      socket.once('error', reject)
      socket.bind(0, () => resolve())
    })
    const request = Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n')
    await new Promise((resolve, reject) => {
      socket.send(request, 1900, '239.255.255.250', error => error ? reject(error) : resolve())
    })
    await new Promise(resolve => setTimeout(resolve, timeoutMs))
  } finally {
    try {
      socket.close()
    } catch {
      // bind 失败时 UDP socket 尚未进入可关闭状态。
    }
  }
  return [...locations].slice(0, maxLocations)
}

function envelope(action, argumentsXml) {
  return '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"'
    + ' s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>'
    + `<u:${action} xmlns:u="urn:schemas-upnp-org:service:AVTransport:1">${argumentsXml}</u:${action}>`
    + '</s:Body></s:Envelope>'
}

function didl(title, url, mimeType) {
  return '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"'
    + ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">'
    + '<item id="sanye-video" parentID="-1" restricted="1">'
    + `<dc:title>${xml(title)}</dc:title><upnp:class>object.item.videoItem</upnp:class>`
    + `<res protocolInfo="http-get:*:${xml(mimeType)}:*">${xml(url)}</res></item></DIDL-Lite>`
}

function soap(endpoint, action, argumentsXml, { timeoutMs = SOAP_TIMEOUT_MS } = {}) {
  const body = Buffer.from(envelope(action, argumentsXml))
  const target = new URL(endpoint)
  assertLocalUrl(target, '接收方控制地址无效')
  return new Promise((resolve, reject) => {
    const request = (target.protocol === 'https:' ? https : http).request(target, {
      method: 'POST',
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'text/xml; charset="utf-8"',
        SOAPACTION: `"urn:schemas-upnp-org:service:AVTransport:1#${action}"`,
        'Content-Length': body.length,
      },
    }, response => {
      response.resume()
      if (response.statusCode < 200 || response.statusCode >= 300) reject(new Error('接收方拒绝投屏控制'))
      else response.on('end', resolve)
      response.on('error', reject)
    })
    request.on('timeout', () => request.destroy(new Error('接收方控制请求超时')))
    request.on('error', reject)
    request.end(body)
  })
}

function createDlnaService({
  listLocations = discoverLocations,
  readDescription = location => fetchText(location),
  requestSoap = soap,
  maxResults = MAX_DEVICES,
} = {}) {
  const devices = new Map()
  return {
    async discover() {
      const locations = [...new Set(await listLocations())].slice(0, MAX_LOCATIONS)
      const descriptions = await Promise.all(locations.map(async location => {
        try {
          return renderer(location, await readDescription(location))
        } catch {
          return null
        }
      }))
      const results = []
      for (const found of descriptions) {
        if (!found) continue
        devices.set(found.id, found)
        results.push({ id: found.id, name: found.name, model: found.model })
        if (results.length >= maxResults) break
      }
      return results
    },

    async cast({ id, url, mimeType, title }) {
      const target = devices.get(String(id || ''))
      if (!target) throw new Error('DLNA 设备已失效，请重新搜索')
      let media
      try {
        media = new URL(String(url || ''))
      } catch {
        throw new Error('媒体地址无效')
      }
      if (media.protocol !== 'https:' || media.username || media.password || media.hash) {
        throw new Error('仅支持投送公开 HTTPS 媒体地址')
      }
      if (!MEDIA_TYPES.has(mimeType)) throw new Error('接收方媒体格式无效')
      const metadata = didl(String(title || 'sanye_anime').slice(0, 120), media.toString(), mimeType)
      await requestSoap(target.controlUrl, 'SetAVTransportURI',
        `<InstanceID>0</InstanceID><CurrentURI>${xml(media.toString())}</CurrentURI><CurrentURIMetaData>${xml(metadata)}</CurrentURIMetaData>`)
      await requestSoap(target.controlUrl, 'Play', '<InstanceID>0</InstanceID><Speed>1</Speed>')
      return target.name
    },

    async stop(id) {
      const target = devices.get(String(id || ''))
      if (!target) throw new Error('DLNA 设备已失效')
      await requestSoap(target.controlUrl, 'Stop', '<InstanceID>0</InstanceID>')
    },
  }
}

const defaultService = createDlnaService()

module.exports = {
  MAX_DESCRIPTION_BYTES,
  isLocalHostname,
  ssdpLocation,
  renderer,
  fetchText,
  discoverLocations,
  didl,
  envelope,
  soap,
  createDlnaService,
  discover: defaultService.discover,
  cast: defaultService.cast,
  stop: defaultService.stop,
}
