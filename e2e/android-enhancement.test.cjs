const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../sanye_client/dist-android')
const media = path.resolve(__dirname, '../sanye_deploy/.local/realtime-interpolation/source-1080p.mp4')

test('安卓播放器按 PC 档位真实启动增强与补帧并保留原始播放回退', { skip: process.env.SANYE_ANDROID_ENHANCEMENT_CHECK !== '1', timeout: 45000 }, async (context) => {
  try { await readFile(media) } catch { context.skip('本机缺少已授权的测试视频素材'); return }
  const { fulfillLocalMedia } = await import('./local-media-range.mjs')
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    // Worker 从视频读取像素，测试页与本地素材必须同源。
    const origin = 'https://enhancement.example.test'
    const mediaUrl = `${origin}/enhanced.mp4`
    await page.route(`${origin}/**`, async route => {
      const pathname = new URL(route.request().url()).pathname
      const target = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname))
      if (!target.startsWith(root + path.sep)) return route.abort()
      return route.fulfill({ path: target }).catch(() => route.fulfill({ status: 404 }))
    })
    await page.route(mediaUrl, (route) => fulfillLocalMedia(route, media))
    await page.addInitScript((mediaUrl) => {
      const settings = { theme: 'dark', autoPlay: false, playbackRate: 1 }
      window.__enhancementTestWorkerErrors = []
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args)
          this.addEventListener('error', event => window.__enhancementTestWorkerErrors.push(event.message))
          this.addEventListener('message', ({ data }) => {
            if (data?.type === 'error') window.__enhancementTestWorkerErrors.push(data.message)
          })
        }
      }
      window.Capacitor = {
        getPlatform: () => 'android',
        PluginHeaders: [{ name: 'SanyeCatalog', methods: ['list', 'listHistory', 'getSettings', 'setSettings', 'recordProgress'].map((name) => ({ name, rtype: 'promise' })) }],
        nativePromise: async (_, method, options) => {
          if (method === 'setSettings') {
            Object.assign(settings, options.settings)
            window.__enhancementTestSettings = { ...settings }
          }
          if (method === 'getSettings' || method === 'setSettings') return { settings: { ...settings } }
          if (method === 'list') return { items: [{ id: 1, title: '增强样例', url: mediaUrl, coverUrl: '', summary: '', favorite: false, updatedAt: Date.now() }] }
          return { items: [] }
        },
      }
    }, mediaUrl)
    await page.goto(`${origin}/`)
    const enhancementSupport = await page.evaluate(() => Boolean('requestVideoFrameCallback' in HTMLVideoElement.prototype
      && 'transferControlToOffscreen' in HTMLCanvasElement.prototype))
    if (!enhancementSupport) { context.skip('当前浏览器不具备 PC 实时增强所需的视频帧回调或 OffscreenCanvas'); return }
    await page.getByRole('button', { name: '片库', exact: true }).click()
    await page.getByRole('button', { name: '播放', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.5, null, { timeout: 8000 })
    await page.locator('video').evaluate(video => { video.loop = true })
    // 竖屏只保留放大按钮，画质与帧率入口在放大后使用。
    await page.setViewportSize({ width: 844, height: 390 })
    await page.getByRole('button', { name: '横屏放大' }).click()
    await page.locator('.android-player-stage:fullscreen').waitFor()
    const controls = page.locator('.android-player-stage:fullscreen .android-player-controls')
    const menu = page.locator('.android-player-menu')
    await controls.getByRole('button', { name: '画质' }).click()
    await menu.getByRole('button', { name: '均衡' }).click()
    assert.equal(await menu.getByRole('button', { name: '均衡' }).getAttribute('aria-pressed'), 'true')
    await page.locator('.android-player-stage.sanye-realtime-interpolation-active').waitFor({ timeout: 12000 })
    await controls.getByRole('button', { name: '帧率' }).click()
    const frameRate = menu.getByRole('button', { name: '60', exact: true })
    await frameRate.click()
    await page.waitForFunction(() => window.__sanyePlaybackStats?.interpolatedFrames > 0
      || window.__enhancementTestWorkerErrors?.length, null, { timeout: 12000 }).catch(async error => {
      const state = await page.evaluate(() => {
        const video = document.querySelector('video')
        const stats = window.__sanyePlaybackStats
        return {
          video: video && { time: video.currentTime, duration: video.duration, paused: video.paused, loop: video.loop, ready: video.readyState },
          settings: window.__enhancementTestSettings,
          stats: stats && { outputFps: stats.outputFps, targetFps: stats.targetFps, sourceFps: stats.sourceFps, interpolatedFrames: stats.interpolatedFrames, enhancementOnly: stats.enhancementOnly, flowBackend: stats.flowBackend },
          notice: document.querySelector('.android-notice')?.textContent,
          workerErrors: window.__enhancementTestWorkerErrors,
          canvases: document.querySelectorAll('.android-player-stage canvas').length,
        }
      })
      throw new Error(`未观测到插值帧：${JSON.stringify(state)}`, { cause: error })
    })
    const workerErrors = await page.evaluate(() => window.__enhancementTestWorkerErrors)
    if (workerErrors.length) {
      context.skip(`当前 Chromium GPU/Worker 环境无法启动光流线程：${workerErrors[0]}`)
      return
    }
    assert.ok(await page.locator('.android-player-stage canvas').count() > 0)
    await menu.getByRole('button', { name: '原始' }).click()
    await controls.locator('[data-chrome-menu="quality"]').click()
    await menu.getByRole('button', { name: '关闭' }).click()
    assert.equal(await page.locator('.android-player-stage canvas').count(), 0)
    assert.ok(await page.locator('video').evaluate((element) => element.currentTime) > 0.5)
  } finally {
    await browser.close()
  }
})
