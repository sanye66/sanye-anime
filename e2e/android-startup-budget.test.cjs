const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../sanye_client/dist-android')

async function serveAndroid() {
  const server = createServer(async (request, response) => {
    const target = path.resolve(root, '.' + decodeURI(request.url || '/'))
    if (target !== root && !target.startsWith(root + path.sep)) {
      response.writeHead(403).end()
      return
    }
    const file = target === root ? path.join(root, 'index.html') : target
    try {
      const data = await readFile(file)
      const types = { '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' }
      response.setHeader('Content-Type', types[path.extname(file)] || 'text/html')
      response.end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) }
}

async function installBridge(page, settings, { slowDownloadResume = false } = {}) {
  await page.addInitScript(({ value, slowDownloadResume }) => {
    const methodNames = names => names.map(name => ({ name, rtype: 'promise' }))
    if (slowDownloadResume) window.androidBridge = {}
    window.__settings = { ...value }
    window.Capacitor = {
      getPlatform: () => 'android',
      isNativePlatform: () => true,
      isPluginAvailable: name => ['SanyeCatalog', 'SanyeSource', 'SanyeCover', 'SanyePlayer'].includes(name)
        || (slowDownloadResume && name === 'SanyeDownload'),
      PluginHeaders: [
        { name: 'SanyeCatalog', methods: methodNames(['list', 'listHistory', 'getSettings', 'setSettings', 'recordProgress', 'clearMediaCache']) },
        { name: 'SanyeSource', methods: methodNames(['search', 'preview']) },
        ...(slowDownloadResume ? [{ name: 'SanyeDownload', methods: methodNames(['resume']) }] : []),
      ],
      nativePromise: async (plugin, method, options) => {
        if (plugin === 'SanyeDownload' && method === 'resume') {
          window.__startupMarksAtDownloadResume = performance.getEntriesByType('mark').map(mark => mark.name)
          await new Promise(resolve => { window.__releaseDownloadResume = resolve })
          return { items: [], usedBytes: 0, maxStorageBytes: 1, maxFileBytes: 1 }
        }
        if (method === 'list') return { items: [] }
        if (method === 'listHistory') return { items: [] }
        if (method === 'getSettings') return { settings: { ...window.__settings } }
        if (method === 'setSettings') {
          Object.assign(window.__settings, options.settings)
          return { settings: { ...window.__settings } }
        }
        if (method === 'recordProgress' || method === 'save') return { item: options }
        if (method === 'search') return { hits: [] }
        if (method === 'preview') return { title: '', sourceUrl: options.sourceUrl, coverUrl: '', summary: '', episodes: [] }
        return { removed: 0 }
      },
    }
  }, { value: settings, slowDownloadResume })
}

async function loadedModules(page) {
  return page.evaluate(() => performance.getEntriesByType('resource')
    .map(entry => entry.name)
    .filter(name => /\/assets\/[^/]+\.js(?:\?|$)/.test(name))
    .map(name => name.split('/').pop()))
}

test('安卓启动只预热 HLS，默认关闭增强时不加载实时补帧模块', { timeout: 30000 }, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const defaults = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(defaults, {
      theme: 'system', autoPlay: false, playbackRate: 1, qualityProfile: 'off', frameTarget: 'off', volume: 1,
    })
    await defaults.goto(app.origin)
    await defaults.waitForFunction(() => performance.getEntriesByType('resource')
      .some(entry => /\/assets\/hls-[^/]+\.js(?:\?|$)/.test(entry.name)), null, { timeout: 6000 })
    assert.equal((await loadedModules(defaults)).some(name => name.startsWith('realtimeInterpolation-')), false,
      '默认关闭画质增强时不应加载实时补帧模块')
    await defaults.close()

    const enabled = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(enabled, {
      theme: 'system', autoPlay: false, playbackRate: 1, qualityProfile: 'fast', frameTarget: 'off', volume: 1,
    })
    await enabled.goto(app.origin)
    await enabled.waitForFunction(() => performance.getEntriesByType('resource')
      .some(entry => /\/assets\/realtimeInterpolation-[^/]+\.js(?:\?|$)/.test(entry.name)), null, { timeout: 6000 })
  } finally {
    await browser.close()
    await app.close()
  }
})

test('片库、历史和设置先就绪，慢下载队列恢复不挡住首页操作', { timeout: 30000 }, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(page, {
      theme: 'dark', autoPlay: false, playbackRate: 1, qualityProfile: 'off', frameTarget: 'off', volume: 1,
    }, { slowDownloadResume: true })
    await page.goto(app.origin)
    await page.waitForFunction(() => Boolean(window.__releaseDownloadResume), null, { timeout: 6000 })
    const marks = await page.evaluate(() => window.__startupMarksAtDownloadResume)
    for (const name of ['catalogSettled', 'historySettled', 'settingsSettled']) {
      assert.ok(marks.includes(`sanye-android-${name}`), `开始恢复下载时 ${name} 应已结束`)
    }
    await page.getByRole('button', { name: '片库', exact: true }).click()
    assert.equal(await page.getByText('正在读取本机片库…').count(), 0)
    await page.evaluate(() => window.__releaseDownloadResume())
  } finally {
    await browser.close()
    await app.close()
  }
})
