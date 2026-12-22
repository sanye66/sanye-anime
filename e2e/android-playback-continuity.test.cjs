const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../sanye_client/dist-android')
const firstUrl = 'https://www.yhdmtv.cc/p/continuity/1'
const secondUrl = 'https://www.yhdmtv.cc/p/continuity/2'
const mediaUrl = 'https://media.example.test/playback.mp4'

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
      response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript'
        : file.endsWith('.css') ? 'text/css' : file.endsWith('.jpg') ? 'image/jpeg' : 'text/html')
      response.end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) }
}

async function installBridge(page) {
  await page.addInitScript(({ firstUrl: one, secondUrl: two, mediaUrl: media }) => {
    const settings = { theme: 'system', autoPlay: true, playbackRate: 1, qualityProfile: 'off', frameTarget: 'off', volume: 1 }
    const methods = names => names.map(name => ({ name, rtype: 'promise' }))
    window.Capacitor = {
      getPlatform: () => 'android',
      isNativePlatform: () => true,
      isPluginAvailable: name => ['SanyeCatalog', 'SanyeSource', 'SanyeCover', 'SanyePlayer'].includes(name),
      PluginHeaders: [
        { name: 'SanyeCatalog', methods: methods(['list', 'listHistory', 'getSettings', 'setSettings', 'recordProgress', 'clearMediaCache']) },
        { name: 'SanyeSource', methods: methods(['search', 'preview']) },
      ],
      nativePromise: async (_plugin, method, options) => {
        if (method === 'list' || method === 'listHistory') return { items: [] }
        if (method === 'getSettings') return { settings: { ...settings } }
        if (method === 'setSettings') {
          Object.assign(settings, options.settings)
          return { settings: { ...settings } }
        }
        if (method === 'search') return { hits: [{ title: '连续播放验收', sourceUrl: one, coverUrl: '', summary: '' }] }
        if (method === 'preview') return {
          title: '连续播放验收', sourceUrl: options.sourceUrl, coverUrl: '', summary: '',
          episodes: [
            { id: 'ep1', title: '第1集', sourceUrl: one, playbackUrl: media, mimeType: 'video/mp4', lineId: 'main' },
            { id: 'ep2', title: '第2集', sourceUrl: two, playbackUrl: `${media}?episode=2`, mimeType: 'video/mp4', lineId: 'main' },
          ],
        }
        if (method === 'recordProgress' || method === 'save') return { item: options }
        return { removed: 0 }
      },
    }
  }, { firstUrl, secondUrl, mediaUrl })
}

async function openPlayer(page, origin) {
  await page.route('https://media.example.test/**', () => new Promise(() => {}))
  await page.goto(origin)
  await page.locator('.android-top-search').click()
  await page.getByLabel('作品关键词').fill('连续播放验收')
  await page.getByRole('button', { name: '搜索来源' }).click()
  await page.getByText('连续播放验收', { exact: true }).waitFor()
  await page.locator('.android-source-results').getByRole('button', { name: '立即观看' }).click()
  await page.locator('.android-player--inline video').waitFor()
}

