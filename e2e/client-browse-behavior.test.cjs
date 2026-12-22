const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs/promises')
const path = require('node:path')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5188'
const desktop = process.env.SANYE_DESKTOP_MODE === 'true'
const card = { id: 127, title: '你的名字', type: '剧场版', year: 2016, status: '已完结', updateText: '已完结', tags: [], coverUrl: '/client-covers/your-name.jpg' }
const success = data => ({ code: 0, data })

async function captureRetryLayout(page, button, label) {
  const notice = button.locator('..')
  const output = path.resolve(__dirname, '../sanye_deploy/.local/client-page-experience')
  await fs.mkdir(output, { recursive: true })
  for (const theme of ['dark', 'light']) {
    await page.evaluate(theme => { document.documentElement.dataset.sanyeTheme = theme }, theme)
    assert.ok(await notice.evaluate(node => node.scrollWidth <= node.clientWidth))
    await notice.screenshot({ path: path.join(output, `${label}-retry-${theme}.png`) })
  }
}

test('Windows 首页按作品即时反馈，失败回滚且旧收藏列表不覆盖新写入', { skip: !desktop, timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  let releaseList, releaseWrite
  const listGate = new Promise(resolve => { releaseList = resolve })
  const writeGate = new Promise(resolve => { releaseWrite = resolve })
  try {
    const page = await browser.newPage()
    const writes = []
    await page.route('**/api/v1/**', async route => {
      const pathname = new URL(route.request().url()).pathname
      if (pathname.endsWith('/favorites')) {
        await listGate
        return route.fulfill({ json: success({ items: [], total: 0, totalPages: 0 }) })
      }
      const id = pathname.match(/\/favorites\/(\d+)$/)?.[1]
      if (id) {
        writes.push(id)
        if (id === '127' && writes.filter(value => value === id).length === 1) {
          await writeGate
          return route.fulfill({ status: 503, json: { code: 5002 } })
        }
      }
      return route.fulfill({ json: success(pathname.endsWith('/home') ? { sections: [] } : []) })
    })
    await page.goto(origin)
    const button = id => page.locator('.recent-section .anime-cover-card')
      .filter({ has: page.locator(`a[href="/anime/${id}"]`) }).locator('.cover-collect')
    const first = button(127), second = button(133)
    await first.focus()
    await page.keyboard.press('Enter')
    assert.equal(await first.getAttribute('aria-pressed'), 'true')
    assert.equal(await first.isDisabled(), true)
    assert.equal(await first.evaluate(button => button === document.activeElement), true)
    await page.keyboard.press('Space')
    const secondResponse = page.waitForResponse(response => response.url().endsWith('/favorites/133'))
    await second.click()
    await secondResponse
    const listResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/favorites'))
    releaseList()
    await listResponse
    releaseWrite()
    await page.getByRole('alert').filter({ hasText: '收藏操作失败' }).waitFor()
    assert.equal(await first.getAttribute('aria-pressed'), 'false')
    assert.equal(await second.getAttribute('aria-pressed'), 'true')
    await first.click()
    await page.waitForFunction(() => [...document.querySelectorAll('.recent-section .cover-collect[aria-pressed="true"]')]
      .filter(button => button.getAttribute('aria-disabled') !== 'true').length >= 2)
    assert.deepEqual(writes, ['127', '133', '127'])
  } finally { releaseList(); releaseWrite(); await browser.close() }
})

