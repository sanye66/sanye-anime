const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5190'

test('键盘连续提交保留搜索框焦点，旧关键词结果不会覆盖新结果', { timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  let releaseOld
  const oldGate = new Promise(resolve => { releaseOld = resolve })
  let markOldStarted
  const oldStarted = new Promise(resolve => { markOldStarted = resolve })
  try {
    const page = await browser.newPage()
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      if (!url.pathname.endsWith('/search/external')) return route.fulfill({ json: { code: 0, data: [] } })
      const old = url.searchParams.get('keyword') === '旧关键词'
      if (old) {
        markOldStarted(route.request())
        await oldGate
      }
      await route.fulfill({ json: { code: 0, data: [{
        title: old ? '过期候选' : '最新候选', sourceUrl: old ? 'https://example.org/anime/old' : 'https://example.org/anime/new',
      }] } })
    })
    await page.goto(`${origin}/search`)
    const search = page.getByRole('textbox', { name: '搜索作品', exact: true })
    await search.fill('旧关键词')
    await page.keyboard.press('Enter')
    const oldRequest = await oldStarted
    const aborted = page.waitForEvent('requestfailed', { predicate: request => request === oldRequest, timeout: 6000 })
    assert.equal(await search.evaluate(node => node === document.activeElement), true, '提交后应保留当前搜索框的键盘焦点')

    await page.keyboard.press('Control+a')
    await page.keyboard.insertText('新关键词')
    await page.keyboard.press('Enter')
    await page.getByText('最新候选', { exact: true }).waitFor()
    assert.match((await aborted).failure()?.errorText || '', /ERR_ABORTED/)
    releaseOld()
    assert.equal(await page.getByText('过期候选', { exact: true }).count(), 0)
    assert.equal(await search.inputValue(), '新关键词')
  } finally {
    releaseOld()
    await browser.close()
  }
})

test('来源身份失效时显示重新选择入口，个人页可选择具体站点恢复搜索', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.addInitScript(() => {
      if (localStorage.getItem('source-invalid-seeded')) return
      localStorage.setItem('source-invalid-seeded', '1')
      const url = 'https://example.org/sub.json'
      const content = JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [{ factoryId: 'web-selector', version: 2,
        arguments: { name: '恢复站点', searchConfig: { searchUrl: 'https://recover.example.org/search?wd={keyword}' } } }] } })
      localStorage.setItem('sanye:subscriptions:v1', JSON.stringify({ active: url, activeSourceIndex: -1, sourceSelectionRequired: true,
        items: [{ url, name: '恢复订阅', content, updatedAt: Date.now() }] }))
    })
    await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: route.request().url().endsWith('/subscription/search')
      ? [{ title: '恢复搜索结果', sourceUrl: 'https://recover.example.org/show' }] : { items: [], total: 0 } } }))
    await page.goto(`${origin}/search?keyword=恢复搜索结果`)
    await page.getByRole('heading', { name: '请重新选择来源', exact: true }).waitFor()
    await page.getByRole('link', { name: '选择来源', exact: true }).click()
    const manager = page.getByRole('region', { name: '来源订阅' })
    await manager.getByRole('button', { name: /来源订阅/ }).click()
    assert.equal(await manager.getByRole('button', { name: '已选择', exact: true }).count(), 0)
    await manager.getByRole('button', { name: '恢复站点', exact: true }).click()
    await page.goto(`${origin}/search?keyword=恢复搜索结果`)
    await page.getByRole('link', { name: '直接观看', exact: true }).waitFor()
  } finally { await browser.close() }
})

async function installSubscription(page) {
  await page.addInitScript(() => {
    const url = 'https://example.org/search-regression.json'
    const content = JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [{ factoryId: 'web-selector', version: 2, arguments: { name: '搜索回归来源' } }] } })
    localStorage.setItem('sanye:subscriptions:v1', JSON.stringify({ active: url, activeSourceIndex: 0, items: [{ url, name: '搜索回归订阅', content, updatedAt: Date.now() }] }))
  })
}

test('完整搜索为空时保留优先来源与筛选状态', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      let data = []
      if (url.pathname.endsWith('/search/external')) {
        if (url.searchParams.get('preferredOnly') === 'true') {
          data = [{ title: '测试作品', sourceUrl: 'https://example.com/anime', type: '电视动画' }]
        } else {
          await new Promise(resolve => setTimeout(resolve, 300))
        }
      }
      await route.fulfill({ json: { code: 0, data } })
    })
    await page.goto(`${origin}/search?keyword=测试作品`)
    await page.getByRole('link', { name: '直接观看' }).waitFor()
    await page.waitForFunction(() => !document.querySelector('[role="status"]'))
    assert.equal(await page.getByRole('link', { name: '直接观看' }).count(), 1)
    assert.equal(await page.getByText('没有找到匹配作品').count(), 0)
    assert.equal(await page.getByRole('button', { name: '全部', exact: true }).getAttribute('aria-pressed'), 'true')
  } finally {
    await browser.close()
  }
})

