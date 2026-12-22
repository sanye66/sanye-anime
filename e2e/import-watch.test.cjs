const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

test('外部搜索只提交审核申请，反馈失败时不直接导入', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    let attempts = 0
    let directImports = 0
    const sourceUrl = 'https://yhdmtv.cc/p/74487/153/0'
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url())
      let data = { items: [], totalPages: 0 }
      if (url.pathname.endsWith('/search/external')) data = [{ title: '导入测试', sourceUrl, type: '电影' }]
      if (url.pathname.endsWith('/anime/import-url')) directImports++
      if (url.pathname.endsWith('/feedback')) {
        attempts++
        const request = route.request().postDataJSON()
        assert.equal(request.type, '作品导入申请')
        assert.equal(request.content, `申请导入：${sourceUrl}`)
        if (attempts === 1) return route.fulfill({ status: 503, json: { code: 5002, message: '反馈暂不可用' } })
        data = { id: 1 }
      }
      await route.fulfill({ json: { code: 0, data } })
    })
    const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5188'
    await page.goto(`${origin}/search?keyword=导入测试`)
    await page.getByRole('link', { name: '申请导入', exact: true }).first().click()
    assert.equal(await page.locator('input[type=url]').inputValue(), sourceUrl)
    const button = page.getByRole('button', { name: '提交申请', exact: true })
    await button.click()
    await page.getByRole('alert').filter({ hasText: '作品未导入' }).waitFor()
    assert.equal(await button.isEnabled(), true)
    await button.click()
    await page.getByRole('heading', { name: '导入申请已提交。' }).waitFor()
    assert.equal(attempts, 2)
    assert.equal(directImports, 0)
  } finally { await browser.close() }
})