test('weekly schedule uses server empty days and retries an unavailable response', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  let releaseRetry
  const pendingResponse = new Promise(resolve => { releaseRetry = resolve })
  try {
    const page = await browser.newPage()
    let fail = false
    const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map(day => ({
      day, label: day, items: day === 'thursday' ? [{ animeId: 127, title: '你的名字', time: '20:00', episode: '正片', description: '测试排期', state: '待播出', tone: 'blue' }] : [],
    }))
    let retryCalls = 0
    let hold = false
    await page.route('**/api/v1/schedule/week', async route => {
      if (hold) { retryCalls++; await pendingResponse }
      return fail
        ? route.fulfill({ status: 503, json: { code: 5002, message: '不可用' } })
        : route.fulfill({ json: success({ generatedAt: '2026-09-17', days, total: 1 }) })
    })
    await page.goto(`${origin}/schedule`)
    // 排期默认停在今天；本例把服务端数据放在周四，先切到周四再断言。
    await page.getByRole('tab', { name: /周四/ }).click()
    await page.getByText('测试排期').waitFor()
    assert.equal(await page.locator('.schedule-detail-row').count(), 1)
    await page.getByRole('button', { name: '标记想看', exact: true }).click()
    await page.reload()
    await page.getByRole('tab', { name: /周四/ }).click()
    await page.getByRole('button', { name: '已标记', exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: '已标记', exact: true }).getAttribute('aria-pressed'), 'true')
    await page.getByRole('button', { name: '已标记', exact: true }).click()
    await page.getByRole('button', { name: '标记想看', exact: true }).waitFor()
    await page.getByRole('tab', { name: /周一/ }).click()
    await page.getByText('当天暂无排期').waitFor()
    assert.equal(await page.locator('.schedule-detail-row').count(), 0)
    fail = true
    await page.reload()
    // 重载后仍停在今天，切回周四查看失败态与本地兜底数据。
    await page.getByRole('tab', { name: /周四/ }).click()
    await page.getByRole('button', { name: '重试' }).waitFor()
    assert.equal(await page.locator('.schedule-detail-row').count(), desktop ? 0 : 2)
    if (desktop) assert.match(await page.locator('.schedule-status-error').innerText(), /排期加载失败/)
    hold = true
    await page.setViewportSize({ width: 320, height: 720 })
    await page.getByRole('button', { name: '重试', exact: true }).focus()
    await page.keyboard.press('Enter')
    const pending = page.getByRole('button', { name: '重试中…', exact: true })
    await pending.waitFor({ timeout: 2000 })
    assert.equal(await pending.getAttribute('aria-disabled'), 'true')
    assert.equal(await pending.evaluate(node => node === document.activeElement), true)
    assert.ok((await pending.boundingBox()).height >= 44)
    await page.keyboard.press('Enter')
    await captureRetryLayout(page, pending, 'schedule')
    assert.equal(retryCalls, 1)
    fail = false
    releaseRetry()
    await page.getByText('测试排期').waitFor()
    await page.waitForFunction(() => document.activeElement?.matches('.schedule-day-tab[aria-selected=true]'))
    assert.equal(await page.locator('.schedule-detail-row').count(), 1)
    const tabs = page.getByRole('tablist', { name: '排期日期' })
    const selected = tabs.getByRole('tab', { selected: true })
    assert.equal(await tabs.locator('[tabindex="0"]').count(), 1)
    assert.equal(await selected.getAttribute('aria-controls'), 'weekly-schedule-panel')
    await page.keyboard.press('End')
    await tabs.getByRole('tab', { name: /周日/, selected: true }).waitFor({ timeout: 2000 })
    await page.keyboard.press('ArrowRight')
    await tabs.getByRole('tab', { name: /周一/, selected: true }).waitFor()
    await page.keyboard.press('ArrowLeft')
    await tabs.getByRole('tab', { name: /周日/, selected: true }).waitFor()
    await page.keyboard.press('Home')
    await tabs.getByRole('tab', { name: /周一/, selected: true }).waitFor()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    const thursday = tabs.getByRole('tab', { name: /周四/, selected: true })
    await thursday.waitFor()
    assert.equal(await thursday.evaluate(node => node === document.activeElement), true)
    assert.ok(await thursday.evaluate(node => {
      const date = node.getBoundingClientRect()
      const list = node.parentElement.getBoundingClientRect()
      return date.left >= list.left - 1 && date.right <= list.right + 1
    }))
    const output = path.resolve(__dirname, '../sanye_deploy/.local/client-page-experience')
    await fs.mkdir(output, { recursive: true })
    await tabs.screenshot({ path: path.join(output, 'schedule-keyboard-320.png') })
    const panel = page.getByRole('tabpanel', { name: /周四/ })
    await panel.getByText('测试排期').waitFor()
    await page.keyboard.press('Tab')
    assert.equal(await panel.getByRole('link', { name: '查看作品' }).evaluate(node => node === document.activeElement), true)
  } finally {
    releaseRetry()
    await browser.close()
  }
})

