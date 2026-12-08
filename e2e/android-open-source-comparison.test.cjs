const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdir, writeFile } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')
const { resolveCurrentSource } = require('./live-subscription-source.cjs')

const adb = process.env.ANDROID_ADB || path.resolve(process.env.LOCALAPPDATA || '', 'Android/Sdk/platform-tools/adb.exe')
const serial = process.env.ANDROID_SERIAL || 'emulator-5554'
const cdpRoot = process.env.SANYE_EMULATOR_CDP || 'http://127.0.0.1:9222'
const sourceName = process.env.SANYE_LIVE_SOURCE || 'wedm'
const watchSeconds = Math.min(180, Math.max(15, Number(process.env.SANYE_AB_WATCH_SECONDS) || 30))
const rounds = Math.min(3, Math.max(1, Number(process.env.SANYE_AB_ROUNDS) || 1))
const fixedMediaUrl = process.env.SANYE_AB_MEDIA_URL || ''
const includeOld = process.env.SANYE_AB_INCLUDE_OLD !== 'false'
const requestedModes = new Set((process.env.SANYE_AB_MODES || '')
  .split(',').map(value => value.trim()).filter(Boolean))
const reportPath = path.resolve(process.env.SANYE_AB_REPORT || '.runtime/android-open-source-comparison/report.json')
const oldApk = path.resolve(process.env.SANYE_AB_OLD_APK
  || 'sanye_android/dist/三叶动漫-安卓测试版-v56-6.5-20261103-110239-053.apk')
const newApk = path.resolve(process.env.SANYE_AB_NEW_APK
  || 'sanye_android/dist/三叶动漫-安卓测试版-v56-6.5-20261103-163544-661.apk')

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

  close() {
    this.socket?.close()
  }
}

