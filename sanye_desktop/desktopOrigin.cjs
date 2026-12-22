const { randomBytes } = require('node:crypto')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { rendererPorts } = require('./runtime.cjs')

const desktopOrigin = 'sanye://app'
const migrationKey = 'sanye:desktop-origin-migration:v1'
const arrayKeys = new Set([
  'sanye:external-watch-history:v1', 'sanye:schedule:watch-marks:v1',
  'sanye:playback:routes:v1', 'sanye:playback:startup-quality:v1',
])
const objectKeys = new Set([
  'sanye:external-watch-deletions:v1', 'sanye:playback:preferences:v1', 'sanye:playback:tracks:v1',
])
const subscriptionKeys = ['sanye:subscriptions:v1', 'sanye:subscriptions:site-presets:v1']
const historyKeys = ['sanye:external-watch-history:v1', 'sanye:external-watch-deletions:v1']

function registerDesktopScheme(protocol) {
  protocol.registerSchemesAsPrivileged([{
    scheme: 'sanye',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  }])
}

function isDesktopUrl(value) {
  let url
  try { url = new URL(value) } catch { return false }
  // Node's URL parser does not know about schemes registered in Chromium.
  return url.protocol === 'sanye:' && url.host === 'app' && !url.username && !url.password
}

function blankDocument() {
  return new Response('<!doctype html><meta charset="utf-8">', {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'Cache-Control': 'no-store',
    },
  })
}

function registerDesktopProtocol(protocol, fetch, getRuntime) {
  let migrationUrl
  protocol.handle('sanye', async request => {
    const origin = request.headers.get('origin')
    if (!isDesktopUrl(request.url) || (origin && origin !== desktopOrigin) || request.headers.get('sec-fetch-site') === 'cross-site') {
      return new Response(null, { status: 403 })
    }
    if (request.url === migrationUrl) return blankDocument()
    const runtime = getRuntime()
    if (!runtime?.ready) return new Response('本地服务尚未就绪', { status: 503 })
    const incoming = new URL(request.url)
    const target = new URL(runtime.origin)
    target.pathname = incoming.pathname
    target.search = incoming.search
    const headers = new Headers(request.headers)
    headers.delete('host')
    headers.set('origin', runtime.origin)
    headers.set('cookie', 'sanyeDesktop=' + runtime.cookie)
    try {
      const response = await fetch(target, {
        method: request.method, headers,
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
        duplex: 'half', signal: request.signal, redirect: 'manual', credentials: 'omit', bypassCustomProtocolHandlers: true,
      })
      if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
        return new Response(null, { status: 502 })
      }
      return response
    } catch {
      return new Response('本地服务不可用', { status: 502 })
    }
  })
  return async action => {
    migrationUrl = desktopOrigin + '/_storage-migration/' + randomBytes(16).toString('hex')
    try { return await action(migrationUrl) }
    finally { migrationUrl = undefined }
  }
}

function validLegacyValue(key, value) {
  if (typeof value !== 'string' || !value) return false
  if (key === 'sanyeThemeModeV2') return value === 'light' || value === 'dark'
  if (key === subscriptionKeys[1]) return value === '1'
  const progress = key.startsWith('sanye:player:progress:')
  const selected = key.startsWith('sanye:player:selected:')
  if (!progress && !selected && !arrayKeys.has(key) && !objectKeys.has(key) && key !== subscriptionKeys[0]) return false
  try {
    const parsed = JSON.parse(value)
    if (arrayKeys.has(key)) return Array.isArray(parsed)
    if (key === subscriptionKeys[0]) return Array.isArray(parsed?.items)
    if (selected && Number.isSafeInteger(parsed)) return parsed > 0
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
  } catch { return false }
}

function mergeLegacyStorage(snapshots) {
  const merged = new Map()
  for (const data of snapshots) {
    const entries = new Map(data.filter(([key, value]) => validLegacyValue(key, value)))
    for (const group of [subscriptionKeys, historyKeys]) {
      if (merged.has(group[0]) || (group === historyKeys && merged.has(group[1]))) group.forEach(key => entries.delete(key))
    }
    for (const [key, value] of entries) {
      if (!merged.has(key)) merged.set(key, value)
    }
  }
  return Array.from(merged)
}

async function legacyPorts(dataDirectory) {
  const ports = rendererPorts()
  try {
    const layout = JSON.parse(await readFile(path.join(dataDirectory, 'local-services', 'runtime-layout.json'), 'utf8'))
    const previousPort = layout?.renderer?.port
    if (ports.includes(previousPort)) return [previousPort, ...ports.filter(port => port !== previousPort)]
  } catch {} // Older profiles may have no runtime layout report.
  return ports
}

// Synthetic documents keep the old profile away from any process currently
// listening on a former port. The intercepted HTTP routes exist only here.
async function migrateDesktopStorage({ protocol, fetch, BrowserWindow, dataDirectory, withMigrationPage }) {
  return withMigrationPage(async desktopUrl => {
    const scratch = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
    try {
      await scratch.loadURL(desktopUrl)
      if (await scratch.webContents.executeJavaScript('localStorage.getItem(' + JSON.stringify(migrationKey) + ') === "1"')) return
      const ports = await legacyPorts(dataDirectory)
      const route = '/_storage-migration/' + randomBytes(16).toString('hex')
      const origins = new Set(ports.map(port => 'http://127.0.0.1:' + port))
      protocol.handle('http', request => {
        const url = new URL(request.url)
        if (!origins.has(url.origin)) return fetch(request, { bypassCustomProtocolHandlers: true })
        return request.url === url.origin + route ? blankDocument() : new Response(null, { status: 404 })
      })
      const snapshots = []
      try {
        for (const origin of origins) {
          await scratch.loadURL(origin + route)
          snapshots.push(await scratch.webContents.executeJavaScript('Object.entries(localStorage)'))
        }
      } finally { protocol.unhandle('http') }
      await scratch.loadURL(desktopUrl)
      const payload = JSON.stringify(mergeLegacyStorage(snapshots))
      await scratch.webContents.executeJavaScript('(() => { for (const [key, value] of ' + payload +
        ') { if (localStorage.getItem(key) === null) localStorage.setItem(key, value) } localStorage.setItem(' +
        JSON.stringify(migrationKey) + ', "1") })()')
      scratch.webContents.session.flushStorageData()
    } finally { scratch.destroy() }
  })
}

module.exports = { desktopOrigin, isDesktopUrl, registerDesktopScheme, registerDesktopProtocol, migrateDesktopStorage, mergeLegacyStorage }
