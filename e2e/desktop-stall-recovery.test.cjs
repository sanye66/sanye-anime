const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../sanye_client/dist')

test('PC 单线路持续缓冲只重连一次，然后给出可操作的失败状态', { timeout: 45000 }, async () => {
  const server = createServer(async (request, response) => {
    const target = path.resolve(root, '.' + decodeURI(request.url || '/'))
    if (target !== root && !target.startsWith(root + path.sep)) { response.writeHead(403).end(); return }
    const file = target === root || !path.extname(target) ? path.join(root, 'index.html') : target
    try {
      const data = await readFile(file)
      response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html')
      response.end(data)
    } catch { response.writeHead(404).end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch()
  try {
    const openPlayer = async (viewport, alternate = false) => {
      const page = await browser.newPage({ viewport })
      await page.route('**/api/v1/**', route => {
        const data = route.request().url().includes('/episodes')
          ? [{ id: 1, episodeNo: 1, title: '正片', playbackUrl: '/single.mp4', mimeType: 'video/mp4', sourcePageUrl: '',
            playbackOptions: alternate ? [{ url: '/alternate.mp4', mimeType: 'video/mp4', label: '备用' }] : [] }]
          : { id: 127, title: '缓冲验收', type: '剧场版', tags: [], characters: [], similar: [] }
        return route.fulfill({ json: { code: 0, data } })
      })
      await page.route('**/single.mp4', () => new Promise(() => {}))
      await page.route('**/alternate.mp4', () => new Promise(() => {}))
      await page.goto(`http://127.0.0.1:${server.address().port}/anime/127`)
      await page.locator('video').waitFor()
      await page.clock.install()
      await page.locator('video').evaluate(video => {
        window.__reconnects = 0
        window.__paused = true
        video.load = () => { window.__reconnects += 1 }
        Object.defineProperty(video, 'readyState', { configurable: true, get: () => 2 })
        Object.defineProperty(video, 'paused', { configurable: true, get: () => window.__paused })
        Object.defineProperty(video, 'currentTime', { configurable: true, get: () => 1, set: () => {} })
        video.dispatchEvent(new Event('loadeddata'))
      })
      return page
    }
    const page = await openPlayer({ width: 320, height: 844 })
    await page.locator('video').evaluate(video => video.dispatchEvent(new Event('waiting')))
    await page.clock.fastForward(10500)
    assert.equal(await page.evaluate(() => window.__reconnects), 0)
    await page.locator('video').evaluate(video => {
      window.__paused = false
      video.dispatchEvent(new Event('waiting'))
    })
    await page.clock.fastForward(10500)
    await page.clock.fastForward(10500)
    await page.getByText('播放失败，请重试或打开来源页。').waitFor()
    assert.equal(await page.evaluate(() => window.__reconnects), 1)
    const reload = page.getByRole('button', { name: '重新加载' })
    assert.equal(await reload.count(), 1)
    const buttons = await page.locator('.player-error-actions :is(button, a)').evaluateAll(elements => elements.map(element => {
      const box = element.getBoundingClientRect()
      const stage = element.closest('.player-overlay').getBoundingClientRect()
      return { text: element.textContent.trim(), fits: box.width >= 44 && box.height >= 44
        && box.left >= stage.left && box.right <= stage.right && box.top >= stage.top && box.bottom <= stage.bottom }
    }))
    assert.equal(buttons[0]?.text, '重新加载')
    assert.ok(buttons.every(button => button.fits), JSON.stringify(buttons))
    await reload.focus()
    await page.keyboard.press('Enter')
    const playerFrame = page.getByRole('group', { name: '视频播放器' })
    assert.equal(await playerFrame.evaluate(frame => frame === document.activeElement && frame.matches(':focus-visible')), true)
    await page.keyboard.press('Tab')
    assert.equal(await playerFrame.evaluate(frame => {
      const focused = document.activeElement
      return focused !== frame && Boolean(focused && frame.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING)
    }), true, '可继续向后切换焦点')
    await page.close()

    const silent = await openPlayer()
    await silent.locator('video').evaluate(video => { window.__paused = false; video.dispatchEvent(new Event('playing')) })
    await silent.clock.fastForward(10500)
    await silent.clock.fastForward(10500)
    await silent.getByText('播放失败，请重试或打开来源页。').waitFor()
    assert.equal(await silent.evaluate(() => window.__reconnects), 1, '没有 waiting 事件也只能重连一次')

    const withBackup = await openPlayer({ width: 320, height: 844 }, true)
    await withBackup.locator('video').evaluate(video => {
      video.dispatchEvent(new Event('timeupdate'))
      Object.defineProperty(video, 'readyState', { configurable: true, value: 1 })
      Object.defineProperty(video, 'currentTime', { configurable: true, value: 37 })
      Object.defineProperty(video, 'seeking', { configurable: true, value: true })
      video.dispatchEvent(new Event('seeking'))
    })
    await withBackup.clock.fastForward(500)
    const overlay = withBackup.locator('.player-buffering-overlay')
    await overlay.getByRole('status').getByText('正在跳转到所选进度…').waitFor()
    const switchLine = overlay.getByRole('button', { name: '切换线路' })
    const box = await switchLine.boundingBox()
    assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= 320)
    if (process.env.SANYE_BUFFERING_SCREENSHOT) await withBackup.locator('.anime-player-frame').screenshot({ path: process.env.SANYE_BUFFERING_SCREENSHOT })
    await switchLine.focus()
    await withBackup.keyboard.press('Enter')
    const alternatives = withBackup.locator('.anime-playback-sources[open]')
    await alternatives.waitFor()
    const alternative = alternatives.locator('button[aria-pressed="false"]')
    assert.equal(await alternative.evaluate(button => button === document.activeElement), true)
    const alternateRequest = withBackup.waitForRequest('**/alternate.mp4')
    await withBackup.keyboard.press('Enter')
    await alternateRequest
    assert.equal(await alternatives.getByRole('button', { name: /备用/ }).getAttribute('aria-pressed'), 'true')
    const resumedAt = await withBackup.locator('video').evaluate(video => {
      Object.defineProperty(video, 'duration', { configurable: true, value: 120 })
      Object.defineProperty(video, 'currentTime', { configurable: true, writable: true, value: 0 })
      video.dispatchEvent(new Event('loadedmetadata'))
      return video.currentTime
    })
    assert.equal(resumedAt, 37, '换线后继续定位到用户选中的时间')
  } finally {
    await browser.close()
    await new Promise(resolve => server.close(resolve))
  }
})
