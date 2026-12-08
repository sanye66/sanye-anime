const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { readdirSync, statSync } = require('node:fs')
const path = require('node:path')

const adb = process.env.ANDROID_ADB || path.resolve(process.env.LOCALAPPDATA || '', 'Android/Sdk/platform-tools/adb.exe')
const serial = process.env.ANDROID_SERIAL || 'emulator-5554'
const cdpRoot = process.env.SANYE_EMULATOR_CDP || 'http://127.0.0.1:9222'
const packageName = 'com.sanye.sanye_anime'
const dist = path.resolve(__dirname, '../sanye_android/dist')
const apk = process.env.SANYE_ANDROID_LOCAL_DATA_APK
  ? path.resolve(process.env.SANYE_ANDROID_LOCAL_DATA_APK)
  : readdirSync(dist)
    .filter(name => name.endsWith('.apk'))
    .map(name => path.join(dist, name))
    .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs)[0]

class Page {
  constructor(url) { this.url = url; this.id = 1; this.pending = new Map() }
  async connect() {
    this.socket = new WebSocket(this.url)
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true })
      this.socket.addEventListener('error', reject, { once: true })
    })
    this.socket.addEventListener('message', event => {
      const message = JSON.parse(String(event.data))
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      message.error ? pending.reject(new Error(message.error.message)) : pending.resolve(message.result)
    })
    await this.send('Runtime.enable')
  }
  send(method, params = {}) {
    const id = this.id++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result?.value
  }
  close() { this.socket?.close() }
}

function adbOutput(args, timeout = 30000) {
  return execFileSync(adb, ['-s', serial, ...args], { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] })
}

async function waitFor(check, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value) return value
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error(`等待超时：${label}`)
}

async function startAndConnect() {
  try { adbOutput(['shell', 'am', 'force-stop', packageName], 10000) } catch {}
  adbOutput(['shell', 'am', 'start', '-n', `${packageName}/.MainActivity`], 10000)
  const pid = await waitFor(() => Promise.resolve(adbOutput(['shell', 'pidof', packageName]).trim()), 15000, '应用进程')
  try { adbOutput(['forward', '--remove', 'tcp:9222'], 10000) } catch {}
  adbOutput(['forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`], 10000)
  const target = await waitFor(async () => {
    const targets = await (await fetch(`${cdpRoot}/json/list`, { signal: AbortSignal.timeout(3000) })).json()
    return targets.find(item => item.type === 'page' && item.url !== 'about:blank')
  }, 15000, 'WebView 调试页')
  const page = new Page(target.webSocketDebuggerUrl)
  await page.connect()
  await waitFor(() => page.evaluate(`document.title === '三叶动漫'`), 15000, '应用页面')
  return page
}

test('真实安卓插件删除收藏与历史、清缓存并在进程重启后保持删除', {
  skip: process.env.SANYE_ANDROID_LOCAL_DATA_LIVE !== '1',
  timeout: 120000,
}, async () => {
  assert.ok(apk, '找不到安卓测试 APK')
  adbOutput(['install', '-r', apk], 120000)
  adbOutput(['shell', 'pm', 'clear', packageName], 30000)
  let page = await startAndConnect()
  try {
    const pluginShape = await page.evaluate(`(() => ({
      keys: Object.keys(window.Capacitor || {}),
      plugins: Object.keys(window.Capacitor?.Plugins || {})
    }))()`)
    assert.ok(pluginShape.plugins.includes('SanyeCatalog'), `原生插件未暴露：${JSON.stringify(pluginShape)}`)
    const created = await page.evaluate(`(async () => {
      const catalog = window.Capacitor.Plugins.SanyeCatalog
      const saved = await catalog.save({
        title: 'WP07 删除回归',
        url: 'https://example.org/wp07.mp4',
        coverUrl: '',
        summary: '',
        favorite: true
      })
      await catalog.recordProgress({
        mediaUrl: 'https://example.org/wp07.mp4',
        title: 'WP07 删除回归',
        episodeId: 'episode-1',
        episodeTitle: '第 1 集',
        lineId: 'main',
        coverUrl: '',
        positionSeconds: 12,
        durationSeconds: 60,
        completed: false
      })
      const favoriteOff = await catalog.setFavorite({ id: saved.item.id, favorite: false })
      const historyBefore = await catalog.listHistory()
      const cleared = await catalog.clearHistory()
      const exported = await catalog.exportPersonalData()
      await catalog.importPersonalData({
        data: exported.data,
        recovery: { token: 'wp07-live-recovery', subscriptions: [] }
      })
      const pending = await catalog.getRestoreState()
      await catalog.save({
        title: 'WP07 敏感地址拒绝',
        url: 'https://example.org/private?token=must-not-export',
        coverUrl: '',
        summary: '',
        favorite: false
      })
      let sensitiveError = ''
      try { await catalog.exportPersonalData() } catch (error) { sensitiveError = String(error?.message || error) }
      return {
        id: saved.item.id,
        favoriteOff: favoriteOff.item.favorite,
        historyBefore: historyBefore.items.length,
        cleared: cleared.removed,
        pendingToken: pending.pending?.token,
        sensitiveError,
      }
    })()`)
    assert.equal(created.favoriteOff, false)
    assert.equal(created.historyBefore, 1)
    assert.equal(created.cleared, 1)
    assert.equal(created.pendingToken, 'wp07-live-recovery')
    assert.match(created.sensitiveError, /无法导出/)
    adbOutput(['shell', 'run-as', packageName, 'mkdir', '-p', 'cache/sanye_media_cache'], 10000)
    adbOutput(['shell', `run-as ${packageName} sh -c 'echo probe > cache/sanye_media_cache/probe.bin'`], 10000)
    const removed = await page.evaluate(`window.Capacitor.Plugins.SanyeCatalog.clearMediaCache().then(result => result.removed)`)
    assert.ok(removed >= 1)
    page.close()
    page = await startAndConnect()
    const persisted = await page.evaluate(`(async () => {
      const catalog = window.Capacitor.Plugins.SanyeCatalog
      const items = await catalog.list()
      const history = await catalog.listHistory()
      const pending = await catalog.getRestoreState()
      return {
        favorite: items.items.find(item => item.title === 'WP07 删除回归')?.favorite,
        history: history.items.length,
        pendingToken: pending.pending?.token,
      }
    })()`)
    assert.equal(persisted.favorite, false)
    assert.equal(persisted.history, 0)
    assert.equal(persisted.pendingToken, 'wp07-live-recovery')
    await page.evaluate(`window.Capacitor.Plugins.SanyeCatalog.completeRestore({ token: 'wp07-live-recovery' })`)
    assert.equal(await page.evaluate(`window.Capacitor.Plugins.SanyeCatalog.getRestoreState().then(result => result.pending)`), null)
    const cacheExists = adbOutput(['shell',
      `run-as ${packageName} test -e cache/sanye_media_cache/probe.bin && echo exists || echo missing`], 10000).trim()
    assert.equal(cacheExists, 'missing')
  } finally {
    page.close()
  }
})
