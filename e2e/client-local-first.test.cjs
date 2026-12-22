const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs/promises')
const path = require('node:path')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5173'

test('远端接口未返回时首页和片库仍立即显示随包目录', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    // 保持请求在途，证明可见内容不是靠“连接很快失败”才出现。
    await page.route('**/api/v1/**', () => new Promise(() => {}))

    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    await page.locator('.recent-section .anime-cover-card').first().waitFor({ timeout: 3000 })
    assert.equal(await page.locator('.recent-section .feed-skeleton').count(), 0)
    assert.equal(await page.locator('.recent-section').getAttribute('aria-busy'), 'true')
    assert.equal(await page.locator('.recent-section .anime-cover-card').count(), 6)
    await page.waitForFunction(() => document.querySelector('.recent-section .anime-cover-card img')?.naturalWidth > 0)
    const covers = await page.locator('.recent-section .anime-cover-card img').evaluateAll(images => images.map(image => image.src))
    assert.ok(covers.every(source => !/\/(?:admin-profile|covers)\//.test(source)), `随包封面仍依赖后台：${covers.join(', ')}`)

    await page.goto(`${origin}/anime-repository`, { waitUntil: 'domcontentloaded' })
    await page.locator('.repository-grid .repository-card').first().waitFor({ timeout: 3000 })
    assert.equal(await page.locator('.repository-grid').getAttribute('aria-busy'), 'true')
    assert.equal(await page.getByText('正在加载番剧列表').count(), 0)
    assert.equal(await page.locator('.repository-grid .repository-card').count(), 12)
  } finally {
    await browser.close()
  }
})

test('首页重试期间保留键盘焦点与目录，连续失败可重试且恢复后焦点进入目录', { timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  let releaseRetry
  const heldRetry = new Promise(resolve => { releaseRetry = resolve })
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 } })
    let attempts = 0
    await page.route('**/api/v1/**', async route => {
      if (new URL(route.request().url()).pathname.endsWith('/home')) {
        attempts++
        if (attempts === 2) await heldRetry
        if (attempts <= 2) return route.fulfill({ status: 503, json: { code: 5002 } })
        return route.fulfill({ json: { code: 0, data: { sections: [] } } })
      }
      return route.fulfill({ json: { code: 0, data: null } })
    })
    await page.goto(origin)
    const recent = page.locator('.recent-section')
    const retry = recent.getByRole('button', { name: '重试', exact: true })
    await retry.focus()
    await page.keyboard.press('Enter')
    const pending = recent.getByRole('button', { name: '重试中…', exact: true })
    await pending.waitFor({ timeout: 2000 })
    assert.equal(await pending.getAttribute('aria-disabled'), 'true')
    assert.equal(await pending.evaluate(node => node === document.activeElement), true)
    assert.equal(await recent.locator('.anime-cover-card').count(), 6)
    const notice = recent.locator('.feed-error')
    const output = path.resolve(__dirname, '../sanye_deploy/.local/client-page-experience')
    await fs.mkdir(output, { recursive: true })
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => { document.documentElement.dataset.sanyeTheme = theme }, theme)
      assert.ok(await notice.evaluate(node => node.scrollWidth <= node.clientWidth))
      assert.ok(await pending.evaluate(node => node.getBoundingClientRect().height >= 44))
      await notice.screenshot({ path: path.join(output, `home-retry-${theme}.png`) })
    }
    await page.keyboard.press('Enter')
    releaseRetry()
    await retry.waitFor()
    assert.equal(await retry.evaluate(node => node === document.activeElement), true)
    assert.equal(attempts, 2)
    await page.keyboard.press('Enter')
    await retry.waitFor({ state: 'hidden' })
    const heading = recent.getByRole('heading', { name: '最近更新' })
    await page.waitForFunction(() => document.activeElement?.textContent === '最近更新')
    assert.equal(await heading.evaluate(node => node === document.activeElement), true)
    assert.equal(attempts, 3)
  } finally {
    releaseRetry()
    await browser.close()
  }
})

