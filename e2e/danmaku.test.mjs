import test from 'node:test'
import assert from 'node:assert/strict'
import {
  danmakuUrl,
  installDanmaku,
  MAX_DANMAKU_PER_FRAME,
  MAX_VISIBLE_DANMAKU,
  parseDanmaku,
} from '../sanye_client/src/video/danmaku.ts'

test('parses and sanitizes DandanPlay-compatible JSON comments', () => {
  const comments = parseDanmaku(JSON.stringify({ comments: [
    { p: '3.5,1,16711680,user', m: ' 第一行\u0000\n第二行 ' },
    { p: '8,5,16777215,user', m: '顶部' },
    { time: 2, text: '独立字段', color: 65280, mode: 4 },
  ] }))
  assert.equal(comments.length, 3)
  assert.equal(comments[0].time, 2)
  assert.deepEqual(comments.map(comment => comment.text), ['独立字段', '第一行 第二行', '顶部'])
  assert.equal(comments.find(comment => comment.text === '第一行 第二行').color, '#ff0000')
  assert.equal(comments.find(comment => comment.text === '顶部').mode, 'top')
  assert.equal(comments.find(comment => comment.text === '独立字段').mode, 'bottom')
})

test('rejects malformed or empty read-only danmaku payloads', () => {
  assert.throws(() => parseDanmaku('{broken'), /格式无效/)
  assert.throws(() => parseDanmaku('{"comments":[]}'), /没有可显示评论/)
})

test('accepts only public HTTPS danmaku endpoints', () => {
  assert.equal(danmakuUrl('https://comments.example/video.json').hostname, 'comments.example')
  assert.throws(() => danmakuUrl('http://comments.example/video.json'), /公网 HTTPS/)
  assert.throws(() => danmakuUrl('https://127.0.0.1/comments.json'), /公网 HTTPS/)
  assert.throws(() => danmakuUrl('https://[::1]/comments.json'), /公网 HTTPS/)
  assert.throws(() => danmakuUrl('https://user:pass@comments.example/video.json'), /公网 HTTPS/)
})