test('完整搜索失败时保留已经显示的优先来源', async () => {
  const browser = await chromium.launch()
  let releaseComplete
  const completeGate = new Promise(resolve => { releaseComplete = resolve })
  try {
    const page = await browser.newPage()
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      if (url.pathname.endsWith('/search/external')) {
        if (url.searchParams.get('preferredOnly') === 'true') {
          return route.fulfill({ json: { code: 0, data: [{ title: '优先来源保留测试', sourceUrl: 'https://example.org/anime/partial', type: '电视动画' }] } })
        }
        await completeGate
        return route.fulfill({ status: 500, json: { code: 500, message: '完整搜索失败' } })
      }
      return route.fulfill({ json: { code: 0, data: [] } })
    })
    await page.goto(`${origin}/search?keyword=优先来源保留测试`)
    await page.getByText('优先来源保留测试', { exact: true }).waitFor()
    const completeResponse = page.waitForResponse(response => response.url().includes('/search/external') && response.status() === 500)
    releaseComplete()
    await completeResponse
    await page.waitForFunction(() => !document.querySelector('.search-results [role="status"]'))
    assert.equal(await page.getByRole('link', { name: '直接观看' }).count(), 1)
    assert.equal(await page.getByRole('heading', { name: '搜索失败', exact: true }).count(), 0)
    assert.equal(await page.getByRole('heading', { name: '没有找到匹配作品', exact: true }).count(), 0)
  } finally {
    releaseComplete()
    await browser.close()
  }
})

test('完整搜索替换当前焦点所在的优先结果时，键盘可以继续浏览新结果', { timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  let releaseComplete
  const completeGate = new Promise(resolve => { releaseComplete = resolve })
  try {
    const page = await browser.newPage()
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      if (!url.pathname.endsWith('/search/external')) return route.fulfill({ json: { code: 0, data: [] } })
      const preferred = url.searchParams.has('preferredOnly')
      if (!preferred) await completeGate
      return route.fulfill({ json: { code: 0, data: [{
        title: preferred ? '优先键盘候选' : '完整键盘候选',
        sourceUrl: preferred ? 'https://example.org/anime/priority' : 'https://example.org/anime/complete',
        type: '电视动画',
      }] } })
    })
    await page.goto(`${origin}/search?keyword=焦点替换验收`)
    const oldResult = page.locator('.external-result-row').filter({ hasText: '优先键盘候选' })
    await oldResult.getByRole('link', { name: '直接观看' }).focus()
    releaseComplete()
    const newResult = page.locator('.external-result-row').filter({ hasText: '完整键盘候选' })
    await newResult.waitFor()
    assert.equal(await page.locator('.search-results').evaluate(node => node === document.activeElement), true)
    await page.keyboard.press('Tab')
    assert.equal(await newResult.getByRole('link', { name: '直接观看' }).evaluate(node => node === document.activeElement), true)
  } finally {
    releaseComplete()
    await browser.close()
  }
})

test('订阅搜索的 HTTP 500 显示失败，重试后恢复结果', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await installSubscription(page)
    let requests = 0
    await page.route('**/api/v1/**', async route => {
      if (new URL(route.request().url()).pathname.endsWith('/subscription/search')) {
        requests++
        if (requests === 1) return route.fulfill({ status: 500, json: { code: 500, message: '来源暂不可用' } })
        return route.fulfill({ json: { code: 0, data: [{ title: '订阅恢复测试', sourceUrl: 'https://example.org/anime/retry' }] } })
      }
      return route.fulfill({ json: { code: 0, data: [] } })
    })
    await page.goto(`${origin}/search?keyword=订阅恢复测试`)
    await page.getByRole('heading', { name: '搜索失败', exact: true }).waitFor()
    assert.equal(await page.getByRole('heading', { name: '没有找到匹配作品', exact: true }).count(), 0)
    assert.equal(requests, 1)
    await page.getByRole('button', { name: '重试', exact: true }).click()
    await page.getByText('订阅恢复测试', { exact: true }).waitFor()
    assert.equal(requests, 2)
    assert.equal(await page.getByRole('heading', { name: '搜索失败', exact: true }).count(), 0)
    assert.equal(await page.getByRole('link', { name: '直接观看' }).count(), 1)
  } finally {
    await browser.close()
  }
})

test('订阅模式隐藏不支持的分类，旧分类链接不筛掉随包线路', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await installSubscription(page)
    let requests = 0
    let requestBody
    await page.route('**/api/v1/**', async route => {
      if (new URL(route.request().url()).pathname.endsWith('/subscription/search')) {
        requests++
        requestBody = route.request().postDataJSON()
        return route.fulfill({ json: { code: 0, data: [{ title: '你的名字来源', sourceUrl: 'https://example.org/anime/category' }] } })
      }
      return route.fulfill({ json: { code: 0, data: [] } })
    })
    await page.goto(`${origin}/search?keyword=你的名字&type=电视动画`)
    await page.getByRole('link', { name: '直接观看' }).waitFor()
    assert.equal(await page.locator('.filter-row').count(), 0)
    assert.equal(await page.getByRole('link', { name: '站内观看 你的名字', exact: true }).count(), 1)
    assert.equal(requestBody.keyword, '你的名字')
    assert.equal(requestBody.type, undefined)
    assert.equal(requests, 1)
    await page.getByRole('textbox', { name: '搜索作品', exact: true }).fill('分类参数清理测试')
    await page.locator('.large-search').getByRole('button', { name: '搜索', exact: true }).click()
    await page.waitForURL(url => url.searchParams.get('keyword') === '分类参数清理测试')
    assert.equal(new URL(page.url()).searchParams.has('type'), false)
  } finally {
    await browser.close()
  }
})
