const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../sanye_client/dist-android')
const mediaHost = 'https://media.example.test'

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
  await page.addInitScript(({ mediaHost: host }) => {
    const settings = { theme: 'dark', autoPlay: false, playbackRate: 1, qualityProfile: 'off', frameTarget: 'off', volume: 1 }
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
        if (method === 'search') return { hits: [{ title: '多轨界面验收', sourceUrl: 'https://example.org/multitrack', coverUrl: '', summary: '' }] }
        if (method === 'preview') return {
          title: '多轨界面验收', sourceUrl: options.sourceUrl, coverUrl: '', summary: '',
          episodes: [{ id: 'ep1', title: '第1集', sourceUrl: options.sourceUrl, playbackUrl: `${host}/master.m3u8`,
            mimeType: 'application/vnd.apple.mpegurl', lineId: 'main' }],
        }
        if (method === 'recordProgress' || method === 'save') return { item: options }
        return { removed: 0 }
      },
    }
  }, { mediaHost })
}

async function routeHls(page) {
  const master = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="audio-en.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Spanish",LANGUAGE="sp",DEFAULT=NO,AUTOSELECT=YES,URI="audio-sp.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=250000,RESOLUTION=640x360,AUDIO="audio"
video.m3u8`
  const playlist = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:10
#EXT-X-MEDIA-SEQUENCE:0
#EXTINF:10,
segment.ts
#EXT-X-ENDLIST`
  await page.route(`${mediaHost}/**`, async route => {
    const pathname = new URL(route.request().url()).pathname
    const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
    if (pathname === '/master.m3u8') {
      await route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'application/vnd.apple.mpegurl' }, body: master })
      return
    }
    if (pathname.endsWith('.m3u8')) {
      await route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'application/vnd.apple.mpegurl' }, body: playlist })
      return
    }
    // 本用例只校验清单解析后的界面与存储，不下载真实分片，从而不依赖媒体编解码能力。
    await new Promise(() => {})
  })
}

async function openPlayer(page, origin) {
  await page.goto(origin)
  await page.locator('.android-top-search').click()
  await page.getByLabel('作品关键词').fill('多轨界面验收')
  await page.getByRole('button', { name: '搜索来源' }).click()
  await page.getByText('多轨界面验收', { exact: true }).waitFor()
  await page.locator('.android-source-results').getByRole('button', { name: '立即观看' }).click()
  await page.locator('.android-player--inline video').waitFor()
}

test('多音轨 HLS 在 320 与 390 宽度只显示音轨入口，移除字幕与外部工具', { timeout: 45000 }, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(page)
    await routeHls(page)
    await openPlayer(page, app.origin)

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await page.locator('.android-player-controls').evaluate(element => {
        element.classList.remove('is-hidden')
        element.removeAttribute('inert')
      })
      const geometry = await page.locator('.android-player-controls-row').evaluate((row, viewportWidth) => ({
        viewportWidth,
        row: row.getBoundingClientRect().toJSON(),
        buttons: [...row.querySelectorAll('button')]
          .filter(button => getComputedStyle(button).display !== 'none')
          .map(button => ({
            label: button.getAttribute('aria-label') || button.textContent?.trim() || '',
            rect: button.getBoundingClientRect().toJSON(),
          })),
      }), width)
      assert.ok(geometry.row.left >= 0 && geometry.row.right <= width, `${width}px 下控制条越界：${JSON.stringify(geometry)}`)
      for (const button of geometry.buttons) {
        assert.ok(button.rect.left >= 0 && button.rect.right <= width + .5,
          `${width}px 下按钮「${button.label}」越界：${JSON.stringify(button)}`)
      }
    }
    await page.getByRole('button', { name: '横屏放大' }).click()
    await page.locator('.android-player-stage:fullscreen').waitFor()
    await page.getByRole('button', { name: '音轨', exact: true }).waitFor({ timeout: 15000 })

    const player = page.locator('.android-player-stage')
    for (const label of ['弹幕', '投屏', '外部']) {
      assert.equal(await player.getByRole('button', { name: label, exact: true }).count(), 0, `播放器仍显示已删除的“${label}”入口`)
    }
    assert.equal(await player.getByLabel('导入本地字幕').count(), 0, '播放器仍显示本地字幕导入')

    await page.getByRole('button', { name: '音轨', exact: true }).click()
    const menu = page.locator('.android-player-menu[aria-label="音轨选项"]')
    await menu.waitFor()
    const labels = await menu.getByRole('button').allTextContents()
    assert.ok(labels.includes('英语 · English'), `缺少英语轨：${JSON.stringify(labels)}`)
    assert.ok(labels.includes('西班牙语 · Spanish'), `缺少西语轨：${JSON.stringify(labels)}`)
    assert.equal(labels.some(label => /字幕|中文|法语/.test(label)), false, `音轨菜单仍混入字幕：${JSON.stringify(labels)}`)
    const menuGeometry = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector)?.getBoundingClientRect().toJSON()
      const menu = document.querySelector('.android-player-menu[aria-label="音轨选项"]')
      return {
        menu: menu?.getBoundingClientRect().toJSON(),
        menuStyle: menu ? { width: getComputedStyle(menu).width, marginRight: getComputedStyle(menu).marginRight, transform: getComputedStyle(menu).transform } : null,
        controls: rect('.android-player-controls'),
        row: rect('.android-player-controls-row'),
        stage: rect('.android-player-stage'),
      }
    })
    assert.ok(menuGeometry.menu && menuGeometry.menu.x >= 0 && menuGeometry.menu.right <= 320.5,
      `320px 下轨道菜单越界：${JSON.stringify(menuGeometry)}`)

    await menu.getByRole('button', { name: '西班牙语 · Spanish', exact: true }).click()
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:playback:tracks:v1') || '{}'))
    const preference = Object.values(saved)[0]
    assert.match(preference.audio, /^sp\|/)
    assert.equal(Object.hasOwn(preference, 'subtitle'), false)
  } finally {
    await browser.close()
    await app.close()
  }
})
