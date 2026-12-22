const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const path = require('node:path')
const fs = require('node:fs/promises')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5190'
const output = path.resolve(__dirname, '../sanye_deploy/.local/client-appearance')

async function assertCover(image, filename) {
  const source = await image.evaluate(async img => {
    await img.decode()
    return img.currentSrc
  })
  const url = new URL(source)
  assert.equal(url.origin, new URL(origin).origin, '随包素材应从客户端加载')
  assert.match(url.pathname, filename, '应加载对应作品的实际封面')
}

test('首页精选可在首屏切换，发现入口和随包封面可用', { timeout: 60000 }, async () => {
  const browser = await chromium.launch()
  await fs.mkdir(output, { recursive: true })
  const secondCover = /\/133(?:-[\w-]+)?\.jpg$/
  const cards = [127, 133, 136].map(id => ({ id, type: '电视动画', status: '已完结', tags: [] }))
  try {
    for (const [width, height] of [[1280, 900], [390, 740], [320, 640]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 500, reducedMotion: 'reduce' })
      await page.route('**/api/v1/**', route => {
        const pathname = new URL(route.request().url()).pathname
        const data = pathname.endsWith('/home')
          ? { sections: width === 320 ? [] : [{ key: 'recent', anime: cards }, { key: 'popular', anime: cards }] }
          : pathname.endsWith('/continue-watching') && width === 1280
            ? [{ animeId: 133, episodeId: 2, episodeTitle: '第 2 集', positionSeconds: 500, durationSeconds: 1500, completed: false }]
            : []
        return route.fulfill({ json: { code: 0, data } })
      })

      await page.goto(origin, { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => document.documentElement.dataset.sanyeTheme === 'light')
      const hero = page.getByRole('region', { name: '首页精选内容' })
      const controls = hero.getByRole('group', { name: '切换首页精选内容' })
      const first = controls.getByRole('button', { name: '你的名字', exact: true })
      const second = controls.getByRole('button', { name: '无职转生', exact: true })
      await first.waitFor()
      const bounds = await controls.boundingBox()
      assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= height, `切换控件应完整出现在 ${width}×${height} 的首屏`)
      const controlsExposed = await controls.getByRole('button').evaluateAll(buttons => buttons.every(button => {
        const { left, width, bottom } = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(left + width / 2, bottom - 2))
      }))
      assert.ok(controlsExposed, `切换控件在 ${width}×${height} 不应被固定底栏遮挡`)
      assert.equal(await first.getAttribute('aria-pressed'), 'true')
      await assertCover(hero.locator('img'), /\/client-covers\/your-name\.jpg$/)
      if (width === 1280) await assertCover(page.getByRole('region', { name: '继续观看' }).locator('img'), secondCover)
      if (width === 390) await assertCover(page.locator('.recent-section').getByRole('img', { name: '无职转生 · 第一季 动漫封面', exact: true }), secondCover)
      await page.screenshot({ path: path.join(output, `home-${width}.png`) })

      await second.click()
      await hero.getByRole('heading', { name: '无职转生', exact: true }).waitFor()
      assert.equal(await second.getAttribute('aria-pressed'), 'true')
      assert.equal(await hero.getByRole('link', { name: '查看作品详情', exact: true }).getAttribute('href'), '/anime/133')
      const detail = await hero.getByRole('link', { name: '查看作品详情', exact: true }).boundingBox()
      assert.ok(detail && detail.x >= 0 && detail.x + detail.width <= width, `详情操作在 ${width}px 不应横向裁切`)
      await assertCover(hero.locator('img'), secondCover)
      await second.press('ArrowLeft')
      await hero.getByRole('heading', { name: '你的名字', exact: true }).waitFor()

      if (width === 390) {
        const coverBounds = await hero.locator('img').boundingBox()
        const cdp = await page.context().newCDPSession(page)
        const y = Math.round(coverBounds.y + coverBounds.height / 2)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: coverBounds.x + 180, y }] })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: coverBounds.x + 70, y }] })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await hero.getByRole('heading', { name: '无职转生', exact: true }).waitFor()
        assert.equal(new URL(page.url()).pathname, '/', '横滑不应触发详情链接')
      }

      const shortcuts = page.getByRole('navigation', { name: '首页快捷入口' })
      assert.equal(await shortcuts.getByRole('link', { name: '一周排期' }).getAttribute('href'), '/schedule')
      assert.equal(await shortcuts.getByRole('link', { name: '番剧仓库' }).getAttribute('href'), '/anime-repository')
      await shortcuts.getByRole('link', { name: '热门动漫' }).click()
      await page.waitForURL('**/#home-popular')
      if (width === 320) await assertCover(page.getByRole('region', { name: '热门动漫' }).getByRole('img', { name: '无职转生 · 第一季 动漫封面', exact: true }), secondCover)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `首页在 ${width}px 不应横向溢出`)

      await page.getByRole('button', { name: '切换到暗色模式', exact: true }).click()
      await page.goto(origin, { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => document.documentElement.dataset.sanyeTheme === 'dark')
      await controls.getByRole('button', { name: '下一张精选内容' }).click()
      await assertCover(hero.locator('img'), secondCover)
      await page.screenshot({ path: path.join(output, `home-dark-${width}.png`) })
      await page.close()
    }
  } finally { await browser.close() }
})

