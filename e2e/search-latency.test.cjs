const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

test('完整搜索先返回空结果时继续等待优先来源，重复提交不重启请求', { timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  let releasePreferred
  const preferredGate = new Promise(resolve => { releasePreferred = resolve })
  try {
    const page = await browser.newPage()
    let requests = 0
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      if (!url.pathname.endsWith('/search/external')) return route.fulfill({ json: { code: 0, data: [] } })
      requests++
      if (!url.searchParams.has('preferredOnly')) return route.fulfill({ json: { code: 0, data: [] } })
      await preferredGate
      return route.fulfill({ json: { code: 0, data: [{ title: '迟到的优先候选', sourceUrl: 'https://example.org/priority/show' }] } })
    })
    const complete = page.waitForResponse(response => response.url().includes('/search/external?')
      && !new URL(response.url()).searchParams.has('preferredOnly'))
    await page.goto(`${process.env.BASE ?? 'http://127.0.0.1:4173'}/search?keyword=优先来源待定`)
    await complete
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(entry =>
      entry.name.includes('/search/external?') && !new URL(entry.name).searchParams.has('preferredOnly')))
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await page.locator('.search-results').getAttribute('aria-busy'), 'true', '优先来源尚未返回，页面应继续显示搜索中')
    assert.equal(await page.getByRole('heading', { name: '没有找到匹配作品' }).count(), 0)
    await page.locator('.large-search').getByRole('button', { name: '搜索', exact: true }).click()
    releasePreferred()
    await page.getByText('迟到的优先候选', { exact: true }).waitFor()
    assert.equal(requests, 2)
    assert.equal(await page.locator('.search-results').getAttribute('aria-busy'), 'false')
  } finally {
    releasePreferred()
    await browser.close()
  }
})

test('fast complete results render before preferred results; repeat search reuses successful results', { timeout: 20000 }, async () => {
  const browser = await chromium.launch()
  let releasePreferred
  const preferredGate = new Promise(resolve => { releasePreferred = resolve })
  try {
    const page = await browser.newPage()
    let requests = 0
    let preferredFinished = false
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      if (url.pathname.endsWith('/search/external')) {
        requests++
        const preferred = url.searchParams.has('preferredOnly')
        if (preferred) await preferredGate
        await route.fulfill({ json: { code: 0, data: [{
          title: preferred ? '优先候选' : '完整候选',
          sourceUrl: 'https://www.yhdmtv.cc/p/123/', type: '电视动画',
        }] } })
        if (preferred) preferredFinished = true
        return
      }
      await route.fulfill({ json: { code: 0, data: { items: [], page: 1, size: 20, total: 0, totalPages: 0 } } })
    })
    await page.goto(`${process.env.BASE ?? 'http://127.0.0.1:4173'}/search?keyword=速度测试`)
    await page.getByText('完整候选', { exact: true }).waitFor({ timeout: 3000 })
    assert.equal(preferredFinished, false, 'complete results must render while preferred request is still pending')
    assert.equal(await page.getByText('高相关结果已显示，正在补充原词结果').count(), 0)
    const preferredResponse = page.waitForResponse(response => response.url().includes('preferredOnly=true'))
    releasePreferred()
    await preferredResponse
    await page.waitForLoadState('networkidle')
    assert.equal(await page.getByText('完整候选', { exact: true }).count(), 1)
    assert.equal(await page.getByText('优先候选', { exact: true }).count(), 0)
    assert.equal(requests, 2)
    await page.locator('.large-search').getByRole('button', { name: '搜索', exact: true }).click()
    await page.waitForLoadState('networkidle')
    assert.equal(await page.getByText('完整候选', { exact: true }).count(), 1)
    assert.equal(requests, 2, 'repeated search must not fetch external results again within the TTL')
  } finally {
    releasePreferred()
    await browser.close()
  }
})

test('搜索结果空闲预热外部详情，点击观看复用同一请求', { timeout: 20000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    let previewRequests = 0
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      if (url.pathname.endsWith('/search/external')) {
        return route.fulfill({ json: { code: 0, data: [{
          title: '后台预热测试作品',
          sourceUrl: 'https://www.yhdmtv.cc/p/9911/153/0',
          type: '电视动画',
        }] } })
      }
      if (url.pathname.endsWith('/anime/external-preview')) {
        previewRequests++
        return route.fulfill({ json: { code: 0, data: {
          title: '后台预热测试作品',
          originalTitle: '',
          type: '电视动画',
          tags: [],
          sourceUrl: 'https://www.yhdmtv.cc/p/9911/153/0',
          episodes: [{
            id: 'ep1',
            title: '第 1 集',
            playbackUrl: 'https://media.example.test/background.m3u8',
            mimeType: 'application/vnd.apple.mpegurl',
          }],
        } } })
      }
      return route.fulfill({ json: { code: 0, data: { items: [], page: 1, size: 20, total: 0, totalPages: 0 } } })
    })
    await page.route('https://media.example.test/**', route => route.fulfill({
      contentType: 'application/vnd.apple.mpegurl',
      body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:5\n#EXT-X-ENDLIST\n',
    }))

    const previewResponse = page.waitForResponse(response => response.url().includes('/anime/external-preview'), { timeout: 4000 })
    await page.goto(`${process.env.BASE ?? 'http://127.0.0.1:4173'}/search?keyword=${encodeURIComponent('后台预热测试作品')}`)
    await page.getByText('后台预热测试作品', { exact: true }).waitFor()
    await previewResponse
    assert.equal(previewRequests, 1)

    await page.getByRole('link', { name: '直接观看', exact: true }).click()
    await page.waitForURL(url => url.pathname === '/watch/external')
    await page.waitForTimeout(250)
    assert.equal(previewRequests, 1, '详情页必须复用后台预热请求或缓存')
  } finally {
    await browser.close()
  }
})

test('成功搜索结果在页面重载后复用两分钟本地缓存', { timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    let requests = 0
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      if (!url.pathname.endsWith('/search/external')) {
        return route.fulfill({ json: { code: 0, data: { items: [], page: 1, size: 20, total: 0, totalPages: 0 } } })
      }
      requests++
      return route.fulfill({ json: { code: 0, data: [{
        title: '持久缓存测试作品',
        sourceUrl: 'https://www.yhdmtv.cc/p/8822/153/0',
        type: '电视动画',
      }] } })
    })
    const url = `${process.env.BASE ?? 'http://127.0.0.1:4173'}/search?keyword=${encodeURIComponent('持久缓存测试作品')}`
    await page.goto(url)
    await page.getByText('持久缓存测试作品', { exact: true }).waitFor()
    await page.waitForTimeout(100)
    const firstLoadRequests = requests
    assert.equal(firstLoadRequests, 2)

    await page.reload()
    await page.getByText('持久缓存测试作品', { exact: true }).waitFor()
    await page.waitForTimeout(150)
    assert.equal(requests, firstLoadRequests, '页面重载后两分钟缓存内不得再次请求外部搜索')
  } finally {
    await browser.close()
  }
})
