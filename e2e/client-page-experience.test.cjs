const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs/promises')
const path = require('node:path')
const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5190'
const output = path.resolve(__dirname, '../sanye_deploy/.local/client-page-experience')
const card = { id: 133, title: '无职转生 · 第一季', type: '电视动画', status: '已完结', year: 2021, tags: [], updateText: '已完结' }

test('退出请求等待期间立即提示并防止重复提交，连接失败后仍退出本地账户', { timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  let finishLogout
  const responseGate = new Promise(resolve => { finishLogout = resolve })
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 } })
    let logoutRequests = 0
    await page.addInitScript(() => {
      localStorage.setItem('sanye_access_token', 'fixture-access')
      localStorage.setItem('sanye_refresh_token', 'fixture-refresh')
    })
    await page.route('**/api/v1/**', async route => {
      if (new URL(route.request().url()).pathname.endsWith('/cas/logout')) {
        logoutRequests++
        await responseGate
        await route.abort('connectionfailed')
        return
      }
      await route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } })
    })
    await page.goto(`${origin}/mine`)
    await page.getByRole('button', { name: '退出登录' }).click()
    const logout = page.getByRole('button', { name: '正在退出…' })
    assert.equal(await logout.innerText(), '正在退出…')
    assert.equal(await logout.isDisabled(), true)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
    await logout.evaluate(button => button.click())
    finishLogout()
    await page.getByRole('button', { name: '登录账号' }).waitFor()
    assert.equal(logoutRequests, 1)
    assert.equal(await page.evaluate(() => localStorage.getItem('sanye_access_token')), null)
  } finally {
    finishLogout()
    await browser.close()
  }
})

test('作品浏览记录支持单条删除和确认清空，删除失败时保留记录', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    let history = [127, 133].map(id => ({ anime: { ...card, id }, lastViewAt: '2026-12-15T08:00:00Z' }))
    let failedOnce = false
    const deletions = []
    const favorite = { anime: card, createdAt: '2026-12-15T08:00:00Z' }
    const progress = {
      animeId: 133, episodeId: 1, episodeTitle: '第一集', positionSeconds: 60, durationSeconds: 1200,
      completed: false, updatedAt: '2026-12-15T08:00:00Z',
    }
    await page.route('**/api/v1/**', route => {
      const request = route.request()
      const pathname = new URL(request.url()).pathname
      const success = data => route.fulfill({ json: { code: 0, data } })
      if (request.method() === 'DELETE') {
        deletions.push(pathname)
        if (!failedOnce) {
          failedOnce = true
          return route.fulfill({ status: 503, json: { code: 5002, message: '暂不可用' } })
        }
        if (pathname.endsWith('/history/127')) history = history.filter(item => item.anime.id !== 127)
        if (pathname.endsWith('/history')) history = []
        return success(null)
      }
      if (pathname.endsWith('/history')) return success({ items: history, total: history.length })
      if (pathname.endsWith('/favorites')) return success({ items: [favorite], total: 1 })
      if (pathname.endsWith('/continue-watching')) return success([progress])
      return success(null)
    })
    await page.goto(origin + '/mine')
    const panel = page.getByRole('region', { name: '作品浏览记录' })
    const remove = panel.getByRole('button', { name: '删除《你的名字》的浏览记录' })
    const clear = panel.getByRole('button', { name: '清空浏览记录' })
    await remove.focus()
    await page.keyboard.press('Enter')
    await page.getByText('浏览记录删除失败，请重试。', { exact: true }).waitFor()
    assert.equal(await remove.isVisible(), true)
    assert.equal(await remove.evaluate(node => node === document.activeElement), true, '删除失败后仍可用键盘重试')
    await page.keyboard.press('Enter')
    await remove.waitFor({ state: 'hidden' })
    const remaining = panel.getByRole('button', { name: /无职转生.*的浏览记录/ })
    await remaining.waitFor()
    assert.equal(await remaining.evaluate(node => node === document.activeElement), true, '删除后焦点移动到相邻记录')

    await clear.focus()
    await page.keyboard.down('Enter')
    const confirm = page.getByRole('dialog', { name: '清空浏览记录？' })
    try {
      await confirm.waitFor({ timeout: 2500 })
      const cancel = confirm.getByRole('button', { name: '取消', exact: true })
      assert.equal(await cancel.evaluate(node => node === document.activeElement), true)
      await page.setViewportSize({ width: 320, height: 640 })
      await fs.mkdir(output, { recursive: true })
      for (const theme of ['dark', 'light']) {
        await page.evaluate(theme => { document.documentElement.dataset.sanyeTheme = theme }, theme)
        assert.ok(await confirm.evaluate(node => {
          const box = node.getBoundingClientRect()
          return box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth
        }))
        await confirm.screenshot({ path: path.join(output, `history-confirmation-${theme}.png`) })
      }
      await page.keyboard.press('Tab')
      const approve = confirm.getByRole('button', { name: '确认清空', exact: true })
      assert.equal(await approve.evaluate(node => node === document.activeElement), true)
      await page.keyboard.down('Enter')
      assert.equal(await confirm.isVisible(), true, '长按 Enter 不得确认清空')
    } finally {
      await page.keyboard.up('Enter')
    }
    await page.keyboard.press('Escape')
    await confirm.waitFor({ state: 'hidden' })
    assert.equal(await clear.evaluate(node => node === document.activeElement), true)
    assert.equal(deletions.length, 2)
    await clear.click()
    await confirm.getByRole('button', { name: '确认清空', exact: true }).click()
    await page.getByText('已清空作品浏览记录。', { exact: true }).waitFor()
    await clear.waitFor({ state: 'hidden' })
    assert.equal(await panel.getByRole('heading', { name: '观看历史' }).evaluate(node => node === document.activeElement), true)
    assert.equal(await panel.getByRole('link', { name: /无职转生/ }).count(), 0)
    await page.locator('.mine-continue-card').waitFor()
    await page.locator('.mine-library-panel').filter({ has: page.getByRole('heading', { name: '收藏', exact: true }) })
      .getByRole('link', { name: /无职转生/ }).waitFor()
    assert.deepEqual(deletions, ['/api/v1/users/me/history/127', '/api/v1/users/me/history/127', '/api/v1/users/me/history'])
  } finally {
    await browser.close()
  }
})

