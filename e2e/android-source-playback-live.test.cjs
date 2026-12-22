const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')
const { resolveCurrentSource } = require('./live-subscription-source.cjs')

// Opt-in check: resolve the temporary source and media URL on every run.
// Never persist the generated URL, playlist, segments, cookies or request headers.
test('当前订阅来源在安卓移动视口浏览器真实推进播放', {
  skip: process.env.SANYE_ANDROID_REAL_SOURCE_CHECK !== '1',
  timeout: 60000,
}, async () => {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const server = createServer(async (request, response) => {
    if (request.url === '/hls.js') {
      response.setHeader('Content-Type', 'text/javascript')
      response.end(await readFile(require.resolve('hls.js', { paths: [path.join(__dirname, '../sanye_client')] })))
      return
    }
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.end('<video muted playsinline></video><script src="/hls.js"></script>')
  })
  try {
    const resolved = await resolveCurrentSource(page, { name: process.env.SANYE_LIVE_SOURCE || 'wedm', keyword: '无职转生' })
    console.log(JSON.stringify({ sourceName: resolved.sourceName, keyword: resolved.keyword, resolveMs: resolved.timingsMs }))
    await page.route('https://**/*', async route => {
      const headers = { ...route.request().headers(), ...resolved.requestHeaders }
      await route.continue({ headers })
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    const result = await page.evaluate(async source => {
      const element = document.querySelector('video')
      if (!window.Hls?.isSupported()) return '浏览器不支持 HLS'
      const player = new window.Hls({ enableWorker: true })
      return await new Promise(resolve => {
        const started = performance.now()
        let firstFrameMs = null
        element.requestVideoFrameCallback?.(() => { firstFrameMs = Math.round(performance.now() - started) })
        const timer = setTimeout(() => resolve('播放时间未推进'), 30000)
        player.on(window.Hls.Events.ERROR, (_, data) => {
          if (data.fatal) { clearTimeout(timer); resolve(`媒体错误：${data.type}/${data.details}`) }
        })
        element.addEventListener('timeupdate', () => {
          if (element.currentTime > 0.5 && element.readyState >= 2) {
            clearTimeout(timer)
            resolve({ firstFrameMs, playToProgressMs: Math.round(performance.now() - started) })
          }
        })
        player.on(window.Hls.Events.MANIFEST_PARSED, () => {
          void element.play().catch(() => { clearTimeout(timer); resolve('浏览器拒绝播放') })
        })
        player.loadSource(source)
        player.attachMedia(element)
      })
    }, resolved.media)
    assert.ok(typeof result === 'object' && result.playToProgressMs > 0, String(result))
    console.log(JSON.stringify({ sourceName: resolved.sourceName, keyword: resolved.keyword, ...result }))
  } finally {
    await browser.close()
    await new Promise(resolve => server.close(resolve))
  }
})