test('安卓 WebView 播放结束可倒计时自动连播并随时取消', { timeout: 30000 }, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(page)
    await openPlayer(page, app.origin)
    const loading = page.locator('.android-player-loading')
    await loading.waitFor()
    assert.equal(await loading.locator('.sanye-loading-mark img').count(), 0)
    assert.match(await loading.textContent(), /正在连接画面/)
    const loadingLayout = await loading.evaluate(element => {
      const stage = element.closest('.android-player-stage')?.getBoundingClientRect()
      const cluster = element.querySelector('.android-player-loading-cluster')?.getBoundingClientRect()
      const title = element.querySelector('.android-player-loading-copy strong')
      return {
        stage: stage?.toJSON(),
        cluster: cluster?.toJSON(),
        titleFits: title ? title.scrollWidth <= title.clientWidth + 1 : false,
      }
    })
    assert.ok(loadingLayout.stage && loadingLayout.cluster
      && loadingLayout.cluster.left >= loadingLayout.stage.left
      && loadingLayout.cluster.right <= loadingLayout.stage.right, `加载内容越出播放器：${JSON.stringify(loadingLayout)}`)
    assert.equal(loadingLayout.titleFits, true, `加载阶段文字被截断：${JSON.stringify(loadingLayout)}`)
    await page.clock.install()
    await page.locator('video').evaluate(element => {
      window.__paused = false
      window.__time = 120
      Object.defineProperty(element, 'paused', { configurable: true, get: () => window.__paused })
      Object.defineProperty(element, 'duration', { configurable: true, get: () => 120 })
      Object.defineProperty(element, 'currentTime', { configurable: true, get: () => window.__time, set: value => { window.__time = value } })
      element.dispatchEvent(new Event('loadeddata'))
      element.dispatchEvent(new Event('playing'))
      element.dispatchEvent(new Event('ended'))
    })
    await loading.waitFor({ state: 'detached' })
    const ended = page.locator('.android-player-ended')
    await ended.getByText('5 秒后播放下一集').waitFor()
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 })
      const layout = await ended.evaluate(element => {
        const stage = element.getBoundingClientRect()
        return Array.from(element.querySelectorAll('button'), button => {
          const box = button.getBoundingClientRect()
          return box.width >= 44 && box.height >= 44 && box.left >= stage.left && box.right <= stage.right
        })
      })
      assert.deepEqual(layout, [true, true, true], `${width}px 播放结束操作应保持独立触控面积并位于舞台内`)
    }
    await page.clock.fastForward(1100)
    await ended.getByText('4 秒后播放下一集').waitFor()
    await ended.getByRole('button', { name: '取消自动连播', exact: true }).click()
    assert.equal(await page.getByText(/秒后播放下一集/).count(), 0)
    assert.equal(await ended.getByText('本集播放结束', { exact: true }).isVisible(), true)
  } finally {
    await browser.close()
    await app.close()
  }
})

test('自动静音时播放按钮仍执行暂停，不偷换成取消静音', { timeout: 30000 }, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(page)
    await openPlayer(page, app.origin)
    await page.locator('video').evaluate(element => {
      window.__paused = false
      element.muted = true
      element.pause = function () {
        window.__paused = true
        this.dispatchEvent(new Event('pause'))
      }
      Object.defineProperty(element, 'paused', { configurable: true, get: () => window.__paused })
      element.dispatchEvent(new Event('playing'))
    })
    await page.getByRole('button', { name: '暂停播放', exact: true }).click()
    assert.deepEqual(await page.locator('video').evaluate(element => ({ paused: element.paused, muted: element.muted })), {
      paused: true,
      muted: true,
    })
  } finally {
    await browser.close()
    await app.close()
  }
})

test('自动连播倒计时结束后确实切到下一集', { timeout: 30000 }, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(page)
    await openPlayer(page, app.origin)
    await page.locator('video').evaluate(element => {
      window.__paused = false
      window.__time = 120
      Object.defineProperty(element, 'paused', { configurable: true, get: () => window.__paused })
      Object.defineProperty(element, 'duration', { configurable: true, get: () => 120 })
      Object.defineProperty(element, 'currentTime', { configurable: true, get: () => window.__time, set: value => { window.__time = value } })
      element.dispatchEvent(new Event('loadeddata'))
      element.dispatchEvent(new Event('playing'))
      element.dispatchEvent(new Event('ended'))
    })
    await page.getByText('5 秒后播放下一集').waitFor()
    await page.waitForFunction(() => [...document.querySelectorAll('video')]
      .some(video => (video.getAttribute('src') || '').includes('episode=2')), null, { timeout: 8000 })
  } finally {
    await browser.close()
    await app.close()
  }
})