test('repository distinguishes failed loading and restores a failed favorite mutation', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  let releaseRetry
  const heldRetry = new Promise(resolve => { releaseRetry = resolve })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    let listFails = true
    let favoriteFails = false
    let listCalls = 0
    await page.route('**/api/v1/anime?**', async route => {
      if (++listCalls === 2) await heldRetry
      return listFails
        ? route.fulfill({ status: 503, json: { code: 5002, message: '不可用' } })
        : route.fulfill({ json: success({ items: [card], page: 1, size: 50, total: 1, totalPages: 1 }) })
    })
    await page.route('**/api/v1/users/me/favorites/127', route => route.fulfill({
      status: favoriteFails ? 503 : 200,
      json: favoriteFails ? { code: 5002, message: '不可用' } : success(null),
    }))
    await page.goto(`${origin}/anime-repository`)
    await page.getByRole('button', { name: '重试' }).waitFor()
    await page.getByText('远端片库暂不可用，正在显示随包目录。').waitFor()
    assert.equal(await page.getByText('没有找到匹配作品').count(), 0)
    const retry = page.getByRole('button', { name: '重试', exact: true })
    await page.setViewportSize({ width: 320, height: 720 })
    await retry.focus()
    await page.keyboard.press('Enter')
    const pending = page.getByRole('button', { name: '重试中…', exact: true })
    await pending.waitFor({ timeout: 2000 })
    assert.equal(await pending.getAttribute('aria-disabled'), 'true')
    assert.equal(await pending.evaluate(node => node === document.activeElement), true)
    assert.ok((await pending.boundingBox()).height >= 44)
    assert.ok(await page.locator('.repository-card').count() > 0)
    const notice = page.locator('.feed-retry')
    const output = path.resolve(__dirname, '../sanye_deploy/.local/client-page-experience')
    await fs.mkdir(output, { recursive: true })
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => { document.documentElement.dataset.sanyeTheme = theme }, theme)
      assert.ok(await notice.evaluate(node => node.scrollWidth <= node.clientWidth))
      await notice.screenshot({ path: path.join(output, `repository-retry-${theme}.png`) })
    }
    await page.keyboard.press('Enter')
    assert.equal(listCalls, 2)
    releaseRetry()
    await retry.waitFor()
    assert.equal(await retry.evaluate(node => node === document.activeElement), true)
    listFails = false
    await page.keyboard.press('Enter')
    await pending.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('repository-result-line'))
    assert.equal(listCalls, 3)
    const collect = page.getByRole('button', { name: '收藏 你的名字' })
    await collect.waitFor()
    await collect.click()
    const remove = page.getByRole('button', { name: '取消收藏 你的名字' })
    await remove.waitFor()
    favoriteFails = true
    await remove.click()
    await remove.waitFor()
    assert.equal(await remove.getAttribute('aria-pressed'), 'true')
    await page.getByText('收藏操作失败，请重试。').waitFor()
  } finally {
    releaseRetry()
    await browser.close()
  }
})

