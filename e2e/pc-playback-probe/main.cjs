const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:4173'
const videoUrl = process.env.SANYE_PC_AB_VIDEO
const reportPath = process.env.SANYE_PC_AB_REPORT
if (!videoUrl || !reportPath) throw new Error('缺少 SANYE_PC_AB_VIDEO 或 SANYE_PC_AB_REPORT')

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    width: 1280,
    height: 720,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      offscreen: true,
    },
  })
  const write = value => {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true })
    fs.writeFileSync(reportPath, JSON.stringify(value, null, 2))
  }
  try {
    await window.loadURL(origin)
    const source = fs.readFileSync(path.join(__dirname, 'probe.js'), 'utf8')
    await window.webContents.executeJavaScript(`window.__sanyeProbeSource = ${JSON.stringify(source)}; true`, true)
    const report = await window.webContents.executeJavaScript(`(async () => {
      const url = URL.createObjectURL(new Blob([window.__sanyeProbeSource], { type: 'text/javascript' }))
      try {
        const module = await import(url)
        return await module.run(${JSON.stringify(videoUrl)})
      } finally {
        URL.revokeObjectURL(url)
      }
    })()`, true)
    write(report?.failure ? { status: 'failed', error: report.failure.detail, report } : { status: 'passed', report })
  } catch (error) {
    let detail = String(error)
    if (error && typeof error === 'object') {
      detail = [error.name, error.message, error.code, error.stack].filter(Boolean).join(' | ') || detail
      try {
        const serialized = JSON.stringify(error, Object.getOwnPropertyNames(error))
        if (serialized !== '{}') detail = serialized
      } catch {}
    }
    write({ status: 'failed', error: detail })
  } finally {
    app.exit(0)
  }
})
