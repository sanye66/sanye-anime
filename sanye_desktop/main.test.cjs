const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')

const settle = () => new Promise(resolve => setImmediate(resolve))
const settleAll = async (rounds = 8) => { for (let index = 0; index < rounds; index++) await settle() }

async function launch({ trayFails = false, startup, shutdown, startupFailures = 0, responses = [], dialogFails = false } = {}) {
  const state = { starts: 0, stops: 0, exits: 0, messages: [] }
  state.errors = []
  state.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sanye-desktop-userdata-'))
  const mediaEvents = new EventEmitter()
  class HTMLVideoElement {
    paused = false
    currentTime = 42
    pause() { this.paused = true }
    play() { this.paused = false; mediaEvents.emit('play', { target: this }) }
  }
  state.video = new HTMLVideoElement()
  const rendererContext = vm.createContext({ HTMLVideoElement, document: {
    addEventListener: (name, listener) => mediaEvents.on(name, listener),
    querySelectorAll: () => [state.video],
  } })
  const app = new EventEmitter()
  Object.assign(app, {
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    getPath: () => state.userData,
    quit() {
      const event = { prevented: false, preventDefault() { this.prevented = true } }
      app.emit('before-quit', event)
      if (!event.prevented) state.exits++
    },
    exit() { state.exits++ },
  })
  class BrowserWindow extends EventEmitter {
    constructor() { super(); state.window = this; this.visible = true; this.minimized = false; this.loads = 0; this.webContents = new EventEmitter(); this.webContents.setWindowOpenHandler = () => {}; this.webContents.executeJavaScript = async code => vm.runInContext(code, rendererContext) }
    setMenu() {}
    setTitle() {}
    async loadURL(url) { this.loads++; this.url = url; this.webContents.emit('did-finish-load') }
    isDestroyed() { return false }
    isMinimized() { return this.minimized }
    restore() { this.minimized = false }
    show() { this.visible = true }
    hide() { this.visible = false }
    focus() { this.focused = true }
    close() {
      const event = { prevented: false, preventDefault() { this.prevented = true } }
      this.emit('close', event)
      if (!event.prevented) app.emit('window-all-closed')
      return event.prevented
    }
  }
  class Tray extends EventEmitter {
    constructor() { super(); if (trayFails) throw new Error('tray unavailable'); state.tray = this }
    setToolTip() {}
    setContextMenu(menu) { this.menu = menu }
    isDestroyed() { return !!this.destroyed }
    destroy() { this.destroyed = true }
  }
  class LocalRuntime {
    async start() {
      state.starts++
      if (state.starts <= startupFailures) throw new Error('synthetic startup failure')
      this.origin = 'http://127.0.0.1:1234'; await startup; return this.origin
    }
    async stop() { state.stops++; await shutdown }
  }
  // The main process registers the neural interpolation IPC surface, so the
  // harness must provide the same shape the real Electron module does.
  const ipcMain = {
    handlers: new Map(),
    handle(channel, listener) { this.handlers.set(channel, listener) },
    removeHandler(channel) { this.handlers.delete(channel) },
  }
  const electron = { app, BrowserWindow, Tray, Menu: { buildFromTemplate: menu => menu }, protocol: {},
    net: { fetch() {} },
    ipcMain,
    dialog: {
      async showMessageBox(message) {
        state.messages.push(message)
        if (dialogFails) throw new Error('synthetic dialog failure')
        return { response: responses.length ? responses.shift() : 2 }
      },
      showErrorBox(title, content) { state.errors.push({ title, content }) },
    },
    session: { defaultSession: {
      setPermissionRequestHandler() {},
      cookies: { async set() {} },
      webRequest: { onBeforeSendHeaders(listener) { state.mediaHeadersListener = listener } },
    } },
    shell: {
      async openPath(target) { state.opened = target; return '' },
      async openExternal(target) { state.externalOpened = target; return '' },
    } }
  app.getVersion = () => '0.1.0'
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8'), {
    require: name => name === 'electron' ? electron
      : name === './runtime.cjs' ? { LocalRuntime }
      : name === './progressCompanion.cjs' ? { startProgressCompanion() {} }
      : name === './desktopOrigin.cjs' ? {
        ...require(name), registerDesktopScheme() {}, registerDesktopProtocol() {}, async migrateDesktopStorage() {},
      } : require(name),
    __dirname, process: { argv: [], on() {} }, URL,
  })
  await settle()
  return { ...state, state, app, ipcMain }
}

