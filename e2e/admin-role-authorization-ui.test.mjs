import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(new URL('./package.json', import.meta.url))

test('真实管理页面阻止失败授权保存，重试恢复勾选并正常提交', { timeout: 30000 }, async () => {
  const probe = net.createServer()
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise(resolve => probe.close(resolve))
  const preview = spawn(process.execPath, [path.join(root, 'sanye_admin/node_modules/vite/bin/vite.js'), 'preview',
    '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: path.join(root, 'sanye_admin'), stdio: 'ignore', windowsHide: true,
  })
  let browser
  try {
    const origin = `http://127.0.0.1:${port}`
    let ready = false
    for (let index = 0; index < 60; index++) {
      if (preview.exitCode !== null) throw new Error('管理端临时预览提前退出')
      try { if ((await fetch(origin, { signal: AbortSignal.timeout(500) })).ok) { ready = true; break } } catch {}
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.equal(ready, true)
    browser = await require('playwright').chromium.launch({ headless: true })
    const page = await browser.newPage()
    await page.addInitScript(() => localStorage.setItem('sanye_admin_access_token', 'test-only-token'))
    const role = { roleId: 2, roleName: '回归角色', roleKey: 'reviewer', roleSort: 1, status: '0' }
    let failMenus = true
    const writes = []
    await page.route('**/api/v1/**', async route => {
      const pathname = new URL(route.request().url()).pathname
      let data
      if (pathname.endsWith('/getInfo')) data = { code: 200, user: { userId: 1, nickName: '回归' }, permissions: ['*:*:*'] }
      else if (pathname.endsWith('/getRouters')) data = { code: 200, data: [] }
      else if (pathname.endsWith('/role/list')) data = { code: 200, rows: [role], total: 1 }
      else if (pathname.endsWith('/role/2')) data = { code: 200, data: role }
      else if (pathname.includes('roleMenuTreeselect')) {
        if (failMenus) { await route.fulfill({ status: 500, json: { code: 500, msg: '模拟失败' } }); return }
        data = { code: 200, menus: [{ menuId: 100, menuName: '内容查看' }], checkedKeys: [100] }
      } else if (pathname.endsWith('/role') && route.request().method() === 'PUT') {
        writes.push(route.request().postDataJSON())
        data = { code: 200 }
      } else data = { code: 200, data: {} }
      await route.fulfill({ json: data })
    })
    await page.goto(`${origin}/roles`)
    await page.getByRole('button', { name: '授权/编辑' }).click()
    await page.getByText('菜单权限加载失败，暂时无法保存授权。').waitFor()
    const save = page.getByRole('button', { name: '保存授权' })
    assert.equal(await save.isDisabled(), true)
    assert.equal(writes.length, 0)
    failMenus = false
    await page.getByRole('button', { name: '重新加载权限' }).click()
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(button => button.textContent.includes('保存授权') && !button.disabled))
    assert.equal(await page.getByRole('treeitem').getAttribute('aria-checked'), 'true')
    await save.click()
    await page.getByText('角色已更新', { exact: true }).waitFor()
    assert.equal(writes.length, 1)
    assert.deepEqual(writes[0].menuIds, [100])
  } finally {
    await browser?.close()
    preview.kill()
    if (preview.exitCode === null) await new Promise(resolve => preview.once('exit', resolve))
  }
})
