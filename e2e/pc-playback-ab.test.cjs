const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { createServer } = require('node:http')
const { readFile, mkdir } = require('node:fs/promises')
const fs = require('node:fs')
const path = require('node:path')

// 探针通过 `/src/*.ts` 直接加载播放器模块，必须使用 Vite 开发服务器；生产预览不提供源码入口。
const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5173'
const fixture = path.resolve(process.env.SANYE_PC_AB_VIDEO_FILE
  || 'sanye_deploy/.local/realtime-interpolation/source-1080p.mp4')
const reportPath = path.resolve(process.env.SANYE_PC_AB_REPORT
  || '.runtime/pc-playback-ab/report.json')
const probe = path.resolve(__dirname, 'pc-playback-probe')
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
    if (!match) {
      response.setHeader('Content-Length', String(bytes.length))
      response.end(bytes)
      return
    }
    const start = Number(match[1])
    const end = Math.min(bytes.length - 1, match[2] ? Number(match[2]) : bytes.length - 1)
    if (!Number.isFinite(start) || start < 0 || start > end) {
      response.writeHead(416)
      response.end()
      return
    }
    const chunk = bytes.subarray(start, end + 1)
    response.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
      'Content-Length': String(chunk.length),
    })
    response.end(chunk)
  })
}

test('真实 Electron 1080p 播放对比 CPU 与 WebGPU 运动估计', {
  skip: process.env.SANYE_PC_AB_REAL !== '1',
  timeout: 120000,
}, async t => {
  if (!(await reachable())) {
    t.skip(`无法连接前端服务 ${origin}`)
    return
  }
  assert.ok(fs.existsSync(electron), `Electron 二进制不存在：${electron}`)
  const bytes = await readFile(fixture)
  const server = mediaServer(bytes)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const videoUrl = `http://127.0.0.1:${server.address().port}/source-1080p.mp4`
  fs.rmSync(reportPath, { force: true })
  try {
    const child = spawn(electron, ['.'], {
      cwd: probe,
      timeout: 110000,
      env: {
        ...process.env,
        SANYE_FRONTEND_URL: origin,
        SANYE_PC_AB_VIDEO: videoUrl,
        SANYE_PC_AB_REPORT: reportPath,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    child.stderr.on('data', chunk => { stderr += chunk })
    const exit = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', code => resolve(code))
    })
    assert.ok(fs.existsSync(reportPath), `PC A/B 没有产出报告（退出码 ${exit}）：${stderr}`)
    const payload = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    assert.equal(payload.status, 'passed', payload.error)
    const report = payload.report
    const cpu = report.comparison.cpu
    const webgpu = report.comparison.webgpu
    console.log('PC_PLAYBACK_AB ' + JSON.stringify({ size: report.size, cpu, webgpu }))
    assert.deepEqual(report.runs.find(run => run.backend === 'cpu').errors, [])
    assert.deepEqual(report.runs.find(run => run.backend === 'webgpu').errors, [])
    assert.ok(webgpu.flowBackends.includes('webgpu'), `WebGPU 未实际生效：${JSON.stringify(webgpu)}`)
    assert.ok(cpu.outputFpsMedian >= 100, `CPU 输出帧率不足：${cpu.outputFpsMedian}`)
    assert.ok(webgpu.outputFpsMedian >= 100, `WebGPU 输出帧率不足：${webgpu.outputFpsMedian}`)
    // 默认后端是 CPU，因此 CPU 路径也必须满足与 WebGPU 相同的稳定性门槛；
    // 不能因为 CPU 计算更快，就允许画面保持、跳帧或整层停顿。
    for (const [name, value] of [['CPU', cpu], ['WebGPU', webgpu]]) {
      assert.equal(value.contentHolds, 0, `${name} 内容保持必须为 0`)
      assert.equal(value.contentJumps, 0, `${name} 内容跳跃必须为 0`)
      assert.equal(value.contentBacksteps, 0, `${name} 内容倒退必须为 0`)
      assert.equal(value.stallFrames, 0, `${name} 停顿帧必须为 0`)
    }
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})
