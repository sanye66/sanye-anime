const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../sanye_client/dist-android')

async function serveAndroid() {
  const server = createServer(async (request, response) => {
    const urlPath = decodeURIComponent(new URL(request.url || '/', 'http://fixture').pathname)
    const target = path.resolve(root, `.${urlPath}`)
    if (target !== root && !target.startsWith(root + path.sep)) {
      response.writeHead(403).end()
      return
    }
    const file = target === root ? path.join(root, 'index.html') : target
    try {
      const data = await readFile(file)
      const contentTypes = {
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.svg': 'image/svg+xml',
      }
      response.setHeader('Content-Type', contentTypes[path.extname(file)] || 'text/html')
      response.end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => server.close(resolve)),
  }
}

async function installBridge(page, catalogItems = [], options = {}) {
  const payload = {
    catalogItems,
    downloadItems: options.downloadItems || [],
    backupContent: options.backupContent || '',
  }
  await page.addInitScript((payload) => {
    window.__downloadItems = payload.downloadItems
    window.__sharedFeedback = []
    const settings = { theme: 'dark', autoPlay: false, playbackRate: 1, qualityProfile: 'off', frameTarget: 'off', volume: 1 }
    const headers = methods => methods.map(name => ({ name, rtype: 'promise' }))
    window.Capacitor = {
      getPlatform: () => 'android',
      isNativePlatform: () => true,
      isPluginAvailable: name => ['SanyeCatalog', 'SanyeSource', 'SanyeReminder', 'SanyeDownload', 'SanyeBackupFiles'].includes(name),
      PluginHeaders: [
        { name: 'SanyeCatalog', methods: headers(['list', 'listHistory', 'getSettings', 'setSettings', 'recordProgress', 'validatePersonalData', 'exportPersonalData', 'getRestoreState', 'importPersonalData', 'completeRestore']) },
        { name: 'SanyeSource', methods: headers(['search', 'preview']) },
        { name: 'SanyeReminder', methods: headers(['capabilities']) },
        { name: 'SanyeDownload', methods: headers(['list', 'resume', 'enqueue', 'cancel', 'retry', 'remove', 'play', 'recordProgress']) },
        { name: 'SanyeBackupFiles', methods: headers(['save', 'pick', 'saveCalendar']) },
        { name: 'SanyeFeedback', methods: headers(['share']) },
        { name: 'App', methods: [{ name: 'addListener', rtype: 'callback' }] },
      ],
      nativeCallback: async (_plugin, _method, _options, _callback) => 'listener',
      nativePromise: async (plugin, method, _options) => {
        if (plugin === 'App' && method === 'addListener') return { callbackId: 'back', remove: async () => {} }
        if (plugin === 'SanyeReminder' && method === 'capabilities') return { supported: false, permission: 'unsupported' }
        if (plugin === 'SanyeCatalog') {
          if (method === 'list') return { items: payload.catalogItems }
          if (method === 'listHistory') return { items: [] }
          if (method === 'getSettings') return { settings: { ...settings } }
          if (method === 'setSettings') return { settings: { ...settings, ..._options.settings } }
          return {}
        }
        if (plugin === 'SanyeSource') return method === 'search' ? { hits: [] } : null
        if (plugin === 'SanyeDownload') {
          return { items: window.__downloadItems, usedBytes: 64 * 1024, maxStorageBytes: 2 * 1024 ** 3, maxFileBytes: 512 * 1024 ** 2 }
        }
        if (plugin === 'SanyeBackupFiles' && method === 'pick') {
          return payload.backupContent ? { cancelled: false, content: payload.backupContent } : { cancelled: true }
        }
        if (plugin === 'SanyeBackupFiles') return { cancelled: true }
        if (plugin === 'SanyeFeedback' && method === 'share') {
          window.__sharedFeedback.push(_options.text)
          throw new Error('模拟系统分享不可用')
        }
        return {}
      },
    }
  }, payload)
}

test('安卓底栏可用键盘进入各页，当前页标题接收焦点', async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 } })
    await installBridge(page)
    await page.goto(app.origin)
    const nav = page.getByRole('navigation', { name: '安卓功能导航' })
    for (const [label, title] of [['片库', '番剧仓库'], ['排期', '一周排期'], ['历史', '继续观看'], ['我的', '我的空间'], ['首页', '三叶动漫']]) {
      const button = nav.getByRole('button', { name: label, exact: true })
      await button.focus()
      await page.keyboard.press('Enter')
      const heading = page.getByRole('heading', { level: 1, name: title, exact: true })
      await heading.waitFor({ timeout: 3000 })
      assert.equal(await heading.evaluate(node => node === document.activeElement), true, label)
      assert.equal(await nav.locator('[aria-current="page"]').count(), 1)
      assert.equal(await button.getAttribute('aria-current'), 'page')
    }
  } finally {
    await browser.close()
    await app.close()
  }
})

