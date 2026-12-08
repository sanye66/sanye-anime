const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdir, writeFile } = require('node:fs/promises')
const { execFileSync } = require('node:child_process')
const path = require('node:path')

const cdpRoot = process.env.SANYE_EMULATOR_CDP || 'http://127.0.0.1:9222'
const adb = process.env.ANDROID_ADB || 'C:/Users/10121/AppData/Local/Android/Sdk/platform-tools/adb.exe'
const serial = process.env.ANDROID_SERIAL || 'emulator-5554'
const watchSeconds = Math.min(600, Math.max(15, Number(process.env.SANYE_EMULATOR_WATCH_SECONDS) || 15))
const requestedSource = process.env.SANYE_EMULATOR_SOURCE || ''
const reportDirectory = path.resolve(__dirname, '../.runtime/emulator-live')

class CdpPage {
  constructor(url) {
    this.url = url
    this.nextId = 1
    this.pending = new Map()
  }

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
      if (message.error) pending.reject(new Error(message.error.message))
      else pending.resolve(message.result)
    })
    await this.send('Runtime.enable')
  }

  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    }
    return result.result?.value
  }

  async screenshot(file) {
    const result = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    await writeFile(file, Buffer.from(result.data, 'base64'))
  }

  close() {
    this.socket?.close()
  }
}

async function waitFor(check, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error(`等待超时：${label}`)
}

