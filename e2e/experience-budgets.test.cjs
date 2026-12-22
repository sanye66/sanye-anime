const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:4179'
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]

test('受控搜索和真实本地媒体的冷热路径记录 P95 与全部样本', { timeout: 180000 }, async () => {
  const browser = await chromium.launch()
  const cold = [], warm = [], startup = [], failures = []
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }))
    await page.route('**/api/v1/search/external?*', async route => {
      const keyword = new URL(route.request().url()).searchParams.get('keyword')
      await new Promise(resolve => setTimeout(resolve, 100))
      return route.fulfill({ json: { code: 0, data: [1, 2].map(id => ({ title: `${keyword}来源${id}`,
        sourceUrl: `https://source${id}.example.test/show`, type: '电视动画' })) } })
    })
    for (let sample = 0; sample < 20; sample++) {
      const keyword = `受控验收${sample}`
      for (const [phase, timings] of [['cold', cold], ['warm', warm]]) {
        const started = performance.now()
        try {
          await page.goto(`${origin}/search?keyword=${encodeURIComponent(keyword)}`, { waitUntil: 'domcontentloaded' })
          await page.getByText(`${keyword}来源1`, { exact: true }).waitFor({ timeout: 3000 })
          timings.push(performance.now() - started)
        } catch (error) { failures.push({ phase, sample, error: error.message }); throw error }
      }
    }
    const bytes = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32
      const context = canvas.getContext('2d'), stream = canvas.captureStream(10)
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }), chunks = []
      recorder.ondataavailable = event => chunks.push(event.data)
      const done = new Promise(resolve => { recorder.onstop = resolve })
      recorder.start()
      const timer = setInterval(() => { context.fillStyle = 'green'; context.fillRect(0, 0, 32, 32) }, 30)
      await new Promise(resolve => setTimeout(resolve, 500)); recorder.stop(); await done
      clearInterval(timer); stream.getTracks().forEach(track => track.stop())
      return [...new Uint8Array(await new Blob(chunks).arrayBuffer())]
    })
    await page.route('**/api/v1/anime/999', route => route.fulfill({ json: { code: 0, data: { id: 999, title: '起播验收',
      type: '电视动画', tags: [], characters: [], similar: [] } } }))
    await page.route('**/api/v1/anime/999/episodes', route => route.fulfill({ json: { code: 0, data: [{ id: 999, episodeNo: 1,
      title: '第1集', playbackUrl: `${origin}/controlled-media.webm`, mimeType: 'video/webm' }] } }))
    await page.route('**/controlled-media.webm', async route => {
      await new Promise(resolve => setTimeout(resolve, 50))
      return route.fulfill({ contentType: 'video/webm', body: Buffer.from(bytes) })
    })
    for (let sample = 0; sample < 20; sample++) {
      const started = performance.now()
      try {
        await page.goto(`${origin}/anime/999`, { waitUntil: 'domcontentloaded' })
        const video = page.locator('video')
        await video.evaluate(element => new Promise((resolve, reject) => {
          element.muted = true
          // 普通直链只预加载元数据，发起播放后浏览器才保证拉取画面。
          const timer = setTimeout(() => {
            element.cancelVideoFrameCallback(frame)
            reject(new Error('播放后 5 秒内未提交首帧'))
          }, 5000)
          const frame = element.requestVideoFrameCallback(() => {
            clearTimeout(timer)
            resolve()
          })
          element.play().catch(error => {
            clearTimeout(timer)
            element.cancelVideoFrameCallback(frame)
            reject(error)
          })
        }), undefined, { timeout: 5000 })
        const firstFrameMs = performance.now() - started
        await page.waitForFunction(() => {
          const video = document.querySelector('video')
          return video && video.readyState >= 2 && video.currentTime > 0
        }, null, { timeout: 5000 })
        assert.equal(await video.evaluate(element => element.error), null)
        startup.push(firstFrameMs)
      } catch (error) { failures.push({ phase: 'startup', sample, error: error.message }); throw error }
    }
    assert.ok(percentile(cold, 0.95) <= 3000, '受控冷搜索 P95 超过3秒')
    assert.ok(percentile(warm, 0.95) <= 3000, '缓存搜索 P95 超过3秒')
    assert.ok(percentile(startup, 0.95) <= 5000, '受控首帧 P95 超过5秒')
  } finally {
    await browser.close()
    const report = { environment: '本机 Chromium、隔离接口延迟100毫秒、媒体延迟50毫秒、本地生成WebM；不是外站或开源客户端并排结果',
      samples: { cold, warm, startup }, summary: Object.fromEntries([['cold', cold], ['warm', warm], ['startup', startup]].map(([phase, times]) =>
        [phase, { count: times.length, medianMs: times.length ? percentile(times, 0.5) : null, p95Ms: times.length ? percentile(times, 0.95) : null }])), failures }
    const target = path.resolve(__dirname, '../sanye_deploy/.local/experience-review/optimization-budgets.json')
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, JSON.stringify(report, null, 2))
    console.log(JSON.stringify(report.summary))
  }
})