test('安卓来源选择器把焦点限制在弹窗内，Escape 关闭后返回切换按钮', {
  timeout: 30_000,
}, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(page)
    await page.goto(app.origin)
    const trigger = page.getByRole('button', { name: '切换来源订阅' })
    await trigger.waitFor()
    await trigger.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: '选择订阅' })
    await dialog.waitFor()
    const close = dialog.getByRole('button', { name: '关闭来源选择' })
    const manage = dialog.getByRole('button', { name: '管理订阅' })
    assert.equal(await close.evaluate(node => node === document.activeElement), true)

    await page.keyboard.press('Shift+Tab')
    assert.equal(await manage.evaluate(node => node === document.activeElement), true)
    await page.keyboard.press('Tab')
    assert.equal(await close.evaluate(node => node === document.activeElement), true)

    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await trigger.evaluate(node => node === document.activeElement), true)

    await trigger.click()
    await dialog.waitFor()
    await dialog.getByRole('button', { name: '樱花动漫' }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await trigger.evaluate(node => node === document.activeElement), true)
  } finally {
    await browser.close()
    await app.close()
  }
})

test('安卓播放器菜单打开后聚焦首项，Tab 双向循环且 Escape 返回触发按钮', {
  timeout: 30_000,
}, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.route('https://media.example.test/**', () => {})
    await installBridge(page, [{
      id: 1,
      title: '键盘播放样例',
      url: 'https://media.example.test/video.mp4',
      coverUrl: '',
      summary: '',
      favorite: false,
      updatedAt: Date.now(),
    }])
    await page.goto(app.origin)
    await page.getByRole('button', { name: '片库', exact: true }).click()
    await page.getByText('键盘播放样例', { exact: true }).waitFor()
    await page.getByRole('button', { name: '播放', exact: true }).click()
    await page.locator('.android-player video').waitFor()

    const controls = page.locator('.android-player-controls')
    for (let attempt = 0; attempt < 3 && await controls.evaluate(node => node.hasAttribute('inert')); attempt++) {
      await page.locator('.android-player-stage').click({ position: { x: 18, y: 18 } })
      await page.waitForTimeout(150)
    }
    assert.equal(await controls.evaluate(node => node.hasAttribute('inert')), false)
    await page.getByRole('button', { name: '横屏放大' }).click()
    await page.locator('.android-player-stage:fullscreen').waitFor()
    const trigger = page.locator('[data-chrome-menu="quality"]')
    assert.equal(await trigger.count(), 1)
    await trigger.evaluate(node => { node.focus(); node.click() })
    const menu = page.getByRole('dialog', { name: '画质选项' })
    await menu.waitFor()
    assert.equal(await menu.evaluate(node => node.contains(document.activeElement)), true)

    const first = menu.getByRole('button', { name: '关闭', exact: true })
    const last = menu.locator('button:visible').last()
    assert.equal(await first.evaluate(node => node === document.activeElement), true)
    await page.keyboard.press('Shift+Tab')
    assert.equal(await last.evaluate(node => node === document.activeElement), true)
    await page.keyboard.press('Tab')
    assert.equal(await first.evaluate(node => node === document.activeElement), true)

    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-chrome-menu') === 'quality')
    assert.equal(await trigger.evaluate(node => node === document.activeElement), true)
    assert.equal(await trigger.evaluate(node => node.matches(':focus-visible')), true)
    const video = page.locator('.android-player video')
    await video.dispatchEvent('pause')
    await controls.getByRole('button', { name: '开始播放' }).waitFor()
    await video.dispatchEvent('play')
    await controls.getByRole('button', { name: '暂停播放' }).waitFor()
    await page.waitForTimeout(3400)
    assert.equal(await controls.evaluate(node => node.hasAttribute('inert')), false, '播放恢复后，自动隐藏不得移除当前键盘焦点')
    assert.equal(await trigger.evaluate(node => node === document.activeElement), true)
    await trigger.evaluate(node => node.blur())
    await page.waitForFunction(() => document.querySelector('.android-player-controls')?.hasAttribute('inert'))
  } finally {
    await browser.close()
    await app.close()
  }
})

