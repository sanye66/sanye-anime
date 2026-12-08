const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')

const source = readFileSync(path.resolve(__dirname, '../sanye_client/src/video/playbackControl.ts'), 'utf8')
const clientRequire = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))
const ts = clientRequire('typescript')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function createHarness() {
  const frames = new Map()
  const documentListeners = new Map()
  let animationId = 0
  const document = {
    hidden: false,
    addEventListener(type, listener) {
      const listeners = documentListeners.get(type) || new Set()
      listeners.add(listener)
      documentListeners.set(type, listeners)
    },
    removeEventListener(type, listener) {
      documentListeners.get(type)?.delete(listener)
    },
  }
  const window = {
    requestAnimationFrame(callback) {
      const id = ++animationId
      frames.set(id, callback)
      return id
    },
    cancelAnimationFrame(id) {
      frames.delete(id)
    },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: () => ({}),
    window,
    document,
    Number,
  })

  const videoListeners = new Map()
  const video = {
    paused: true,
    ended: false,
    currentTime: 12,
    addEventListener(type, listener) {
      const listeners = videoListeners.get(type) || new Set()
      listeners.add(listener)
      videoListeners.set(type, listeners)
    },
    removeEventListener(type, listener) {
      videoListeners.get(type)?.delete(listener)
    },
    dispatch(type) {
      for (const listener of videoListeners.get(type) || []) listener()
    },
  }
  const emitted = []
  let destroy = () => {}
  const player = {
    video,
    duration: 120,
    emit(...args) { emitted.push(args) },
    once(event, callback) {
      if (event === 'destroy') destroy = callback
    },
  }

  module.exports.installRealtimeProgress(player)

  return {
    video,
    emitted,
    document,
    frames,
    runFrame() {
      const entry = frames.entries().next().value
      assert.ok(entry, '应存在已调度的动画帧')
      const [id, callback] = entry
      frames.delete(id)
      callback()
    },
    dispatchDocument(type) {
      for (const listener of documentListeners.get(type) || []) listener()
    },
    destroy() { destroy() },
  }
}

test('暂停或页面隐藏时不持续逐帧刷新进度，恢复播放才继续', () => {
  const harness = createHarness()
  assert.equal(harness.emitted.length, 1, '挂载时应立即同步一次当前位置')
  assert.equal(harness.frames.size, 0, '暂停时不应保留动画帧循环')

  harness.video.paused = false
  harness.video.dispatch('play')
  assert.equal(harness.frames.size, 1)
  harness.video.currentTime = 12.5
  harness.runFrame()
  assert.equal(harness.emitted.length, 2)
  assert.equal(harness.frames.size, 1, '播放中应继续调度下一帧')

  harness.video.paused = true
  harness.video.dispatch('pause')
  assert.equal(harness.frames.size, 0, '暂停事件必须停止动画帧循环')
  assert.equal(harness.emitted.length, 2, '位置未变化时不应重复写入进度条')

  harness.video.paused = false
  harness.video.dispatch('playing')
  assert.equal(harness.frames.size, 1)
  harness.document.hidden = true
  harness.dispatchDocument('visibilitychange')
  assert.equal(harness.frames.size, 0, '页面隐藏时必须停止动画帧循环')

  harness.document.hidden = false
  harness.dispatchDocument('visibilitychange')
  assert.equal(harness.frames.size, 1, '回到前台且仍在播放时恢复动画帧')

  harness.destroy()
  assert.equal(harness.frames.size, 0)
})