test('light pages retain readable playback and optional detail source controls', { timeout: 60000 }, async () => {
  const browser = await chromium.launch()
  await fs.mkdir(output, { recursive: true })
  const media = await fs.readFile(path.resolve(output, '../realtime-interpolation/source-1080p.mp4'))
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      const savedProgress = []
      const progressEndpoint = '/continue-watching/987/9876'
      let currentProgress = null
      await page.addInitScript(() => localStorage.setItem('sanye:playback:preferences:v1', JSON.stringify({ frameRate: 'off', quality: 'off' })))
      const card = { id: 987, title: '你的名字', type: '剧场版', status: '已完结', tags: ['青春', '奇幻'], coverUrl: '/client-covers/your-name.jpg', summary: '跨越时空的相遇与约定。', characters: [], similar: [] }
      await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url())
        if (url.pathname.endsWith(progressEndpoint)) {
          if (route.request().method() === 'PUT') {
            const value = route.request().postDataJSON()
            savedProgress.push(value)
            currentProgress = { ...value, revision: value.revision + 1 }
          }
          return route.fulfill({ json: { code: 0, data: currentProgress } })
        }
        const data = url.pathname.endsWith('/episodes') ? [{ id: 9876, episodeNo: 3, title: '', playbackUrl: '/ui-line-a.mp4', mimeType: 'video/mp4', playbackOptions: [
          { url: '/ui-line-a.mp4', mimeType: 'video/mp4', label: '原声 A' },
          { url: '/ui-line-b.mp4', mimeType: 'video/mp4', label: '原声 B' },
        ] }] : url.pathname.endsWith('/home') ? { banners: [], sections: [{ key: 'recent', anime: [card] }, { key: 'popular', anime: [card] }], quickLinks: [] }
          : url.pathname === '/api/v1/anime/987' ? card : { items: [], total: 0, totalPages: 0 }
        return route.fulfill({ json: { code: 0, data } })
      })
      await page.route('**/ui-line-*.mp4', route => route.fulfill({ body: media, contentType: 'video/mp4' }))
      await page.goto(origin + '/anime/987')
      await page.waitForFunction(() => document.documentElement.dataset.sanyeTheme === 'light')
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
      const save = page.waitForResponse(response => response.url().endsWith(progressEndpoint) && response.request().method() === 'PUT')
      await page.locator('video').evaluate(video => { video.currentTime = 1; video.dispatchEvent(new Event('pause')) })
      await save
      assert.ok(savedProgress.some(item => item.episodeId === 9876 && item.episodeTitle === '第 3 集'), '空标题应按真实集序号保存，不得把数据库编号显示为集数')
      const sources = page.locator('details.anime-playback-sources')
      assert.equal(await sources.getAttribute('open'), null)
      // 同类线路统一显示为规范标签，重复时补序号。
      assert.equal(await sources.getByRole('button', { name: '日语原声 2', exact: true }).isVisible(), false)
      await sources.locator('summary').click()
      await sources.getByRole('button', { name: '日语原声 2', exact: true }).click()
      await page.waitForFunction(() => document.querySelector('video')?.currentSrc.includes('ui-line-b.mp4'))
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && !document.querySelector('.player-loading-overlay'))
      assert.equal(await sources.getByRole('button', { name: '日语原声 2', exact: true }).getAttribute('aria-pressed'), 'true')
      const fullscreenFits = await page.locator('.art-control-fullscreen').evaluate(control => {
        const bounds = control.closest('.anime-player-frame').getBoundingClientRect()
        const button = control.getBoundingClientRect()
        return button.left >= bounds.left && button.right <= bounds.right
      })
      assert.ok(fullscreenFits, `fullscreen control must fit at ${width}px`)
      await page.screenshot({ path: path.join(output, `detail-open-${width}.png`), fullPage: true })
      await sources.locator('summary').click()
      await page.screenshot({ path: path.join(output, `detail-${width}.png`), fullPage: true })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.close()
    }
  } finally { await browser.close() }
})