test('旧弹幕请求的超时只取消自身，不能误杀后来请求', async () => {
  const original = {
    document: globalThis.document,
    matchMedia: globalThis.matchMedia,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    fetch: globalThis.fetch,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  }
  const timers = new Map()
  let timerId = 0
  const requests = []
  const layer = {
    className: '', children: [], setAttribute() {}, append() {}, replaceChildren() {}, remove() {},
  }
  const video = {
    currentTime: 0, paused: true, ended: false, seeking: false, playbackRate: 1,
    addEventListener() {}, removeEventListener() {},
  }
  globalThis.document = {
    hidden: false,
    createElement: () => layer,
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.requestAnimationFrame = () => 1
  globalThis.cancelAnimationFrame = () => {}
  globalThis.setTimeout = callback => { const id = ++timerId; timers.set(id, callback); return id }
  globalThis.clearTimeout = id => timers.delete(id)
  globalThis.fetch = (url, options) => new Promise((resolve, reject) => {
    requests.push({ url, signal: options.signal, resolve, reject })
  })
  try {
    const session = installDanmaku(video, { append() {} })
    const first = session.load('https://comments.example/one.json')
    const firstTimer = [...timers.entries()][0]
    const second = session.load('https://comments.example/two.json')
    assert.equal(requests[0].signal.aborted, true, '新请求应取消旧请求')
    assert.equal(requests[1].signal.aborted, false)

    timers.delete(firstTimer[0])
    firstTimer[1]()
    assert.equal(requests[1].signal.aborted, false, '旧请求超时不得中止当前请求')

    requests[1].resolve(new Response(JSON.stringify({ comments: [{ time: 1, text: '新弹幕' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))
    assert.equal(await second, 1)

    const third = session.load('https://comments.example/three.json')
    session.clear()
    assert.equal(requests[2].signal.aborted, true, '关闭弹幕必须中止当前读取')
    assert.equal(await Promise.race([
      third.then(() => 'resolved', () => 'rejected'),
      Promise.resolve('pending'),
    ]), 'pending')
    session.destroy()
    void first
  } finally {
    globalThis.document = original.document
    globalThis.matchMedia = original.matchMedia
    globalThis.requestAnimationFrame = original.requestAnimationFrame
    globalThis.cancelAnimationFrame = original.cancelAnimationFrame
    globalThis.fetch = original.fetch
    globalThis.setTimeout = original.setTimeout
    globalThis.clearTimeout = original.clearTimeout
  }
})

test('暂停、拖动和隐藏页面时停止弹幕动画帧，恢复播放后再继续', async () => {
  const original = {
    document: globalThis.document,
    matchMedia: globalThis.matchMedia,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    fetch: globalThis.fetch,
  }
  const videoListeners = new Map()
  const documentListeners = new Map()
  const frames = new Map()
  let frameId = 0
  let animationPlays = 0
  let animationPauses = 0
  const layer = {
    className: '', children: [], setAttribute() {}, append() {}, replaceChildren() {}, remove() {},
  }
  const video = {
    currentTime: 0, paused: true, ended: false, seeking: false, playbackRate: 1,
    addEventListener(type, listener) { videoListeners.set(type, listener) },
    removeEventListener(type) { videoListeners.delete(type) },
  }
  globalThis.document = {
    hidden: false,
    createElement: () => layer,
    addEventListener(type, listener) { documentListeners.set(type, listener) },
    removeEventListener(type) { documentListeners.delete(type) },
  }
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.requestAnimationFrame = callback => { const id = ++frameId; frames.set(id, callback); return id }
  globalThis.cancelAnimationFrame = id => frames.delete(id)
  globalThis.fetch = async () => new Response(JSON.stringify({ comments: [{ time: 10, text: '稍后弹幕' }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
  try {
    const session = installDanmaku(video, { append() {} })
    assert.equal(frames.size, 0, '暂停时不得运行弹幕动画帧')
    video.paused = false
    videoListeners.get('playing')()
    assert.equal(frames.size, 0, '没有弹幕数据时播放也不得运行帧循环')
    video.paused = true
    videoListeners.get('pause')()
    await session.load('https://comments.example/later.json')
    assert.equal(frames.size, 0, '没有播放时载入弹幕也不得启动帧循环')
    layer.children = [{ getAnimations: () => [{ play: () => { animationPlays++ }, pause: () => { animationPauses++ } }] }]

    video.paused = false
    videoListeners.get('playing')()
    assert.equal(frames.size, 1)
    assert.equal(animationPlays, 1)
    const first = [...frames.entries()][0]
    frames.delete(first[0])
    first[1]()
    assert.equal(frames.size, 1, '播放时只保留一个动画帧回调')

    video.paused = true
    videoListeners.get('pause')()
    assert.equal(frames.size, 0)
    assert.equal(animationPauses, 1)

    video.paused = false
    videoListeners.get('play')()
    assert.equal(frames.size, 1)
    document.hidden = true
    documentListeners.get('visibilitychange')()
    assert.equal(frames.size, 0, '隐藏页面时必须停止动画帧')
    assert.equal(animationPauses, 2)
    document.hidden = false
    documentListeners.get('visibilitychange')()
    assert.equal(frames.size, 1)
    assert.equal(animationPlays, 3)

    video.seeking = true
    videoListeners.get('seeking')()
    assert.equal(frames.size, 0, '定位中必须停止动画帧')
    assert.equal(animationPauses, 3)
    video.seeking = false
    videoListeners.get('seeked')()
    assert.equal(frames.size, 1)
    assert.equal(animationPlays, 4)
    video.currentTime = 20
    const exhausted = [...frames.entries()][0]
    frames.delete(exhausted[0])
    exhausted[1]()
    assert.equal(frames.size, 0, '全部弹幕过完后必须停止帧循环')

    session.destroy()
    assert.equal(frames.size, 0)
    assert.equal(videoListeners.size, 0)
    assert.equal(documentListeners.size, 0)
  } finally {
    globalThis.document = original.document
    globalThis.matchMedia = original.matchMedia
    globalThis.requestAnimationFrame = original.requestAnimationFrame
    globalThis.cancelAnimationFrame = original.cancelAnimationFrame
    globalThis.fetch = original.fetch
  }
})

test('高密度弹幕按帧限额显示，并限制同时在屏数量', async () => {
  const original = {
    document: globalThis.document,
    matchMedia: globalThis.matchMedia,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    fetch: globalThis.fetch,
  }
  const frames = new Map()
  const videoListeners = new Map()
  let frameId = 0
  const layer = {
    className: '', children: [], setAttribute() {},
    get childElementCount() { return this.children.length },
    append(item) { this.children.push(item) },
    replaceChildren() { this.children = [] },
    remove() {},
  }
  const makeItem = () => ({
    className: '', textContent: '', style: {}, offsetWidth: 120,
    animate() { return { playbackRate: 1, finished: new Promise(() => {}) } },
  })
  const video = {
    currentTime: 1, paused: true, ended: false, seeking: false, playbackRate: 1,
    addEventListener(type, listener) { videoListeners.set(type, listener) },
    removeEventListener(type) { videoListeners.delete(type) },
  }
  globalThis.document = {
    hidden: false,
    createElement: tag => tag === 'span' ? makeItem() : layer,
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.requestAnimationFrame = callback => { const id = ++frameId; frames.set(id, callback); return id }
  globalThis.cancelAnimationFrame = id => frames.delete(id)
  globalThis.fetch = async () => new Response(JSON.stringify({
    comments: Array.from({ length: MAX_VISIBLE_DANMAKU + 20 }, (_, index) => ({ time: 1, text: `弹幕 ${index}` })),
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  try {
    const session = installDanmaku(video, { append() {} })
    await session.load('https://comments.example/dense.json')
    video.paused = false
    videoListeners.get('playing')()

    const first = [...frames.entries()][0]
    frames.delete(first[0])
    first[1]()
    assert.equal(layer.children.length, MAX_DANMAKU_PER_FRAME, '单帧只能准入固定数量')

    while (frames.size) {
      const [id, callback] = [...frames.entries()][0]
      frames.delete(id)
      callback()
    }
    assert.equal(layer.children.length, MAX_VISIBLE_DANMAKU, '同时在屏弹幕不得超过上限')
    session.destroy()
  } finally {
    globalThis.document = original.document
    globalThis.matchMedia = original.matchMedia
    globalThis.requestAnimationFrame = original.requestAnimationFrame
    globalThis.cancelAnimationFrame = original.cancelAnimationFrame
    globalThis.fetch = original.fetch
  }
})
