const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5173'
const MIB = 1024 * 1024

test('详情页把受限设备内存档位应用到真实 HLS 会话与分片缓存', { timeout: 60000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'deviceMemory', { configurable: true, get: () => 2 })
    })
    await page.route('**/api/v1/**', route => {
      if (!new URL(route.request().url()).pathname.endsWith('/anime/external-preview')) {
        return route.fulfill({ status: 503, body: '' })
      }
      return route.fulfill({ json: { code: 0, message: 'ok', data: {
        title: '低内存 HLS 配置验收',
        originalTitle: '',
        type: '电影',
        tags: [],
        episodes: [{
          id: 7601,
          episodeNo: 1,
          title: '配置验收',
          playbackUrl: 'https://memory.example.test/stream.m3u8',
          mimeType: 'application/vnd.apple.mpegurl',
        }],
      } } })
    })
    await page.route('**/memory.example.test/stream.m3u8', route => route.fulfill({
      contentType: 'application/vnd.apple.mpegurl',
      headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=600' },
      body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-ENDLIST\n',
    }))

    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent('https://memory.example.test/stream.m3u8')}`)
    await page.waitForFunction(() => performance.getEntriesByType('resource')
      .some(entry => /\/artplayer(?:\.js|-.*\.js)/.test(entry.name)))
    await page.evaluate(async () => {
      const resource = performance.getEntriesByType('resource').find(entry => /\/artplayer(?:\.js|-.*\.js)/.test(entry.name))
      const { default: Artplayer } = await import(resource.name)
      window.__getTestHls = () => Artplayer.instances[0]?.hls
    })
    const session = await page.waitForFunction(() => {
      const hls = window.__getTestHls()
      return hls ? {
        deviceMemory: navigator.deviceMemory,
        maxBufferSize: hls.config.maxBufferSize,
        maxBufferLength: hls.config.maxBufferLength,
        maxMaxBufferLength: hls.config.maxMaxBufferLength,
        backBufferLength: hls.config.backBufferLength,
        capLevelOnFPSDrop: hls.config.capLevelOnFPSDrop,
        cacheBudgetBytes: hls.config.fLoader.cacheBudgetBytes,
        cacheStats: hls.config.fLoader.cacheStats(),
      } : false
    })
    const actual = await session.jsonValue()

    assert.ok(actual, '详情页应创建真实 HLS 会话')
    assert.equal(actual.deviceMemory, 2)
    assert.equal(actual.maxBufferSize, 32 * MIB)
    assert.equal(actual.maxBufferLength, 30)
    assert.equal(actual.maxMaxBufferLength, 60)
    assert.equal(actual.backBufferLength, 20)
    assert.equal(actual.capLevelOnFPSDrop, true)
    assert.equal(actual.cacheBudgetBytes, 32 * MIB)
    assert.deepEqual(actual.cacheStats, { entries: 0, bytes: 0, maxBytes: 32 * MIB })
  } finally {
    await browser.close()
  }
})
