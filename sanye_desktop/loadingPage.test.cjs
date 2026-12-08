const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createLoadingPage, startupStatusScript } = require('./loadingPage.cjs')

test('桌面初始化页使用品牌图标、中文视觉层级与启动阶段', () => {
  const page = createLoadingPage('aW1hZ2U=')
  assert.match(page, /data:image\/png;base64,aW1hZ2U=/)
  assert.match(page, /正在进入/)
  assert.match(page, /<h1>三叶动漫<\/h1>/)
  assert.match(page, /id="startup-status"/)
  assert.match(page, /id="startup-status" role="status" aria-live="polite"/)
  assert.match(page, /prefers-reduced-motion/)
  assert.match(page, /setSanyeStartupStatus/)
})

test('桌面初始化状态通过安全脚本更新并限制长度', () => {
  const script = startupStatusScript(`  启动 本地服务\n${'很长的状态'.repeat(40)}  `)
  assert.match(script, /启动 本地服务/)
  assert.doesNotMatch(script, /\n/)
  assert.ok(script.length < 260)
})
