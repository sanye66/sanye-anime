const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdir, writeFile } = require('node:fs/promises')
const path = require('node:path')

const adb = process.env.ANDROID_ADB || path.resolve(process.env.LOCALAPPDATA || '', 'Android/Sdk/platform-tools/adb.exe')
const serial = process.env.ANDROID_SERIAL || 'emulator-5554'
const cdpRoot = process.env.SANYE_EMULATOR_CDP || 'http://127.0.0.1:9222'
const apk = path.resolve(process.env.SANYE_SEARCH_APK
  || 'sanye_android/dist/三叶动漫-安卓测试版-v56-6.5-20261103-163544-661.apk')
const reportPath = path.resolve('.runtime/emulator-live/search-cover.json')

class Page {
  constructor(url) { this.url = url; this.id = 1; this.pending = new Map() }
  async connect() {
    this.socket = new WebSocket(this.url)
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true })
      this.socket.addEventListener('error', reject, { once: true })
    })
    this.socket.addEventListener('message', event => {
      const message = JSON.parse(String(event.data))
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      message.error ? pending.reject(new Error(message.error.message)) : pending.resolve(message.result)
    })
    await this.send('Runtime.enable')
  }
  send(method, params = {}) {
    const id = this.id++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result?.value
  }
  close() { this.socket?.close() }
}

function adbOutput(args, timeout = 30000) {
  return execFileSync(adb, ['-s', serial, ...args], { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] })
}

async function waitFor(check, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    let value = null
    try { value = await check() } catch {}
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error(`等待超时：${label}`)
}

test('Android 真实来源搜索结果封面和别名召回', {
  skip: process.env.SANYE_SEARCH_COVER_LIVE !== '1',
  timeout: 90000,
}, async () => {
  adbOutput(['install', '-r', apk], 90000)
  adbOutput(['shell', 'pm', 'clear', 'com.sanye.sanye_anime'])
  adbOutput(['logcat', '-c'])
  adbOutput(['shell', 'am', 'start', '-n', 'com.sanye.sanye_anime/.MainActivity'])
  const pid = await waitFor(() => Promise.resolve(adbOutput(['shell', 'pidof', 'com.sanye.sanye_anime']).trim()), 15000, '应用进程')
  try { adbOutput(['forward', '--remove', 'tcp:9222'], 10000) } catch {}
  adbOutput(['forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`], 10000)
  const target = await waitFor(async () => {
    const targets = await (await fetch(`${cdpRoot}/json/list`, { signal: AbortSignal.timeout(3000) })).json()
    return targets.find(item => item.type === 'page' && item.url !== 'about:blank')
  }, 15000, 'WebView 调试页')
  const page = new Page(target.webSocketDebuggerUrl)
  const report = { startedAt: new Date().toISOString(), apk: path.basename(apk) }
  await mkdir(path.dirname(reportPath), { recursive: true })
  try {
    await page.connect()
    await waitFor(() => page.evaluate(`document.title === '三叶动漫'`), 10000, '应用页面')
    await waitFor(() => page.evaluate(`Boolean(document.querySelector('button[aria-label="切换来源订阅"]'))`), 10000, '来源切换按钮')
    const opened = await page.evaluate(`(() => {
      const button = document.querySelector('button[aria-label="切换来源订阅"]')
      if (button) button.click()
      return Boolean(button)
    })()`)
    assert.equal(opened, true, '找不到来源切换按钮')
    await waitFor(() => page.evaluate(`Boolean([...document.querySelectorAll('.android-source-choice')].find(item => item.textContent.includes('风车动漫')))`), 10000, '风车动漫来源')
    await page.evaluate(`(() => {
      const choice = [...document.querySelectorAll('.android-source-choice')].find(item => item.textContent.includes('风车动漫'))
      choice.click()
    })()`)
    await waitFor(() => page.evaluate(`document.querySelector('.android-source-context')?.textContent.includes('风车动漫')`), 10000, '切换来源')

    await page.evaluate(`document.querySelector('.android-top-search')?.click()`)
    await waitFor(() => page.evaluate(`Boolean(document.querySelector('#source-keyword'))`), 10000, '搜索输入框')
    await page.evaluate(`(() => {
      const input = document.querySelector('#source-keyword')
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, '春物')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      document.querySelector('.android-search-form')?.requestSubmit()
    })()`)
    await waitFor(() => page.evaluate(`document.querySelectorAll('.android-source-results:not(.android-bundled-search-results) li').length > 0`), 45000, '在线搜索结果')
    await waitFor(() => page.evaluate(`[...document.querySelectorAll('.android-source-results:not(.android-bundled-search-results) img.android-cover')]
      .filter(image => image.complete && image.naturalWidth > 0 && /^(https:|blob:)/.test(image.src)).length >= 4`), 20000, '四个真实搜索结果封面')
    report.results = await page.evaluate(`(() => ({
      keyword: document.querySelector('#source-keyword')?.value || '',
      text: document.querySelector('.android-source-results:not(.android-bundled-search-results)')?.innerText.slice(0, 3000) || '',
      covers: [...document.querySelectorAll('.android-source-results:not(.android-bundled-search-results) img.android-cover')].map(image => ({
        src: image.src, width: image.naturalWidth, height: image.naturalHeight
      }))
    }))()`)
    assert.ok(report.results.covers.filter(image => image.width > 0 && /^(https:|blob:)/.test(image.src)).length >= 4,
      '在线来源没有显示足够的真实封面')
    const screenshot = execFileSync(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 15000 })
    await writeFile(path.resolve('.runtime/emulator-live/search-cover.png'), screenshot)
    report.status = 'passed'
  } catch (error) {
    report.status = 'failed'
    report.error = error instanceof Error ? error.message : String(error)
    throw error
  } finally {
    report.finishedAt = new Date().toISOString()
    await writeFile(reportPath, JSON.stringify(report, null, 2))
    page.close()
  }
})