test('安卓订阅管理按需加载，个人面板可访问且反馈失败可手动复制', {
  timeout: 30_000,
}, async () => {
  const app = await serveAndroid()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await installBridge(page, [], {
      downloadItems: [{
        id: 'download-1',
        title: '可访问性下载样例',
        state: 'completed',
        bytes: 64 * 1024,
        total: 64 * 1024,
        error: '',
        createdAt: Date.now(),
        position: 0,
        duration: 60,
        mimeType: 'video/mp4',
        kind: 'file',
      }],
      backupContent: JSON.stringify({
        format: 'sanye-android-backup',
        version: 2,
        personalData: {
          format: 'sanye-personal-data',
          version: 2,
          exportedAt: Date.now(),
          savedMedia: [],
          watchHistory: [],
          settings: { theme: 'system', autoPlay: false, backgroundPlayback: false, playbackRate: 1, qualityProfile: 'off', frameTarget: 'off', volume: 1 },
        },
        subscriptions: [],
        sourceBindings: [],
      }),
    })
    const subscriptionRequests = []
    page.on('request', request => {
      if (/\/assets\/subscriptionManager-[^/]+\.js$/.test(new URL(request.url()).pathname)) subscriptionRequests.push(request.url())
    })
    await page.goto(app.origin)
    const personal = page.getByRole('button', { name: '我的', exact: true })
    await personal.waitFor()
    assert.equal(subscriptionRequests.length, 0, '首页不下载订阅编辑界面')
    await personal.click()

    for (const [panel, details] of [
      ['订阅', null],
      ['下载', '离线下载'],
      ['缓存', null],
      ['备份', '本机备份'],
      ['诊断', '播放与搜索诊断'],
      ['反馈', null],
    ]) {
      const tab = page.getByRole('button', { name: panel, exact: true })
      await tab.click()
      assert.equal(await tab.getAttribute('aria-pressed'), 'true', `${panel} 面板未标记当前项`)
      assert.equal(await page.locator('.android-personal-nav [aria-pressed="true"]').count(), 1, `${panel} 面板存在多个当前项`)
      const stageHeading = page.locator('.android-personal-stage-heading')
      await page.waitForFunction(() => {
        const heading = document.querySelector('.android-personal-stage-heading')
        const box = heading?.getBoundingClientRect()
        return document.activeElement === heading && box && box.top >= 0 && box.top < innerHeight
      })
      assert.equal(await stageHeading.evaluate(node => {
        const box = node.getBoundingClientRect()
        return box.top >= 0 && box.top < innerHeight
      }), true, `${panel} 面板切换后管理区未进入视口`)
      if (details) {
        const summary = page.locator('summary').filter({ hasText: details }).first()
        await summary.click()
      }
      if (panel === '订阅') {
        await page.getByRole('button', { name: '添加订阅', exact: true }).click()
        assert.equal(subscriptionRequests.length, 1, '进入个人页后加载订阅管理')
        assert.equal(await page.getByLabel('订阅名称').evaluate(node => node === document.activeElement), true)
      } else if (panel === '备份') {
        await page.getByRole('button', { name: '选择备份', exact: true }).click()
        const preview = page.getByRole('region', { name: '恢复预览' })
        await preview.waitFor()
        assert.equal(await preview.evaluate(node => node === document.activeElement), true)
      } else if (panel === '诊断') {
        await page.getByRole('button', { name: '复制诊断', exact: true }).click()
        const report = page.getByRole('textbox', { name: '诊断文本' })
        await report.waitFor()
        assert.equal(await report.evaluate(node => node === document.activeElement), true)
      } else if (panel === '反馈') {
        const share = page.getByRole('button', { name: '分享反馈', exact: true })
        const copy = page.getByRole('button', { name: '复制反馈', exact: true })
        const description = page.getByLabel('问题或建议')
        assert.equal(await share.isDisabled(), true)
        assert.equal(await copy.isDisabled(), true)
        await page.getByLabel('反馈类型').selectOption('功能建议')
        await description.fill('切换线路后保留选集位置。')
        assert.deepEqual(await page.evaluate(() => window.__sharedFeedback), [])
        await share.click()
        await page.getByRole('status').filter({ hasText: '无法打开分享' }).waitFor()
        assert.deepEqual(await page.evaluate(() => window.__sharedFeedback), ['三叶动漫 · 功能建议\n\n切换线路后保留选集位置。'])
        assert.equal(await description.inputValue(), '切换线路后保留选集位置。')
        await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject() }, configurable: true }))
        await copy.click()
        const preview = page.getByRole('textbox', { name: '反馈文本' })
        await preview.waitFor()
        assert.equal(await preview.inputValue(), '三叶动漫 · 功能建议\n\n切换线路后保留选集位置。')
        assert.equal(await preview.evaluate(node => node === document.activeElement), true)
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      }
      const unnamed = await page.locator('button:visible, a[href]:visible, input:not([type="hidden"]):visible, select:visible, textarea:visible, summary:visible').evaluateAll(nodes => nodes.filter(node => {
        const labelled = node.getAttribute('aria-label') || node.getAttribute('aria-labelledby') || node.getAttribute('title')
          || node.textContent?.trim() || node.labels?.length
        return !labelled
      }).map(node => node.outerHTML.slice(0, 160)))
      assert.deepEqual(unnamed, [], `${panel} 面板存在无可访问名称的控件`)
      const duplicateIds = await page.evaluate(() => {
        const ids = [...document.querySelectorAll('[id]')].map(node => node.id)
        return ids.filter((id, index) => id && ids.indexOf(id) !== index)
      })
      assert.deepEqual(duplicateIds, [], `${panel} 面板存在重复 id`)
      const missingImageAlt = await page.locator('img:visible').evaluateAll(nodes => nodes.filter(node => !node.hasAttribute('alt')).length)
      assert.equal(missingImageAlt, 0, `${panel} 面板存在缺少 alt 的图片`)
      if (panel === '备份') {
        await page.getByRole('button', { name: '取消', exact: true }).click()
        await page.getByRole('button', { name: '选择备份', exact: true }).waitFor()
        assert.equal(await page.getByRole('button', { name: '选择备份', exact: true }).evaluate(node => node === document.activeElement), true)
      }
    }
  } finally {
    await browser.close()
    await app.close()
  }
})