function adbOutput(args, timeout = 30000) {
  return execFileSync(adb, ['-s', serial, ...args], {
    encoding: 'utf8',
    timeout,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

async function waitFor(check, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error(`等待超时：${label}${lastError ? `（${lastError.message}）` : ''}`)
}

async function installAndOpen(apk) {
  adbOutput(['install', '-r', apk], 90000)
  adbOutput(['shell', 'pm', 'clear', 'com.sanye.sanye_anime'])
  adbOutput(['logcat', '-c'])
  adbOutput(['shell', 'am', 'start', '-n', 'com.sanye.sanye_anime/.MainActivity'])
  const appPid = await waitFor(async () => {
    const value = adbOutput(['shell', 'pidof', 'com.sanye.sanye_anime']).trim()
    return value || null
  }, 15000, '应用进程启动')
  try { adbOutput(['forward', '--remove', 'tcp:9222'], 10000) } catch {}
  adbOutput(['forward', 'tcp:9222', `localabstract:webview_devtools_remote_${appPid}`], 10000)
  const target = await waitFor(async () => {
    const targets = await (await fetch(`${cdpRoot}/json/list`, { signal: AbortSignal.timeout(3000) })).json()
    return targets.find(item => item.type === 'page' && item.url !== 'about:blank')
  }, 15000, 'Android WebView 调试页面')
  const page = new CdpPage(target.webSocketDebuggerUrl)
  await page.connect()
  await waitFor(() => page.evaluate(`document.title === '三叶动漫'`), 10000, '应用页面加载')
  return page
}

async function resolveBenchmarkMedia() {
  if (!fixedMediaUrl) {
    const resolver = await chromium.launch({ headless: true })
    try {
      const page = await resolver.newPage()
      return await resolveCurrentSource(page, { name: sourceName, keyword: '无职转生' })
    } finally {
      await resolver.close()
    }
  }
  const response = await fetch('https://sub.creamycake.org/v1/css1.json', { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`固定媒体请求头配置失败：${response.status}`)
  const config = await response.json()
  const source = (config.exportedMediaSourceDataList?.mediaSources || [])
    .find(item => item.arguments?.name === sourceName)
  if (!source) throw new Error(`订阅配置中不存在固定媒体来源：${sourceName}`)
  const supplied = source.arguments?.searchConfig?.matchVideo?.addHeadersToVideo || {}
  const requestHeaders = {}
  if (supplied.referer) requestHeaders.Referer = supplied.referer
  if (supplied.userAgent) requestHeaders['User-Agent'] = supplied.userAgent
  return { media: fixedMediaUrl, requestHeaders, sourceName }
}

function packageVersion() {
  const dump = adbOutput(['shell', 'dumpsys', 'package', 'com.sanye.sanye_anime'])
  return {
    versionName: (/versionName=([^\s]+)/.exec(dump) || [])[1] || '',
    versionCode: (/versionCode=(\d+)/.exec(dump) || [])[1] || '',
  }
}

function summarize(states, startAt) {
  const first = states.find(state => state?.firstFrame && Number.isFinite(state.position))
  assert.ok(first, '没有收到原生首帧状态')
  const window = states.filter(state => state && Number.isFinite(state.position)
    && Number.isFinite(state.droppedFrames))
  const last = window.at(-1) || first
  const droppedStart = Number(first.droppedFrames) || 0
  const droppedEnd = Number(last.droppedFrames) || droppedStart
  const stallStart = Number(first.stallSeconds) || 0
  const stallEnd = Number(last.stallSeconds) || stallStart
  const modes = [...new Set(window.map(state => state.enhancementMode).filter(Boolean))]
  const backends = [...new Set(window.map(state => state.enhancementBackend).filter(Boolean))]
  const wallSeconds = Math.max(0.001, (Date.now() - startAt) / 1000)
  const advancedSeconds = Math.max(0, Number(last.position) - Number(first.position))
  return {
    firstFrameMs: Number(first.firstFrameMs),
    firstPositionSeconds: Number(first.position),
    endPositionSeconds: Number(last.position),
    wallSeconds: round(wallSeconds),
    advancedSeconds: round(advancedSeconds),
    realtimeRatio: round(advancedSeconds / wallSeconds, 3),
    droppedFramesStart: droppedStart,
    droppedFramesEnd: droppedEnd,
    droppedFramesDelta: Math.max(0, droppedEnd - droppedStart),
    stallSecondsStart: round(stallStart),
    stallSecondsEnd: round(stallEnd),
    stallSecondsDelta: round(Math.max(0, stallEnd - stallStart)),
    bufferingSamples: window.filter(state => state.buffering).length,
    playingSamples: window.filter(state => state.playing).length,
    sampleCount: window.length,
    enhancementModesObserved: modes,
    enhancementBackendsObserved: backends,
    finalEnhancementMode: modes.at(-1) || '',
    finalEnhancementBackend: [...new Set(window.map(state => state.enhancementBackend).filter(Boolean))].at(-1) || '',
    autoDowngraded: modes.length > 0 && modes.at(-1) !== 'off'
      && modes.at(-1) !== window[0]?.enhancementMode,
    width: Number(last.videoWidth) || 0,
    height: Number(last.videoHeight) || 0,
    bitrate: Number(last.videoBitrate) || 0,
    decoder: last.decoder || '',
  }
}

function round(value, digits = 2) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right)
  if (!sorted.length) return null
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

test('原生播放接入前后同源 A/B 性能对比', {
  skip: process.env.SANYE_AB_REAL !== '1',
  timeout: rounds * 4 * (watchSeconds + 45) * 1000 + 120000,
}, async () => {
  const resolved = await resolveBenchmarkMedia()
  const surfaceFlinger = adbOutput(['shell', 'dumpsys', 'SurfaceFlinger'])
  const glesRenderer = (/GLES:\s*([^\r\n]+)/.exec(surfaceFlinger) || [])[1]?.trim() || ''

  const configurations = [
    ...(includeOld ? [{ name: '旧包-原画', apk: oldApk, mode: 'off' }] : []),
    { name: '新包-原画', apk: newApk, mode: 'off' },
    { name: '新包-性能档', apk: newApk, mode: 'performance' },
    { name: '新包-质量档', apk: newApk, mode: 'quality' },
  ].filter(configuration => !requestedModes.size || requestedModes.has(configuration.mode))
  const report = {
    startedAt: new Date().toISOString(),
    environment: {
      serial,
      sourceName,
      keyword: '无职转生',
      watchSeconds,
      rounds,
      includeOld,
      modes: [...requestedModes],
      mediaMode: fixedMediaUrl ? 'fixed-same-url' : 'resolved-per-run',
      mediaFingerprint: resolved.media.split('?')[0].replace(/[a-f0-9]{16,}/gi, '<id>').slice(0, 300),
      requestHeaderNames: Object.keys(resolved.requestHeaders || {}),
      glesRenderer,
    },
    runs: [],
  }
  for (let roundIndex = 1; roundIndex <= rounds; roundIndex += 1) {
    const ordered = roundIndex % 2 === 1 ? configurations : [...configurations].reverse()
    for (const configuration of ordered) {
      const page = await installAndOpen(configuration.apk)
      try {
        const version = packageVersion()
        const opened = await page.evaluate(`(async payload => {
          const plugin = window.Capacitor?.Plugins?.SanyeMedia3
          if (!plugin) return { error: '原生插件不可用' }
          window.__sanyeAbStates = []
          window.__sanyeAbHandle = await plugin.addListener('playbackState', state => {
            window.__sanyeAbStates.push(state)
          })
          const id = 'ab-' + Date.now() + '-' + ${roundIndex} + '-' + payload.mode
          const accepted = await plugin.open({
            id,
            url: payload.url,
            mimeType: 'application/x-mpegURL',
            requestHeaders: payload.headers,
            title: '接入前后对比',
            episode: '同一真实片段',
            position: 0,
            rate: 1,
            volume: 0.2,
            autoPlay: true,
            firstFrameTimeoutMs: 30000,
            choices: [],
            lightTheme: true,
            replaceId: '',
            autoNext: false,
            enhancementMode: payload.mode,
            hasNext: false,
            hasPrevious: false,
          })
          return { accepted: accepted?.accepted === true, id }
        })(${JSON.stringify({ url: resolved.media, headers: resolved.requestHeaders || {}, mode: configuration.mode })})`)
        assert.equal(opened.error, undefined, opened.error)
        assert.equal(opened.accepted, true, `${configuration.name} 原生会话未接受`)
        const first = await waitFor(async () => {
          const states = await page.evaluate('window.__sanyeAbStates || []')
          return states.find(state => state?.firstFrame && state.position > 0.2) || null
        }, 45000, `${configuration.name} 首帧`)
        const watchStarted = Date.now()
        await new Promise(resolve => setTimeout(resolve, watchSeconds * 1000))
        const states = await page.evaluate('window.__sanyeAbStates || []')
        const summary = summarize(states, watchStarted)
        assert.ok(summary.advancedSeconds >= Math.min(10, watchSeconds * 0.5),
          `${configuration.name} 仅推进 ${summary.advancedSeconds} 秒`)
        report.runs.push({
          round: roundIndex,
          configuration: configuration.name,
          requestedMode: configuration.mode,
          apk: path.basename(configuration.apk),
          ...version,
          firstFrameReportedMs: first.firstFrameMs,
          ...summary,
          status: 'passed',
        })
      } catch (error) {
        report.runs.push({
          round: roundIndex,
          configuration: configuration.name,
          requestedMode: configuration.mode,
          apk: path.basename(configuration.apk),
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
        })
        throw error
      } finally {
        page.close()
      }
    }
  }

  report.groups = configurations.map(configuration => {
    const runs = report.runs.filter(run => run.configuration === configuration.name && run.status === 'passed')
    return {
      configuration: configuration.name,
      samples: runs.length,
      medianFirstFrameMs: median(runs.map(run => run.firstFrameReportedMs)),
      medianRealtimeRatio: median(runs.map(run => run.realtimeRatio)),
      medianDroppedFramesDelta: median(runs.map(run => run.droppedFramesDelta)),
      medianStallSecondsDelta: median(runs.map(run => run.stallSecondsDelta)),
      medianAdvancedSeconds: median(runs.map(run => run.advancedSeconds)),
      enhancementBackends: [...new Set(runs.flatMap(run => run.enhancementBackendsObserved || []))],
      finalEnhancementModes: [...new Set(runs.map(run => run.finalEnhancementMode).filter(Boolean))],
      autoDowngradeRuns: runs.filter(run => run.autoDowngraded).length,
    }
  })
  report.status = 'passed'
  report.finishedAt = new Date().toISOString()
  await mkdir(path.dirname(reportPath), { recursive: true })
  await writeFile(reportPath, JSON.stringify(report, null, 2))
  console.log('SANYE_AB_RESULT ' + JSON.stringify(report.groups))
})
