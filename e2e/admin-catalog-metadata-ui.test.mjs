import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(new URL('./package.json', import.meta.url))

test('管理端内容编辑可维护语言与首播季度并提交契约字段', { timeout: 30000 }, async () => {
  const probe = net.createServer()
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise(resolve => probe.close(resolve))
  const preview = spawn(process.execPath, [
    path.join(root, 'sanye_admin/node_modules/vite/bin/vite.js'),
    'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], {
    cwd: path.join(root, 'sanye_admin'),
    stdio: 'ignore',
    windowsHide: true,
  })
  let browser
  try {
    const origin = `http://127.0.0.1:${port}`
    let ready = false
    for (let index = 0; index < 60; index++) {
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
    const row = {
      id: '127',
      title: '你的名字',
      originalTitle: '君の名は。',
      type: '剧场版',
      source: '已核验',
      status: '已发布',
      updated: '2026-11-05',
    }
    const detail = {
      ...row,
      year: 2016,
      summary: '简介',
      tags: ['爱情', '奇幻'],
      updateText: '已完结',
      coverUrl: '/covers/placeholder.svg',
      sourceUrl: 'https://example.com/anime/127',
      language: 'ja',
      broadcastYear: 2016,
      broadcastQuarter: 3,
    }
    const writes = []
    await page.route('**/api/v1/**', async route => {
      const request = route.request()
      const pathname = new URL(request.url()).pathname
      if (pathname.endsWith('/getInfo')) {
        return route.fulfill({ json: { code: 200, user: { userId: 1, nickName: '回归' }, permissions: ['*:*:*'] } })
      }
      if (pathname.endsWith('/getRouters')) return route.fulfill({ json: { code: 200, data: [] } })
      if (pathname.endsWith('/admin/anime') && request.method() === 'GET') {
        return route.fulfill({ json: { code: 200, data: [row] } })
      }
      if (pathname.endsWith('/admin/anime/127') && request.method() === 'GET') {
        return route.fulfill({ json: { code: 200, data: detail } })
      }
      if (pathname.endsWith('/admin/anime/127') && request.method() === 'PATCH') {
        const body = request.postDataJSON()
        writes.push(body)
        return route.fulfill({ json: { code: 200, data: { ...detail, ...body } } })
      }
      return route.fulfill({ json: { code: 200, data: {} } })
    })

    await page.goto(`${origin}/content`)
    await page.getByRole('button', { name: '编辑', exact: true }).click()
    await page.getByRole('dialog').waitFor()
    assert.equal(await page.getByLabel('原始语言（BCP-47）').inputValue(), 'ja')
    assert.equal(await page.getByLabel('首播年份').inputValue(), '2016')
    await page.locator('.anime-draft-row--metadata .el-select').getByText('Q3', { exact: true }).waitFor()

    await page.getByLabel('原始语言（BCP-47）').fill('ja-JP')
    await page.getByLabel('首播年份').fill('2024')
    await page.locator('.anime-draft-row--metadata .el-select').click()
    await page.getByRole('option', { name: 'Q4', exact: true }).click()
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByText('作品已更新', { exact: true }).waitFor()

    assert.equal(writes.length, 1)
    assert.equal(writes[0].language, 'ja-JP')
    assert.equal(writes[0].broadcastYear, '2024')
    assert.equal(writes[0].broadcastQuarter, '4')
  } finally {
    await browser?.close()
    preview.kill()
    if (preview.exitCode === null) await new Promise(resolve => preview.once('exit', resolve))
  }
})