function adbOutput(args) {
  return execFileSync(adb, ['-s', serial, ...args], {
    encoding: 'utf8',
    timeout: 15000,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
}

function mediaState() {
  const log = adbOutput(['logcat', '-d', '-s', 'Capacitor/Console:I'])
  const matches = [...log.matchAll(/Msg: (\{"id":"media3-[^\r\n]+\})\s*$/gm)]
  for (let index = matches.length - 1; index >= 0; index--) {
    try {
      return JSON.parse(matches[index][1])
    } catch {}
  }
  return null
}

function uiDump() {
  adbOutput(['shell', 'uiautomator', 'dump', '/sdcard/window.xml'])
  return adbOutput(['shell', 'cat', '/sdcard/window.xml'])
}

function tapNode(label) {
  const point = nodeCenter(label)
  adbOutput(['shell', 'input', 'tap', String(point.x), String(point.y)])
}

function nodeCenter(label) {
  const xml = uiDump()
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`text="${escaped}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(xml)
  if (!match) throw new Error(`界面中找不到按钮：${label}`)
  return {
    x: Math.round((Number(match[1]) + Number(match[3])) / 2),
    y: Math.round((Number(match[2]) + Number(match[4])) / 2),
  }
}

function tapPoint(point) {
  adbOutput(['shell', 'input', 'tap', String(point.x), String(point.y)])
}

function contentBounds() {
  const xml = uiDump()
  const match = /resource-id="com\.sanye\.sanye_anime:id\/exo_content_frame"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(xml)
  if (!match) throw new Error('界面中找不到视频内容区域')
  return { left: Number(match[1]), top: Number(match[2]), right: Number(match[3]), bottom: Number(match[4]) }
}

function screenRotation() {
  const display = adbOutput(['shell', 'dumpsys', 'display'])
  return Number((/mCurrentOrientation=(\d+)/.exec(display) || [])[1] || 0)
}

test('Android 模拟器内 WebView 真实来源搜索、起播与连续推进', {
  skip: process.env.SANYE_EMULATOR_LIVE !== '1',
  timeout: watchSeconds * 1000 + 90000,
}, async () => {
  const targets = await (await fetch(`${cdpRoot}/json/list`, { signal: AbortSignal.timeout(5000) })).json()
  const target = targets.find(item => item.type === 'page' && item.url !== 'about:blank')
  assert.ok(target?.webSocketDebuggerUrl, '没有找到可调试的 Android WebView 页面')
  const page = new CdpPage(target.webSocketDebuggerUrl)
  const report = { startedAt: new Date().toISOString(), stages: [] }
  await mkdir(reportDirectory, { recursive: true })
  try {
    await page.connect()
    const initial = await page.evaluate(`({
      title: document.title,
      url: location.href,
      text: document.body?.innerText?.slice(0, 3000) || ''
    })`)
    report.initial = initial
    report.stages.push({ stage: 'loaded', at: Date.now(), title: initial.title })
    assert.equal(initial.title, '三叶动漫')

    if (requestedSource) {
      const opened = await page.evaluate(`(() => {
        const toggle = document.querySelector('button[aria-label="切换来源订阅"]')
        if (!toggle) return false
        toggle.click()
        return true
      })()`)
      assert.equal(opened, true, '找不到来源订阅切换按钮')
      await waitFor(() => page.evaluate(
        `Boolean([...document.querySelectorAll('.android-source-choice')].find(item => (item.textContent || '').includes(${JSON.stringify(requestedSource)})))`,
      ), 10000, `来源选择器中出现 ${requestedSource}`)
      const selected = await page.evaluate(`((source) => {
        const choice = [...document.querySelectorAll('.android-source-choice')]
          .find(item => (item.textContent || '').includes(source))
        if (!choice) return false
        choice.click()
        return true
      })(${JSON.stringify(requestedSource)})`)
      assert.equal(selected, true, `来源选择器中没有 ${requestedSource}`)
      await waitFor(() => page.evaluate(
        `document.querySelector('.android-source-context')?.innerText.includes(${JSON.stringify(requestedSource)})`,
      ), 10000, `切换到来源 ${requestedSource}`)
      report.sourceSelection = requestedSource
      report.stages.push({ stage: 'source-selected', at: Date.now(), source: requestedSource })
    }

    await page.evaluate(`(() => {
      const search = document.querySelector('.android-top-search')
      if (search) search.click()
      return Boolean(search)
    })()`)
    await waitFor(() => page.evaluate(`Boolean(document.querySelector('#source-keyword'))`), 10000, '搜索页输入框')
    await page.evaluate(`(() => {
      const input = document.querySelector('#source-keyword')
      if (!input) return false
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, '无职转生')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    })()`)
    await waitFor(() => page.evaluate(`(() => {
      return document.querySelector('#source-keyword')?.value === '无职转生'
    })()`), 5000, '搜索关键词写入')
    const searchStarted = Date.now()
    await page.evaluate(`(() => {
      const form = document.querySelector('.android-search-form')
      const button = form?.querySelector('button[type="submit"]')
      if (button) button.click()
      else form?.requestSubmit()
      return Boolean(form)
    })()`)
    const resultText = await waitFor(() => page.evaluate(`(() => {
      const results = document.querySelector('ul.android-source-results:not(.android-bundled-search-results)')
      const text = results?.innerText || ''
      return /无职转生/.test(text) ? text.slice(0, 3000) : ''
    })()`), 45000, '真实搜索结果')
    const searchMs = Date.now() - searchStarted
    report.search = { keyword: '无职转生', searchMs, resultText }
    report.stages.push({ stage: 'search-results', at: Date.now(), searchMs })

    const clicked = await page.evaluate(`(() => {
      const results = document.querySelector('ul.android-source-results:not(.android-bundled-search-results)')
      const button = results && [...results.querySelectorAll('button')].find(item => /立即观看/.test(item.textContent || ''))
      if (!button) return false
      button.click()
      return true
    })()`)
    assert.equal(clicked, true, '真实搜索结果没有立即观看入口')
    adbOutput(['logcat', '-c'])
    const firstFrame = await waitFor(() => {
      const state = mediaState()
      return state?.firstFrame && state.position > 0.5 ? state : null
    }, 45000, '原生 Media3 真实首帧')
    report.playback = { firstFrameMs: firstFrame.firstFrameMs, firstFrame }
    report.stages.push({ stage: 'first-frame', at: Date.now(), firstFrameMs: firstFrame.firstFrameMs })

    const content = contentBounds()
    await new Promise(resolve => setTimeout(resolve, 500))
    tapNode('全屏')
    await waitFor(() => screenRotation() !== 0, 10000, '进入横屏全屏')
    report.playback = { ...report.playback, fullscreenRotation: screenRotation() }
    report.stages.push({ stage: 'fullscreen', at: Date.now(), rotation: report.playback.fullscreenRotation })
    adbOutput(['shell', 'input', 'keyevent', '4'])
    await waitFor(() => screenRotation() === 0, 10000, '退出横屏全屏')

    // 原生 effect graph 必须由当前画面实际启用，不能只验证菜单出现。
    tapNode('工具')
    tapNode('画质增强')
    tapNode('质量：较强锐化')
    const enhanced = await waitFor(() => {
      const state = mediaState()
      return state?.enhancementMode === 'quality' ? state : null
    }, 10000, '原生质量档生效')
    report.playback.enhancement = {
      mode: enhanced.enhancementMode,
      droppedFramesBefore: enhanced.droppedFrames,
    }
    report.stages.push({ stage: 'native-enhancement', at: Date.now(), mode: enhanced.enhancementMode })

    const beginning = firstFrame.position
    await new Promise(resolve => setTimeout(resolve, watchSeconds * 1000))
    let continuous = mediaState()
    assert.ok(continuous, '连续观看时没有 Media3 状态')
    if (!continuous.playing) continuous = await waitFor(() => {
      const state = mediaState()
      return state?.playing ? state : null
    }, 12000, '连续观看窗口结束后的播放恢复')
    assert.equal(continuous.playing, true)
    assert.equal(continuous.ended, false)
    assert.ok(['quality', 'performance', 'off'].includes(continuous.enhancementMode),
      `画质档状态无效：${continuous.enhancementMode}`)
    const droppedDuringWindow = Math.max(0, continuous.droppedFrames - enhanced.droppedFrames)
    if (droppedDuringWindow / Math.max(1, 30 * watchSeconds) >= 0.08 && continuous.enhancementMode === 'quality') {
      continuous = await waitFor(() => {
        const state = mediaState()
        return state && state.enhancementMode !== 'quality' ? state : null
      }, 15000, '持续掉帧后原生画质自动降档')
    }
    assert.ok(continuous.position - beginning >= 12,
      `${watchSeconds} 秒仅推进 ${continuous.position - beginning} 秒：${JSON.stringify(continuous)}`)
    report.playback.enhancement.droppedFramesAfter = continuous.droppedFrames
    report.playback.enhancement.droppedDuringWindow = Math.max(0, continuous.droppedFrames - enhanced.droppedFrames)
    report.playback.enhancement.modeAfterWindow = continuous.enhancementMode
    if (report.playback.enhancement.droppedDuringWindow / Math.max(1, 30 * watchSeconds) >= 0.08) {
      assert.notEqual(continuous.enhancementMode, 'quality', '持续掉帧超过预算后质量档必须自动降档')
    }
    report.playback.continuousAdvanceSeconds = continuous.position - beginning
    report.playback.continuous = continuous
    report.stages.push({ stage: 'continuous', at: Date.now(), advance: report.playback.continuousAdvanceSeconds })

    adbOutput(['shell', 'cmd', 'media_session', 'dispatch', 'pause'])
    const paused = await waitFor(() => {
      const state = mediaState()
      return state && !state.playing ? state : null
    }, 8000, '媒体键暂停')
    adbOutput(['shell', 'cmd', 'media_session', 'dispatch', 'play'])
    const resumed = await waitFor(() => {
      const state = mediaState()
      return state && state.playing ? state : null
    }, 8000, '媒体键恢复')
    report.playback.mediaKeys = {
      pausedPosition: paused.position,
      resumedPosition: resumed.position,
    }
    report.stages.push({ stage: 'media-keys', at: Date.now() })

    const beforeSeek = mediaState()
    const tapX = Math.round(content.left + (content.right - content.left) * 0.85)
    const tapY = Math.round((content.top + content.bottom) / 2)
    adbOutput(['shell', `input tap ${tapX} ${tapY}; sleep 0.08; input tap ${tapX} ${tapY}`])
    const afterSeek = await waitFor(() => {
      const state = mediaState()
      return state && state.position - beforeSeek.position >= 8 ? state : null
    }, 8000, '双击快进 10 秒')
    report.playback.gestureSeekSeconds = afterSeek.position - beforeSeek.position
    report.stages.push({ stage: 'gesture-seek', at: Date.now(), advance: report.playback.gestureSeekSeconds })

    const activity = adbOutput(['shell', 'dumpsys', 'activity', 'activities'])
    report.activity = (activity.match(/topResumedActivity=([^\r\n]+)/) || [])[1] || ''
    assert.match(report.activity, /SanyeMediaPlayerActivity/)
    const screenshot = execFileSync(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 15000 })
    await writeFile(path.join(reportDirectory, 'search-and-playback.png'), screenshot)
    report.status = 'passed'
  } catch (error) {
    report.status = 'failed'
    report.error = error instanceof Error ? error.message : String(error)
    try {
      report.failureState = await page.evaluate(`({
        url: location.href,
        text: document.body?.innerText?.slice(0, 5000) || '',
        videos: [...document.querySelectorAll('video')].map(v => ({
          currentTime: v.currentTime, readyState: v.readyState, paused: v.paused, error: v.error?.code ?? null
        }))
      })`)
      try {
        const screenshot = execFileSync(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 15000 })
        await writeFile(path.join(reportDirectory, 'failure.png'), screenshot)
      } catch {
        await page.screenshot(path.join(reportDirectory, 'failure.png'))
      }
    } catch {}
    throw error
  } finally {
    report.finishedAt = new Date().toISOString()
    await writeFile(path.join(reportDirectory, 'report.json'), JSON.stringify(report, null, 2))
    page.close()
  }
})
