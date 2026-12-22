const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { createServer } = require('node:http')
const { readFile, mkdir } = require('node:fs/promises')
const fs = require('node:fs')
const path = require('node:path')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5173'
const durationMs = Number(process.env.SANYE_LONG_PLAY_MS || 30 * 60 * 1000)
const fixture = path.resolve(process.env.SANYE_LONG_PLAY_VIDEO_FILE || 'sanye_deploy/.local/realtime-interpolation/source-1080p.mp4')
const reportPath = path.resolve(process.env.SANYE_LONG_PLAY_REPORT || '.runtime/pc-long-play/report.json')
const electron = path.resolve(__dirname, '../sanye_desktop/node_modules/electron/dist/electron.exe')

async function reachable() {
  try { await fetch(origin, { signal: AbortSignal.timeout(4000) }); return true } catch { return false }
}

function mediaServer(bytes) {
  return createServer((request, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Accept-Ranges', 'bytes')
    response.setHeader('Content-Type', 'video/mp4')
    const match = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '')
    if (!match) { response.setHeader('Content-Length', String(bytes.length)); response.end(bytes); return }
    const start = Number(match[1])
    const end = Math.min(bytes.length - 1, match[2] ? Number(match[2]) : bytes.length - 1)
    if (!Number.isFinite(start) || start < 0 || start > end) { response.writeHead(416).end(); return }
    const chunk = bytes.subarray(start, end + 1)
    response.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${bytes.length}`, 'Content-Length': String(chunk.length) })
    response.end(chunk)
  })
}

test('PC 1080p 合成长播、定位与资源回落', {
  skip: process.env.SANYE_LONG_PLAY_REAL !== '1',
  timeout: durationMs + 120000,
}, async t => {
  if (!(await reachable())) { t.skip(`无法连接前端服务 ${origin}`); return }
  assert.ok(fs.existsSync(electron), `Electron 二进制不存在：${electron}`)
  assert.ok(fs.existsSync(fixture), `长播夹具不存在：${fixture}`)
  const bytes = await readFile(fixture)
  const server = mediaServer(bytes)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const videoUrl = `http://127.0.0.1:${server.address().port}/source-1080p.mp4`
  await mkdir(path.dirname(reportPath), { recursive: true })
  fs.rmSync(reportPath, { force: true })
  try {
    const child = spawn(electron, [path.resolve(__dirname, 'pc-long-play-probe/long-play-main.cjs')], {
      cwd: path.resolve(__dirname, 'pc-long-play-probe'),
      timeout: durationMs + 110000,
      env: {
        ...process.env,
        SANYE_FRONTEND_URL: origin,
        SANYE_LONG_PLAY_VIDEO: videoUrl,
        SANYE_LONG_PLAY_REPORT: reportPath,
        SANYE_LONG_PLAY_MS: String(durationMs),
        SANYE_LONG_PLAY_SAMPLE_MS: process.env.SANYE_LONG_PLAY_SAMPLE_MS || '90000',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    child.stderr.on('data', chunk => { stderr += chunk })
    const exit = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (code, signal) => resolve({ code, signal }))
    })
    assert.ok(fs.existsSync(reportPath), `长播没有产出报告（退出码 ${exit.code ?? '无'}，终止信号 ${exit.signal ?? '无'}）：${stderr}`)
    assert.equal(exit.code, 0, `长播进程异常退出：${stderr}`)
    const payload = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    assert.equal(payload.status, 'passed', payload.error)
    const report = payload.report
    assert.ok(report.samples.length >= 2)
    assert.equal(report.errors.length, 0, JSON.stringify(report.errors))
    assert.equal(report.seeks.length, 20)
    assert.ok(report.seeks.every(value => value.milliseconds < 8000))
    assert.equal(report.windows.contentHolds, 0)
    assert.equal(report.windows.contentJumps, 0)
    assert.equal(report.windows.contentBacksteps, 0)
    assert.equal(report.windows.stallFrames, 0)
    console.log('PC_LONG_PLAY ' + JSON.stringify({ samples: report.samples.length, windows: report.windows, final: report.final }))
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})