test('Windows 临近更新时安排尽快提醒并拒绝重复提交，只剩半分钟时保留本地标记', { skip: !desktop, timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
    const now = new Date(2026, 11, 16, 20, 50, 0)
    await page.clock.setFixedTime(now)
    await page.route('**/api/v1/schedule/week', route => route.fulfill({ json: success({
      generatedAt: now.toISOString(),
      days: [{ day: 'wednesday', items: [{ animeId: 127, title: '你的名字', time: '21:00', episode: '正片', state: '待播出', tone: 'blue' }] }],
    }) }))
    await page.addInitScript(() => {
      window.__scheduleCalls = []
      window.sanyeDesktop = { reminders: {
        capabilities: async () => ({ supported: true }),
        schedule: item => {
          window.__scheduleCalls.push(item)
          return new Promise(resolve => { window.__confirmReminder = () => resolve({ accepted: true }) })
        },
        cancel: async () => {},
      } }
    })
    await page.goto(`${origin}/schedule`)
    const mark = page.getByRole('button', { name: '标记想看', exact: true })
    const row = page.locator('.schedule-detail-row')
    const positions = () => row.locator('.schedule-detail-actions > *').evaluateAll(nodes => {
      const anchor = nodes[0].closest('.schedule-detail-row').getBoundingClientRect()
      return nodes.map(node => { const { x, y, width, height } = node.getBoundingClientRect(); return { x: x - anchor.x, y: y - anchor.y, width, height } })
    })
    await mark.waitFor()
    const idle = await positions()
    assert.equal(idle[0].y, idle[1].y, '窄屏两项操作应并排对齐')
    assert.ok(idle.every(box => box.height >= 44 && box.width >= 44))
    await mark.focus()
    await page.keyboard.press('Enter')
    const pending = page.getByRole('button', { name: '正在标记…', exact: true })
    await pending.waitFor()
    assert.equal(await pending.getAttribute('aria-disabled'), 'true')
    assert.equal(await pending.evaluate(node => node === document.activeElement), true)
    assert.deepEqual(await positions(), idle, '进入等待状态时操作位置应稳定')
    assert.ok(await row.evaluate(node => node.scrollWidth <= node.clientWidth))
    const evidence = path.resolve(__dirname, '../sanye_deploy/.local/client-page-experience')
    await fs.mkdir(evidence, { recursive: true })
    await row.screenshot({ path: path.join(evidence, 'schedule-marker-pending-320.png') })
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => typeof window.__confirmReminder === 'function')
    const [scheduled] = await page.evaluate(() => window.__scheduleCalls)
    assert.equal(scheduled.triggerAt, now.getTime() + 35_000)
    assert.equal(await page.evaluate(() => window.__scheduleCalls.length), 1)
    await page.evaluate(() => window.__confirmReminder())
    await page.getByText('临近更新时间，已安排尽快提醒，请保持应用运行。', { exact: true }).waitFor()
    const marked = page.getByRole('button', { name: '已标记', exact: true })
    assert.equal(await marked.evaluate(node => node === document.activeElement), true)
    assert.deepEqual(await positions(), idle)
    await page.evaluate(() => {
      for (const node of document.querySelectorAll('.schedule-detail-copy strong, .schedule-detail-actions > *')) {
        node.style.fontSize = `${parseFloat(getComputedStyle(node).fontSize) * 2}px`
      }
    })
    assert.ok(await row.evaluate(node => node.scrollWidth <= node.clientWidth))
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    assert.ok(await row.locator('.schedule-detail-actions').evaluate(node => {
      const actions = node.getBoundingClientRect()
      const nav = document.querySelector('.sidebar').getBoundingClientRect()
      return actions.top >= 0 && actions.bottom <= nav.top
    }), '滚动到底后，放大文字的完整操作区应位于固定导航栏上方')
    await row.screenshot({ path: path.join(evidence, 'schedule-actions-large-text-320.png') })
    await marked.click()
    await mark.waitFor()
    await page.clock.setFixedTime(new Date(2026, 11, 16, 20, 59, 30))
    await mark.click()
    await page.getByText('临近更新时间，已保存本地标记。', { exact: true }).waitFor()
    assert.equal(await marked.getAttribute('aria-pressed'), 'true')
    assert.equal(await page.evaluate(() => window.__scheduleCalls.length), 1)
  } finally {
    await browser.close()
  }
})