test('AI 慢会话读取期间禁止切换、新建和发送，完成后恢复', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  let releaseMessages
  const heldMessages = new Promise(resolve => { releaseMessages = resolve })
  try {
    const page = await browser.newPage()
    await page.route('**/api/v1/**', async route => {
      const pathname = new URL(route.request().url()).pathname
      let data = { used: 0, limit: 5, anonymous: true }
      if (pathname.endsWith('/conversations')) data = { items: [{ id: 1, title: '会话一' }, { id: 2, title: '会话二' }] }
      if (pathname.endsWith('/1/messages')) { await heldMessages; data = [{ id: 10, role: 'ASSISTANT', content: '会话一已加载', status: 'DONE' }] }
      if (pathname.endsWith('/2/messages')) data = [{ id: 20, role: 'ASSISTANT', content: '会话二已加载', status: 'DONE' }]
      return route.fulfill({ json: { code: 0, data } })
    })
    await page.goto(origin + '/ai', { waitUntil: 'domcontentloaded' })
    const newChat = page.getByRole('button', { name: '新建会话', exact: true })
    await page.locator('.pending-bubble').waitFor()
    assert.equal(await newChat.isDisabled(), true)
    assert.equal(await page.getByRole('button', { name: /会话二/ }).count(), 0, '首次读取完成前不暴露可切换会话')
    assert.equal(await page.getByRole('textbox', { name: '询问 AI 助手' }).isDisabled(), true)
    releaseMessages()
    await page.getByText('会话一已加载', { exact: true }).waitFor()
    assert.equal(await newChat.isDisabled(), false)
    await page.getByRole('button', { name: /会话二/ }).click()
    await page.getByText('会话二已加载', { exact: true }).waitFor()
    assert.equal(await page.getByText('会话一已加载', { exact: true }).count(), 0)
  } finally { releaseMessages(); await browser.close() }
})

