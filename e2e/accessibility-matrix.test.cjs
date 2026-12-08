const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdir } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:4173'
const capture430 = process.env.SANYE_CAPTURE_ACCESSIBILITY === '1'
const captureRoot = path.resolve(__dirname, '../sanye_deploy/.local/accessibility-matrix-430')
const card = { id: 133, title: '无职转生 · 第一季', type: '电视动画', status: '已完结', year: 2021, tags: ['奇幻'], updateText: '已完结' }

test('关键页面在 320/390/430/768/1280、亮暗主题和 200% 字体下保持可访问结构', { timeout: 180000 }, async () => {
  const browser = await chromium.launch()
  try {
    if (capture430) await mkdir(captureRoot, { recursive: true })
    for (const width of [320, 390, 430, 768, 1280]) for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        const data = path.endsWith('/schedule/week')
          ? { generatedAt: '2026-11-04T12:00:00+08:00', days: [{ day: 'wednesday', items: [{ animeId: 133, title: card.title, time: '21:00', state: '待播出', episode: '第 1 集', description: '测试', tone: 'blue' }] }] }
          : path.endsWith('/ai/quota') ? { used: 0, limit: 5, anonymous: true }
            : { items: [card], total: 1, totalPages: 1 }
        return route.fulfill({ json: { code: 0, data } })
      })
      await page.addInitScript(value => localStorage.setItem('sanyeThemeModeV2', value), theme)
      for (const [routePath, currentLabel, title] of [
        ['/', '首页', '首页'],
        ['/anime-repository', '番剧仓库', '番剧仓库'],
        ['/search?keyword=无职', '番剧仓库', '搜索结果'],
        ['/schedule', '一周排期', '一周排期'],
        ['/mine', '我的', '我的'],
      ]) {
        await page.goto(origin + routePath, { waitUntil: 'domcontentloaded' })
        await page.locator('h1#page-title').waitFor()
        assert.equal(await page.evaluate(() => document.documentElement.dataset.sanyeTheme), theme,
          `${width}px ${theme} 主题未应用`)
        assert.equal(await page.title(), `${title} · sanye_anime`, `${routePath} 路由标题错误`)
        const duplicateIds = await page.evaluate(() => {
          const ids = [...document.querySelectorAll('[id]')].map(node => node.id)
          return ids.filter((id, index) => id && ids.indexOf(id) !== index)
        })
        assert.deepEqual(duplicateIds, [], `${routePath} 存在重复 id`)
        const unnamed = await page.locator('button:visible, a[href]:visible, input:not([type="hidden"]):visible, select:visible, textarea:visible').evaluateAll(nodes => nodes.filter(node => {
          const labelled = node.getAttribute('aria-label') || node.getAttribute('aria-labelledby') || node.getAttribute('title') || node.textContent?.trim()
          return !labelled
        }).length)
        assert.equal(unnamed, 0, `${routePath} 存在无可访问名称交互控件`)
        const missingImageAlt = await page.locator('img:visible').evaluateAll(nodes => nodes.filter(node => !node.hasAttribute('alt')).length)
        assert.equal(missingImageAlt, 0, `${routePath} 存在缺少 alt 的图片`)
        const current = page.locator('[aria-current="page"]')
        assert.equal(await current.count(), 1, `${routePath} 应恰有一个当前导航项`)
        assert.equal(await current.getAttribute('aria-label'), currentLabel, `${routePath} 当前导航项归属错误`)
        if (capture430 && width === 430) {
          const name = `${theme}-${title}.png`
          await page.screenshot({ path: path.join(captureRoot, name), fullPage: true })
        }
        await page.addStyleTag({ content: 'html{font-size:200% !important}' })
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
          `${routePath} 在 ${width}px、${theme} 主题、200% 字体下出现横向溢出`)
      }
      await page.goto(origin + '/', { waitUntil: 'domcontentloaded' })
      await page.locator('.app-shell').waitFor()
      await page.keyboard.press('Tab')
      assert.equal(await page.getByRole('link', { name: '跳到主要内容' }).evaluate(node => node === document.activeElement), true)
      await page.evaluate(() => {
        const dialog = document.createElement('dialog')
        dialog.setAttribute('open', '')
        const title = document.createElement('h2')
        title.id = 'focus-dialog-title'
        title.textContent = '焦点测试'
        dialog.setAttribute('aria-labelledby', title.id)
        dialog.innerHTML = '<button>第一项</button><button>最后一项</button>'
        dialog.prepend(title)
        document.body.append(dialog)
        dialog.querySelector('button').focus()
      })
      assert.equal(await page.getByRole('dialog', { name: '焦点测试' }).count(), 1)
      await page.keyboard.press('Shift+Tab')
      assert.equal(await page.getByRole('button', { name: '最后一项' }).evaluate(node => node === document.activeElement), true)
      await page.keyboard.press('Tab')
      assert.equal(await page.getByRole('button', { name: '第一项' }).evaluate(node => node === document.activeElement), true)
      await page.locator('dialog[open]').evaluate(dialog => dialog.close())
      const alternate = theme === 'dark' ? 'light' : 'dark'
      await page.getByRole('button', { name: theme === 'dark' ? '切换到亮色模式' : '切换到暗色模式' }).click()
      assert.equal(await page.evaluate(() => document.documentElement.dataset.sanyeTheme), alternate)
      await page.getByRole('button', { name: alternate === 'dark' ? '切换到亮色模式' : '切换到暗色模式' }).click()
      assert.equal(await page.evaluate(() => document.documentElement.dataset.sanyeTheme), theme)
      await page.close()
    }
  } finally { await browser.close() }
})