test('personal shelf loads history independently when favorites fail', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  let releaseRetry
  const pendingResponse = new Promise(resolve => { releaseRetry = resolve })
  try {
    const page = await browser.newPage()
    let favoritesFail = true
    let favoriteCalls = 0
    await page.route('**/api/v1/users/me/favorites?**', async route => {
      if (++favoriteCalls === 2) await pendingResponse
      return favoritesFail
        ? route.fulfill({ status: 503, json: { code: 5002, message: '不可用' } })
        : route.fulfill({ json: success({ items: [{ anime: card, createdAt: '2026-09-17' }], total: 1, totalPages: 1 }) })
    })
    await page.route('**/api/v1/users/me/history?**', route => route.fulfill({
      json: success({ items: [{ anime: card, lastViewAt: '2026-09-17' }], total: 1, totalPages: 1 }),
    }))
    await page.route('**/api/v1/users/me/continue-watching?**', route => route.fulfill({ json: success([]) }))
    await page.goto(`${origin}/mine`)
    const favorites = page.locator('.mine-library-panel').filter({ has: page.getByRole('heading', { name: '收藏', exact: true }) })
    const history = page.getByRole('region', { name: '作品浏览记录' })
    await favorites.getByText('收藏加载失败，请重试。').waitFor()
    await history.getByRole('link', { name: /你的名字/ }).waitFor()
    const retry = favorites.getByRole('button', { name: '重试', exact: true })
    await page.setViewportSize({ width: 320, height: 720 })
    await retry.focus()
    await page.keyboard.press('Enter')
    const pending = favorites.getByRole('button', { name: '重试中…', exact: true })
    await pending.waitFor({ timeout: 2000 })
    assert.equal(await pending.getAttribute('aria-disabled'), 'true')
    assert.equal(await pending.evaluate(node => node === document.activeElement), true)
    assert.ok((await pending.boundingBox()).height >= 44)
    assert.equal(await history.getByRole('link', { name: /你的名字/ }).count(), 1)
    await captureRetryLayout(page, pending, 'favorites')
    await page.keyboard.press('Enter')
    assert.equal(favoriteCalls, 2)
    releaseRetry()
    await retry.waitFor()
    assert.equal(await retry.evaluate(node => node === document.activeElement), true)
    favoritesFail = false
    await page.keyboard.press('Enter')
    await favorites.getByRole('link', { name: /你的名字/ }).waitFor()
    await page.waitForFunction(() => document.activeElement?.textContent === '收藏')
    assert.equal(favoriteCalls, 3)
    assert.equal(await history.getByRole('link', { name: /你的名字/ }).count(), 1)
  } finally {
    releaseRetry()
    await browser.close()
  }
})

test('观看进度和浏览记录可分别重试，空进度恢复后焦点回到个人中心', { timeout: 20000 }, async () => {
  const browser = await chromium.launch()
  let releaseProgress, releaseHistory
  const progressHeld = new Promise(resolve => { releaseProgress = resolve })
  const historyHeld = new Promise(resolve => { releaseHistory = resolve })
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
    let progressCalls = 0, historyCalls = 0
    const fail = route => route.fulfill({ status: 503, json: { code: 5002 } })
    await page.route('**/api/v1/users/me/favorites?**', route => route.fulfill({ json: success({ items: [], total: 0 }) }))
    await page.route('**/api/v1/users/me/continue-watching?**', async route => {
      if (++progressCalls === 1) return fail(route)
      await progressHeld
      return route.fulfill({ json: success([]) })
    })
    await page.route('**/api/v1/users/me/history?**', async route => {
      if (++historyCalls === 1) return fail(route)
      await historyHeld
      return route.fulfill({ json: success({ items: [{ anime: card, lastViewAt: '2026-09-17' }], total: 1 }) })
    })
    await page.goto(`${origin}/mine`)
    const progress = page.locator('.continue-watching-panel')
    const history = page.getByRole('region', { name: '作品浏览记录' })
    const progressRetry = progress.getByRole('button', { name: '重试', exact: true })
    const historyRetry = history.getByRole('button', { name: '重试', exact: true })
    await historyRetry.click()
    const historyPending = history.getByRole('button', { name: '重试中…', exact: true })
    await historyPending.waitFor()
    await progressRetry.focus()
    await page.keyboard.press('Enter')
    const progressPending = progress.getByRole('button', { name: '重试中…', exact: true })
    await progressPending.waitFor()
    assert.equal(await historyPending.getAttribute('aria-disabled'), 'true')
    assert.equal(await progressPending.evaluate(node => node === document.activeElement), true)
    await page.keyboard.press('Enter')
    assert.equal(progressCalls, 2)
    releaseHistory()
    await history.getByRole('link', { name: /你的名字/ }).waitFor()
    assert.equal(await progressPending.evaluate(node => node === document.activeElement), true)
    releaseProgress()
    await progress.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.textContent === '我的空间')
    assert.equal(historyCalls, 2)
  } finally {
    releaseProgress()
    releaseHistory()
    await browser.close()
  }
})
