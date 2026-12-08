const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../sanye_client/dist-android')
const stream = 'https://playertest.longtailvideo.com/adaptive/elephants_dream_v4/index.m3u8'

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
        : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : 'text/html')
      response.end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) }
}

async function installBridge(page) {
  await page.addInitScript(({ media }) => {
    const settings = { theme: 'dark', autoPlay: true, playbackRate: 1, qualityProfile: 'off', frameTarget: 'off', volume: 0 }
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
        if (method === 'search') return { hits: [{ title: '真实多轨验收', sourceUrl: 'https://example.org/multitrack', coverUrl: '', summary: '' }] }
        if (method === 'preview') return {
          title: '真实多轨验收', sourceUrl: options.sourceUrl, coverUrl: '', summary: '',
          episodes: [{ id: 'ep1', title: '第1集', sourceUrl: options.sourceUrl, playbackUrl: media,
            mimeType: 'application/vnd.apple.mpegurl', lineId: 'main' }],
        }
        if (method === 'recordProgress' || method === 'save') return { item: options }
        return { removed: 0 }
      },
    }
  }, { media: stream })
}

test('真实多音轨 HLS 可切换音轨、中文字幕并同步到增强画布覆盖层', {
  skip: process.env.SANYE_REAL_HLS_CHECK !== '1',
  timeout: 120000,
}, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    const failedRequests = []
    page.on('requestfailed', request => failedRequests.push(`${request.failure()?.errorText ?? 'failed'} ${request.url()}`))
    await installBridge(page)
    await page.goto(app.origin)
    await page.locator('.android-top-search').click()
    await page.getByLabel('作品关键词').fill('真实多轨验收')
    await page.getByRole('button', { name: '搜索来源' }).click()
    await page.getByText('真实多轨验收', { exact: true }).waitFor()
    await page.locator('.android-source-results').getByRole('button', { name: '立即观看' }).click()
    await page.locator('.android-player--inline video').waitFor()

    try {
      await page.waitForFunction(() => {
        const video = document.querySelector('.android-player--inline video')
        return video && [...video.textTracks].some(track => track.language === 'zh' || /Chinese/i.test(track.label))
      }, null, { timeout: 30000 })
    } catch (error) {
      const state = await page.evaluate(() => {
        const video = document.querySelector('.android-player--inline video')
        return {
          readyState: video?.readyState,
          networkState: video?.networkState,
          src: video?.currentSrc,
          error: document.querySelector('.android-player-alert, .android-player-error')?.textContent,
          tracks: video ? [...video.textTracks].map(track => ({ label: track.label, language: track.language, mode: track.mode })) : [],
          resources: performance.getEntriesByType('resource').map(entry => entry.name).filter(name => /playertest|m3u8|vtt/.test(name)),
        }
      })
      throw new Error(`真实 HLS 未提供字幕轨道：${JSON.stringify({ state, failedRequests }, null, 2)}\n${error.message}`)
    }
    if (await page.locator('.android-player-controls').evaluate(element => element.classList.contains('is-hidden'))) {
      await page.locator('.android-player-stage').click({ position: { x: 12, y: 12 } })
    }
    const trackButton = page.getByRole('button', { name: '轨道', exact: true })
    await trackButton.click()
    const menu = page.locator('.android-player-menu[aria-label="音轨与字幕选项"]')
    await menu.waitFor()
    const trackLabels = await menu.getByRole('button').allTextContents()
    assert.ok(trackLabels.includes('西班牙语 · Spanish'), `音轨列表缺少西语轨：${JSON.stringify(trackLabels)}`)
    assert.ok(trackLabels.includes('中文 · Chinese'), `字幕列表缺少中文轨：${JSON.stringify(trackLabels)}`)
    assert.ok(trackLabels.includes('法语 · French'), `字幕列表缺少法文轨：${JSON.stringify(trackLabels)}`)

    await menu.getByRole('button', { name: '西班牙语 · Spanish', exact: true }).click()
    await menu.getByRole('button', { name: '中文 · Chinese', exact: true }).click()
    await page.waitForFunction(() => {
      const video = document.querySelector('.android-player--inline video')
      return video && [...video.textTracks].some(track => (track.language === 'zh' || /Chinese/i.test(track.label)) && track.mode === 'showing')
    })

    await page.locator('video').evaluate(async video => {
      video.currentTime = 12
      video.muted = true
      await video.play().catch(() => {})
    })
    await page.waitForFunction(() => {
      const video = document.querySelector('.android-player--inline video')
      return video && [...video.textTracks].some(track => (track.language === 'zh' || /Chinese/i.test(track.label)) && (track.activeCues?.length ?? 0) > 0)
    }, null, { timeout: 30000 })

    const overlay = await page.evaluate(() => {
      const stage = document.querySelector('.android-player-stage')
      stage.classList.add('sanye-realtime-interpolation-active')
      const node = stage.querySelector('.sanye-subtitle-overlay')
      return { text: node?.textContent ?? '', opacity: node ? getComputedStyle(node).opacity : '0' }
    })
    assert.match(overlay.text, /\S/)
    assert.equal(overlay.opacity, '1')

    await menu.getByRole('button', { name: '关闭字幕', exact: true }).click()
    await page.waitForFunction(() => {
      const node = document.querySelector('.sanye-subtitle-overlay')
      return node && node.textContent === ''
    })
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:playback:tracks:v1') || '{}'))
    const preference = Object.values(saved)[0]
    assert.equal(preference.subtitle, null)
    assert.match(preference.audio, /^(es|sp)\|/)
  } finally {
    await browser.close()
    await app.close()
  }
})