test('close pauses video and retains services and page through every restore entry', async () => {
  const { window, tray, app, state } = await launch()
  for (const restore of [() => tray.emit('click'), () => tray.emit('double-click'),
    () => tray.menu[0].click(), () => app.emit('second-instance'), () => app.emit('activate')]) {
    const starts = state.starts
    const loads = window.loads
    window.url = 'sanye://app/anime/42?episode=2'
    state.video.play()
    assert.equal(window.close(), true)
    assert.equal(window.visible, false)
    assert.equal(window.url, 'sanye://app/anime/42?episode=2')
    assert.equal(state.video.paused, true)
    assert.equal(state.video.currentTime, 42)
    state.video.play()
    assert.equal(state.video.paused, true)
    await settle()
    assert.equal(state.stops, 0)
    window.minimized = true
    restore()
    assert.equal(window.visible, true)
    assert.equal(window.minimized, false)
    assert.equal(window.focused, true)
    await settle()
    assert.equal(state.starts, starts)
    assert.equal(window.loads, loads)
    assert.equal(state.video.paused, true)
    assert.equal(window.url, 'sanye://app/anime/42?episode=2')
  }
  tray.menu[2].click()
  await settle()
  assert.equal(state.stops, state.starts)
  assert.equal(state.exits, 1)
  assert.equal(tray.destroyed, true)
})

test('minimize retains the page and runtime; restoring does not restart services', async () => {
  const { window, tray, state } = await launch()
  window.url = 'sanye://app/anime/42?episode=2'
  window.minimized = true
  window.emit('minimize')
  window.emit('minimize')
  await settle()
  assert.equal(window.visible, true)
  assert.equal(window.minimized, true)
  assert.equal(window.url, 'sanye://app/anime/42?episode=2')
  assert.equal(state.stops, 0)
  window.restore()
  tray.emit('click')
  await settle()
  assert.equal(window.minimized, false)
  assert.equal(state.starts, 1)
  assert.equal(state.stops, 0)
  assert.equal(window.url, 'sanye://app/anime/42?episode=2')
})

test('minimize during startup allows startup to complete without hiding or stopping', async () => {
  let finish
  const startup = new Promise(resolve => { finish = resolve })
  const { window, state } = await launch({ startup })
  window.minimized = true
  window.emit('minimize')
  finish()
  await settle()
  assert.equal(window.visible, true)
  assert.equal(window.minimized, true)
  assert.equal(window.url, 'sanye://app')
  assert.equal(state.starts, 1)
  assert.equal(state.stops, 0)
})

test('rapid tray hide and restore neither stops nor restarts services', async () => {
  const { window, tray, state } = await launch()
  window.close()
  window.close()
  tray.emit('click')
  tray.emit('double-click')
  await settle()
  assert.equal(state.stops, 0)
  assert.equal(state.starts, 1)
  assert.equal(state.video.paused, true)
  state.video.play()
  assert.equal(state.video.paused, false)
  assert.equal(window.url, 'sanye://app')
})

test('hide during startup retains the loaded page and prevents late video playback', async () => {
  let finish
  const startup = new Promise(resolve => { finish = resolve })
  const { window, state } = await launch({ startup })
  window.close()
  finish()
  await settle()
  assert.equal(window.url, 'sanye://app')
  assert.equal(window.visible, false)
  assert.equal(state.stops, 0)
  state.video.play()
  assert.equal(state.video.paused, true)
  assert.equal(state.exits, 0)
})

test('exit during startup waits for startup and then cleans up services', async () => {
  let finish
  const startup = new Promise(resolve => { finish = resolve })
  const { window, tray, state } = await launch({ startup })
  assert.equal(window.close(), true)
  tray.menu[2].click()
  await settle()
  assert.equal(state.stops, 0)
  assert.equal(state.exits, 0)
  finish()
  await settle()
  assert.equal(state.stops, 1)
  assert.equal(state.exits, 1)
})

test('unavailable tray keeps close-to-exit behavior instead of stranding a hidden app', async () => {
  const { window, state } = await launch({ trayFails: true })
  assert.equal(state.messages[0].message, '系统托盘不可用')
  assert.equal(window.close(), false)
  await settle()
  assert.equal(state.stops, 1)
  assert.equal(state.exits, 1)
})

test('startup failure names the build, the log directory and usable actions', async () => {
  const { state } = await launch({ startupFailures: 1 })
  await settle()
  const failure = state.messages.find(message => message.message === '本地服务运行失败')
  assert.ok(failure, 'startup failure dialog must be shown')
  assert.equal(failure.title, '三叶动漫')
  assert.match(failure.detail, /版本 0\.1\.0/)
  assert.match(failure.detail, /日志目录：/)
  assert.match(failure.detail, /synthetic startup failure/)
  assert.deepEqual([...failure.buttons], ['重试', '打开日志目录', '退出'])
  assert.equal(state.starts, 1)
  assert.equal(state.stops, 1)
  assert.equal(state.exits, 1)
})