test('作品收藏即时反馈，旧作品写入失败不影响新作品', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  let finishFirstWrite
  const firstWrite = new Promise(resolve => { finishFirstWrite = resolve })
  try {
    const page = await browser.newPage()
    const writes = []
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname
      let data = []
      if (path.endsWith('/anime/127')) data = { ...card, id: 127, title: '收藏测试甲', similar: [{ ...card, id: 133, title: '收藏测试乙' }] }
      else if (path.endsWith('/anime/133')) data = { ...card, id: 133, title: '收藏测试乙' }
      if (path.includes('/favorites/')) {
        if (route.request().method() === 'GET') return route.fulfill({ json: { code: 0, data: { favorite: false } } })
        writes.push(path.split('/').at(-1))
        if (path.endsWith('/127')) await firstWrite
        else if (writes.filter(id => id === '133').length === 2) return route.fulfill({ json: { code: 0, data: null } })
        return route.fulfill({ status: 503, json: { code: 5002 } })
      }
      return route.fulfill({ json: { code: 0, data } })
    })
    await page.goto(origin + '/anime/127')
    const similar = page.getByRole('link', { name: /收藏测试乙/ })
    await similar.waitFor()
    const firstCollect = page.getByRole('button', { name: '收藏作品', exact: true })
    await firstCollect.focus()
    await page.keyboard.press('Enter')
    const pending = page.getByRole('button', { name: '已收藏', exact: true })
    await pending.waitFor()
    assert.equal(await pending.isDisabled(), true)
    assert.equal(await pending.evaluate(button => button === document.activeElement), true)
    await page.keyboard.press('Space')
    await similar.click()
    await page.waitForURL('**/anime/133')
    const collect = page.getByRole('button', { name: '收藏作品', exact: true })
    await collect.click()
    const error = page.getByRole('status').filter({ hasText: '收藏操作失败，请重试。' })
    await error.waitFor()
    assert.equal(await collect.isEnabled(), true)
    await collect.click()
    await pending.waitFor()
    await error.waitFor({ state: 'hidden' })
    const oldFailure = page.waitForResponse(response => response.url().endsWith('/favorites/127') && response.status() === 503)
    finishFirstWrite()
    await oldFailure
    await page.waitForFunction(() => {
      const button = document.querySelector('.anime-detail-actions button[aria-pressed="true"]')
      return button && button.getAttribute('aria-disabled') !== 'true'
    })
    assert.equal(await error.count(), 0)
    assert.deepEqual(writes, ['127', '133', '133'])
  } finally { finishFirstWrite(); await browser.close() }
})