test('搜索先展示随包作品和线路，外部来源在后台补充', { timeout: 15000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/api/v1/**', () => new Promise(() => {}))

    await page.goto(`${origin}/search?keyword=${encodeURIComponent('你的名字')}`, { waitUntil: 'domcontentloaded' })
    const local = page.locator('.bundled-result-row').first()
    await local.waitFor({ timeout: 1000 })
    await local.getByText('你的名字', { exact: true }).waitFor()
    const localText = await local.textContent()
    assert.match(localText ?? '', /随包线路/)
    assert.match(localText ?? '', /2 集收录/)
    assert.equal(await local.getByRole('link', { name: /站内观看/ }).getAttribute('href'), '/anime/127')
    await page.getByRole('status').filter({ hasText: '站内线路已显示，正在补充在线来源' }).waitFor()
    assert.equal(await page.getByLabel('正在搜索').count(), 0)
  } finally {
    await browser.close()
  }
})

test('在线搜索断开后保留随包线路，重试期间仍可操作并补齐结果', { timeout: 15000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  let release
  const delayed = new Promise(resolve => { release = resolve })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    let offline = true
    let retryRequests = 0
    await page.route('**/api/v1/**', async route => {
      if (!new URL(route.request().url()).pathname.endsWith('/search/external')) {
        return route.fulfill({ json: { code: 0, data: [] } })
      }
      if (offline) return route.abort('internetdisconnected')
      retryRequests++
      await delayed
      return route.fulfill({ json: { code: 0, data: [{ title: '重新连线的候选', sourceUrl: 'https://example.org/title/1', type: '剧场版' }] } })
    })
    await page.goto(`${origin}/search?keyword=${encodeURIComponent('你的名字')}`)
    const local = page.locator('.bundled-result-row').getByRole('link', { name: /站内观看/ }).first()
    const retry = page.getByRole('button', { name: '重试在线来源' })
    await retry.waitFor()
    await local.waitFor()
    offline = false
    const requested = page.waitForRequest(request => new URL(request.url()).pathname.endsWith('/search/external'))
    await retry.click()
    await requested
    await page.getByRole('status').filter({ hasText: '站内线路已显示，正在补充在线来源' }).waitFor()
    assert.equal(await local.getAttribute('href'), '/anime/127')
    assert.ok(retryRequests > 0)
    release()
    await page.getByText('重新连线的候选', { exact: true }).waitFor()
    assert.equal(await retry.count(), 0)
    assert.equal(await local.isVisible(), true)
  } finally { release(); await browser.close() }
})

test('随包搜索统一阿拉伯数字、中文季和罗马数字季写法', { timeout: 15000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/api/v1/search/external**', route => route.fulfill({ json: { code: 0, data: [] } }))
    for (const keyword of ['无职转生3', '无职转生 第三季', '无职转生 Ⅲ']) {
      await page.goto(`${origin}/search?keyword=${encodeURIComponent(keyword)}`)
      const rows = page.locator('.bundled-result-row')
      await rows.first().waitFor({ timeout: 3000 })
      assert.equal(await rows.count(), 1, `${keyword} 应只命中第三季`)
      await page.waitForFunction(() => document.querySelector('.bundled-result-row')?.textContent?.includes('第三季'))
      assert.match(await rows.first().textContent() ?? '', /第三季/)
    }
    await page.goto(`${origin}/search?keyword=nidemingzi`)
    const romanized = page.locator('.bundled-result-row')
    await romanized.first().waitFor({ timeout: 3000 })
    assert.match(await romanized.first().textContent() ?? '', /你的名字/)
  } finally {
    await browser.close()
  }
})

test('搜索结果只优先加载首屏封面，离屏懒加载不会被超时计时器提前判坏', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 360 } })
    const hits = Array.from({ length: 20 }, (_, index) => ({
      title: `搜索结果 ${index + 1}`,
      sourceUrl: `https://source.example.test/detail/${index + 1}`,
      coverUrl: `https://img.example.test/cover-${index + 1}.jpg`,
      type: '电视动画',
    }))
    await page.route('**/api/v1/search/external?*', route => route.fulfill({ json: { code: 0, data: hits } }))
    await page.route('https://img.example.test/**', () => new Promise(() => {}))
    await page.goto(`${origin}/search?keyword=${encodeURIComponent('搜索结果')}`)

    const covers = page.locator('.search-results .search-cover')
    await covers.first().waitFor()
    assert.deepEqual(await covers.evaluateAll(images => images.slice(0, 4).map(image => image.getAttribute('loading'))),
      ['eager', 'eager', 'lazy', 'lazy'])

    const last = covers.last()
    const original = await last.getAttribute('src')
    await page.waitForTimeout(5400)
    assert.equal(await last.getAttribute('src'), original, '未进入视口的懒加载封面不能被 5 秒计时器提前替换')

    await last.scrollIntoViewIfNeeded()
    await page.waitForFunction(expected => {
      const images = [...document.querySelectorAll('.search-results .search-cover')]
      const image = images.at(-1)
      return image && image.getAttribute('src') !== expected
    }, original, { timeout: 7000 })
    assert.match(await last.getAttribute('src'), /anime-placeholder\.svg$/)
  } finally {
    await browser.close()
  }
})

test('后台详情与选集接口不可用时，PC 仍能从随包线路打开播放器', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/api/v1/**', () => new Promise(() => {}))
    await page.route(/^https:\/\/(?:[a-z0-9-]+\.)?(?:ddbbffcdn\.com|rrcdnbf6\.com|bfllvip\.com|lzcdn24\.com|lzcdn31\.com|lz-cdn16\.com)\//i,
      () => new Promise(() => {}))

    await page.goto(`${origin}/anime/127`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: '你的名字', exact: true }).waitFor({ timeout: 3000 })
    await page.locator('.detail-loading-state').waitFor({ state: 'detached', timeout: 3000 })
    await page.locator('video').waitFor({ timeout: 8000 })
    assert.equal(await page.locator('.art-video-player').count(), 1)
    assert.ok(await page.locator('.episode-button.active').count() >= 1)
  } finally {
    await browser.close()
  }
})