test('retrying a failed startup starts local services once and keeps the window', async () => {
  const { window, state } = await launch({ startupFailures: 1, responses: [0] })
  await settle()
  assert.equal(state.starts, 2)
  assert.equal(state.exits, 0)
  assert.equal(window.url, 'sanye://app')
  assert.equal(state.stops, 1)
})

test('opening the log directory keeps the failure dialog available until exit', async () => {
  const { state } = await launch({ startupFailures: 1, responses: [1, 2] })
  await settle()
  assert.ok(state.opened.endsWith(path.join('local-services', 'logs')), `unexpected log directory: ${state.opened}`)
  assert.equal(state.messages.filter(message => message.message === '本地服务运行失败').length, 2)
  assert.equal(state.exits, 1)
})

test('a failing failure-dialog still reports the error instead of exiting silently', async () => {
  const { state } = await launch({ startupFailures: 1, dialogFails: true })
  await settleAll()
  assert.equal(state.errors[0].title, '三叶动漫 - 本地服务运行失败')
  assert.match(state.errors[0].content, /synthetic startup failure/)
  assert.equal(state.exits, 1)
})

test('main process failures are appended to the log the dialog points at', async () => {
  const { state } = await launch({ startupFailures: 1, dialogFails: true })
  await settleAll()
  const text = fs.readFileSync(path.join(state.userData, 'local-services', 'logs', 'startup-error.log'), 'utf8')
  assert.match(text, /主进程错误/)
  assert.match(text, /synthetic dialog failure/)
  fs.rmSync(state.userData, { recursive: true, force: true })
})

test('trusted renderer external open uses the validated desktop handoff', async () => {
  const { ipcMain, state } = await launch()
  const handler = ipcMain.handlers.get('sanye:open-external')
  const sender = state.window.webContents
  const senderFrame = sender.mainFrame = { url: 'sanye://app/watch/external?sourceUrl=https%3A%2F%2Fmedia.example%2Fvideo.mp4' }
  const event = { sender, senderFrame }
  const result = await handler(event, 'https://media.example/video.mp4?token=abc')
  assert.equal(result.status, 'handed-off')
  assert.equal(state.externalOpened, 'https://media.example/video.mp4?token=abc')
  assert.match(result.message, /不代表视频已开始播放/)
  await assert.rejects(
    handler(event, 'https://user:secret@media.example/video.mp4'),
    /外部媒体地址无效/,
  )
  let untrustedError
  try {
    handler({ senderFrame: { url: 'https://untrusted.example/' } }, 'https://media.example/video.mp4')
  } catch (error) {
    untrustedError = error
  }
  assert.match(untrustedError?.message ?? '', /不受信任的桌面调用/)
})

test('trusted renderer media headers only apply to the exact media origin', async () => {
  const { ipcMain, state } = await launch()
  const set = ipcMain.handlers.get('sanye:media-headers:set')
  const clear = ipcMain.handlers.get('sanye:media-headers:clear')
  const sender = state.window.webContents
  const senderFrame = sender.mainFrame = { url: 'sanye://app/anime/1' }
  const event = { sender, senderFrame }
  const applied = await set(event, 'https://media.example.org/master.m3u8?token=secret', {
    Referer: 'https://source.example.org/watch',
  })
  assert.equal(applied.origin, 'https://media.example.org')
  let response
  state.mediaHeadersListener({ url: 'https://media.example.org/segment.ts', requestHeaders: { Accept: '*/*' } }, value => { response = value })
  assert.deepEqual(response.requestHeaders, { Accept: '*/*', Referer: 'https://source.example.org/watch' })
  state.mediaHeadersListener({ url: 'https://other.example.org/segment.ts', requestHeaders: { Accept: '*/*' } }, value => { response = value })
  assert.deepEqual(response.requestHeaders, { Accept: '*/*' })
  await clear(event, applied.origin)
  state.mediaHeadersListener({ url: 'https://media.example.org/segment.ts', requestHeaders: { Accept: '*/*' } }, value => { response = value })
  assert.deepEqual(response.requestHeaders, { Accept: '*/*' })
  assert.throws(() => set(event, 'https://media.example.org/video', { Authorization: 'Bearer secret' }), /不支持/)
})