test('片库空筛选可恢复，排期进入作品，AI 停止后不产生延迟回复', { timeout: 60000 }, async () => {
  const browser = await chromium.launch()
  await fs.mkdir(output, { recursive: true })
  try {
    const scenarios = [390, 1280].flatMap(width => ['light', 'dark'].map(theme => ({ width, theme })))
    for (const { width, theme } of scenarios) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url())
        if (url.pathname.includes('/ai/conversations')) return route.fulfill({ status: 503, json: { code: 5002 } })
        const items = url.searchParams.has('keyword') || url.searchParams.has('type') || url.searchParams.has('tag') ? [] : [card]
        const data = url.pathname.endsWith('/schedule/week') ? { generatedAt: '2026-10-10T12:00:00+08:00', days: [{ day: 'saturday', items: [{ animeId: 133, title: card.title, time: '21:00', state: '待播出', episode: '第 1 集', description: '新的旅程', tone: 'blue' }] }] }
          : url.pathname.endsWith('/ai/quota') ? { used: 0, limit: 5, anonymous: true }
          : { items, total: items.length, totalPages: 1 }
        return route.fulfill({ json: { code: 0, data } })
      })
      await page.addInitScript(theme => { localStorage.setItem('sanyeThemeModeV2', theme); localStorage.removeItem('sanye:schedule:watch-marks:v1') }, theme)
      await page.goto(origin + '/anime-repository?keyword=不存在&keep=1')
      await page.getByRole('heading', { name: '没有找到匹配作品' }).waitFor()
      if (width === 1280) {
        const sky = page.locator('.app-shell > .client-sky')
        assert.equal(await sky.evaluate(node => getComputedStyle(node).display), 'block')
        const meteorLayer = page.locator('.client-meteor-layer')
        if (theme === 'light') {
          assert.equal(await meteorLayer.evaluate(node => getComputedStyle(node).display), 'none',
            '亮色主题不应显示流星层')
        } else {
          assert.notEqual(await meteorLayer.evaluate(node => getComputedStyle(node).display), 'none')
          assert.equal(await meteorLayer.evaluate(node => getComputedStyle(node).zIndex), '0',
            '流星应位于页面内容层下方')
          const meteors = await page.locator('.client-meteor-layer > .client-meteor').evaluateAll(nodes => nodes.map(node => ({
            display: getComputedStyle(node).display,
            animation: getComputedStyle(node).animationName,
          })))
          assert.equal(meteors.filter(item => item.display === 'block').length, 3, '暗色主题只保留三条稀疏流星')
          assert.ok(meteors.filter(item => item.display === 'block')
            .every(item => item.animation === 'sanye-client-meteor-ambient'))
        }
      }
      await page.getByLabel('按类型筛选').selectOption('电视动画')
      await page.getByRole('button', { name: '查看全部作品', exact: true }).click()
      // 本地优先会先显示随包目录，再被接口结果替换；这里只断言片库已从空筛选恢复。
      await page.locator('.repository-card').first().waitFor()
      assert.equal(new URL(page.url()).searchParams.has('keyword'), false)
      assert.equal(new URL(page.url()).searchParams.get('keep'), '1')
      assert.equal(await page.getByLabel('按类型筛选').inputValue(), '全部类型')
      assert.equal(await page.getByRole('button', { name: '清除筛选', exact: true }).count(), 0)
      await page.getByLabel('按类型筛选').selectOption('剧场版')
      await page.getByLabel('按状态筛选').selectOption('连载中')
      await page.getByRole('heading', { name: '没有找到匹配作品' }).waitFor()
      await page.getByRole('button', { name: '清除筛选', exact: true }).click()
      await page.locator('.repository-card').first().waitFor()
      assert.equal(await page.getByLabel('按标签筛选').inputValue(), '全部标签')
      await page.screenshot({ path: path.join(output, `repository-${theme}-${width}.png`), fullPage: true })

      await page.goto(origin + '/schedule')
      await page.getByRole('tab', { name: /周六/ }).click()
      const link = page.getByRole('link', { name: '查看作品', exact: true }).and(page.locator('a[href="/anime/133"]'))
      await link.waitFor()
      assert.equal(await link.getAttribute('href'), '/anime/133')
      await page.getByRole('button', { name: '标记想看', exact: true }).click()
      assert.equal(await page.getByRole('button', { name: '已标记', exact: true }).getAttribute('aria-pressed'), 'true')
      const downloadPromise = page.waitForEvent('download')
      await page.getByRole('button', { name: /导出提醒日历/ }).click()
      const download = await downloadPromise
      assert.match(download.suggestedFilename(), /^三叶动漫提醒-\d{4}-\d{2}-\d{2}\.ics$/)
      const calendarPath = await download.path()
      const calendar = await fs.readFile(calendarPath, 'utf8')
      assert.match(calendar, /BEGIN:VCALENDAR/)
      assert.match(calendar, /TRIGGER:-PT15M/)
      await page.screenshot({ path: path.join(output, `schedule-${theme}-${width}.png`), fullPage: true })

      await page.goto(origin + '/ai')
      const input = page.getByRole('textbox', { name: '询问 AI 助手' })
      await input.fill('测试停止')
      await page.getByRole('button', { name: '发送', exact: true }).click()
      assert.equal(await page.getByRole('button', { name: '新建会话', exact: true }).isDisabled(), true)
      assert.equal(await page.locator('.conversation-item').first().isDisabled(), true)
      await page.getByRole('button', { name: '停止', exact: true }).click()
      // 等待 Vue 提交本次发送的用户消息，再统计停止后的消息数。
      await page.locator('.message-row').filter({ hasText: '测试停止' }).waitFor()
      const count = await page.locator('.message-row').count()
      await page.waitForTimeout(750)
      assert.equal(await page.locator('.message-row').count(), count, '停止后不得追加本地延迟回复')
      assert.equal(await input.isDisabled(), false)
      await input.fill('继续对话')
      await page.getByRole('button', { name: '发送', exact: true }).click()
      await page.getByText('收到！你可以多告诉我一些偏好', { exact: false }).waitFor()
      await page.screenshot({ path: path.join(output, `ai-${theme}-${width}.png`), fullPage: true })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      const shortControls = await page.locator('.repository-collect, .send-button, .spoiler-toggle, .schedule-reminder, .icon-button').evaluateAll(nodes => nodes.filter(node => node.getBoundingClientRect().height < 44).length)
      assert.equal(shortControls, 0)
      assert.deepEqual(errors, [])
      await page.close()
    }
  } finally { await browser.close() }
})
