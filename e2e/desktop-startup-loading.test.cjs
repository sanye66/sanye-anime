const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { createLoadingPage } = require('../sanye_desktop/loadingPage.cjs')

const icon = readFileSync(path.resolve(__dirname, '../sanye_desktop/assets/icon.png')).toString('base64')

test('桌面初始化页在默认与最小窗口内保持品牌图标和状态可读', async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    for (const viewport of [{ width: 1280, height: 840 }, { width: 800, height: 600 }]) {
      const page = await browser.newPage({ viewport })
      await page.setContent(createLoadingPage(icon))
      await page.evaluate(() => window.setSanyeStartupStatus('初始化本地数据库'))
      const state = await page.evaluate(() => {
        const portrait = document.querySelector('.portrait img')
        const main = document.querySelector('main')
        const status = document.querySelector('#startup-status')
        const bars = [...document.querySelectorAll('.steps span')]
        return {
          main: main?.getBoundingClientRect().toJSON(),
          portrait: portrait?.getBoundingClientRect().toJSON(),
          imageReady: portrait instanceof HTMLImageElement && portrait.complete && portrait.naturalWidth > 0,
          status: status?.textContent,
          active: bars.findIndex(bar => bar.classList.contains('active')),
          scrollWidth: document.documentElement.scrollWidth,
          scrollHeight: document.documentElement.scrollHeight,
        }
      })
      assert.equal(state.imageReady, true)
      assert.equal(state.status, '初始化本地数据库')
      assert.equal(state.active, 1)
      assert.ok(state.main && state.main.left >= 0 && state.main.right <= viewport.width)
      assert.ok(state.portrait && state.portrait.width >= 88 && state.portrait.height >= 88)
      assert.equal(state.scrollWidth, viewport.width)
      assert.equal(state.scrollHeight, viewport.height)
      await page.close()
    }
  } finally {
    await browser.close()
  }
})
