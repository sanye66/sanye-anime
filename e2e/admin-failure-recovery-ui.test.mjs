import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(new URL('./package.json', import.meta.url))

test('管理端区分加载失败、真实空数据和反馈部分成功，并按权限和作品状态控制操作', { timeout: 45_000 }, async () => {
  const probe = net.createServer()
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise(resolve => probe.close(resolve))
  const origin = `http://127.0.0.1:${port}`
  const preview = spawn(process.execPath, [
    path.join(root, 'sanye_admin/node_modules/vite/bin/vite.js'),
    'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { cwd: path.join(root, 'sanye_admin'), stdio: 'ignore', windowsHide: true })

  let browser
  try {
    let ready = false
    for (let attempt = 0; attempt < 60; attempt++) {
      if (preview.exitCode !== null) throw new Error('管理端临时预览提前退出')
      try {
        if ((await fetch(origin, { signal: AbortSignal.timeout(500) })).ok) {
          ready = true
          break
        }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.equal(ready, true)

    browser = await require('playwright').chromium.launch({ headless: true })
    const page = await browser.newPage()
    await page.addInitScript(() => localStorage.setItem('sanye_admin_access_token', 'test-only-token'))
    const applicant = {
      id: '17', title: '作品导入申请', content: 'https://example.test/17', user: '申请人',
      type: '作品导入申请', priority: '中', time: '2026-12-15', status: '待处理',
    }
    const closedApplicant = { ...applicant, id: '18', title: '已关闭的测试申请', status: '已关闭' }
    const work = { id: '99', title: '测试作品', originalTitle: '', type: '电视动画', source: '已核验', status: '草稿', updated: '2026-12-15' }
    let statsFailed = true
    let feedbackFailed = true
    let contentFailed = true
    let permissions = ['feedback:list', 'anime:content:edit']
    const imports = []
    const closures = []
    const contentStates = []
    await page.route('**/api/v1/**', async route => {
      const request = route.request()
      const pathname = new URL(request.url()).pathname
      const success = data => route.fulfill({ json: { code: 200, data } })
      const unavailable = () => route.fulfill({ json: { code: 500, msg: '模拟服务异常' } })
      switch (pathname) {
        case '/api/v1/admin/getInfo':
          return route.fulfill({ json: { code: 200, user: { userId: 1, nickName: '运营人员' }, permissions } })
        case '/api/v1/admin/getRouters':
          return success([{ path: '/content' }])
        case '/api/v1/admin/dashboard/stats':
          return statsFailed ? unavailable() : success({
            animePublished: 0, animeTotal: 0, animeReview: 0, feedbackPending: 0, feedbackProcessing: 0,
            aiTotalConversations: 0, aiTodayMessages: 0, jobs: 0, failedJobs: 0, aiTotalCostCents: 0,
            aiTodayCostCents: 0, aiTotalPromptTokens: 0, aiTotalCompletionTokens: 0, aiUsageTrend: [],
          })
        case '/api/v1/admin/feedback':
          return feedbackFailed ? unavailable() : success([applicant, closedApplicant])
        case '/api/v1/admin/anime':
          return contentFailed ? unavailable() : success([work])
        case '/api/v1/admin/anime/import-url':
          imports.push(request.postDataJSON())
          return success({ anime: work, episodesImported: 2 })
        case '/api/v1/admin/feedback/17':
          closures.push(request.postDataJSON())
          if (closures.length === 1) return unavailable()
          applicant.status = '已关闭'
          return success(applicant)
        case '/api/v1/admin/anime/99/status':
          work.status = request.postDataJSON().status
          contentStates.push(work.status)
          return success(work)
        case '/api/v1/monitor/frontend-errors':
          return success(null)
        default:
          throw new Error(`收到意外的请求：${pathname}`)
      }
    })

    await page.goto(`${origin}/content`)
    await page.getByText('仪表盘统计加载失败', { exact: true }).waitFor()
    assert.equal(new URL(page.url()).pathname, '/dashboard')
    assert.equal(await page.getByRole('link', { name: '三叶档案' }).count(), 0)
    assert.equal(await page.getByText('已发布作品', { exact: true }).count(), 0)
    statsFailed = false
    await page.getByRole('button', { name: '重试加载' }).click()
    await page.getByText('暂无 AI 用量记录', { exact: true }).waitFor()
    assert.equal(await page.locator('.admin-metric').filter({ hasText: '已发布作品' }).locator('strong').textContent(), '0')
    assert.equal(await page.getByText('最近动态', { exact: true }).count(), 0)

    await page.getByRole('link', { name: '三叶回声' }).click()
    await page.getByText('反馈列表加载失败', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: '导出记录' }).isDisabled(), true)
    feedbackFailed = false
    await page.getByRole('button', { name: '重试加载' }).click()
    await page.getByText('已关闭的测试申请', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: '审核导入' }).count(), 0)

    permissions = [...permissions, 'feedback:status', 'anime:content:list', 'anime:content:status']
    await page.reload()
    await page.getByRole('button', { name: '审核导入' }).click()
    const retry = page.getByRole('button', { name: '重试关闭' })
    await retry.waitFor()
    await page.getByText('作品已导入，关闭申请失败。请重试关闭。', { exact: true }).waitFor()
    assert.deepEqual(imports, [{ sourceUrl: 'https://example.test/17', publish: false }])
    assert.equal(await page.getByRole('button', { name: '审核导入' }).count(), 0)
    await page.getByRole('link', { name: '三叶观测台' }).click()
    await page.getByRole('link', { name: '三叶回声' }).click()
    await retry.click()
    await page.getByText('已导入《测试作品》，作品状态为「草稿」，视频资源 2 条，申请已关闭', { exact: true }).waitFor()
    assert.equal(imports.length, 1)
    assert.deepEqual(closures, [{ status: '已关闭' }, { status: '已关闭' }])
    assert.equal(await page.getByRole('button', { name: '审核导入' }).count(), 0)

    await page.getByRole('link', { name: '三叶档案' }).click()
    await page.getByText('作品列表加载失败', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'URL 导入' }).isDisabled(), true)
    assert.equal(await page.getByRole('button', { name: /新建内容/ }).isDisabled(), true)
    contentFailed = false
    await page.getByRole('button', { name: '重试加载' }).click()
    await page.getByRole('button', { name: 'URL 导入' }).click()
    await page.getByRole('dialog', { name: 'URL 导入作品' }).getByRole('textbox').fill('https://example.test/99')
    await page.getByRole('button', { name: '开始导入' }).click()
    await page.getByRole('dialog', { name: 'URL 导入作品' }).waitFor({ state: 'hidden' })
    assert.deepEqual(imports[1], { sourceUrl: 'https://example.test/99', publish: false })

    await page.getByRole('button', { name: '提交审核' }).click()
    await page.getByRole('button', { name: '通过并发布' }).click()
    await page.getByRole('button', { name: '下架', exact: true }).click()
    await page.getByRole('button', { name: '提交审核' }).click()
    await page.getByRole('button', { name: '通过并发布' }).waitFor()
    assert.deepEqual(contentStates, ['待审核', '已发布', '已下架', '待审核'])
  } finally {
    await browser?.close()
    preview.kill()
    if (preview.exitCode === null) await new Promise(resolve => preview.once('exit', resolve))
  }
})
