const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { createServer } = require('node:http')
const path = require('node:path')
const { createRequire } = require('node:module')
const { chromium } = require('playwright')

const clientRequire = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))
const ts = clientRequire('typescript')
const source = readFileSync(path.resolve(__dirname, '../sanye_client/src/video/subtitleOverlay.ts'), 'utf8')
const moduleSource = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText
const animeCss = readFileSync(path.resolve(__dirname, '../sanye_client/src/styles.css'), 'utf8')
const androidCss = readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/android.css'), 'utf8')

async function serveFixture() {
  const server = createServer((request, response) => {
    if (request.url === '/subtitleOverlay.js') {
      response.setHeader('content-type', 'text/javascript')
      response.end(moduleSource)
      return
    }
    response.setHeader('content-type', 'text/html; charset=utf-8')
    response.end(`<!doctype html>
      <style>${animeCss}\n${androidCss}\n.art-video-player{position:relative;width:640px;height:360px}
      .android-player-stage{width:100%;height:250px;background:#000}</style>
      <div class="anime-player-frame"><div id="pc" class="art-video-player"><video></video></div></div>
      <div class="android-app" data-theme="dark"><div id="android" class="android-player-stage">
        <div class="android-player-controls"><div id="tracksMenu" class="android-player-menu" aria-label="音轨与字幕选项">
          <div class="android-player-list-group"><h4>音轨</h4>
            <button class="android-player-list-item">中文 · 主音轨这是一个很长的轨道名称</button>
            <button class="android-player-list-item">日语 · 主音轨</button>
          </div>
        </div></div>
      </div></div>`)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) }
}

test('增强画布启用时字幕仍可见，cue 更新与销毁不残留 DOM', async () => {
  const fixture = await serveFixture()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 700 } })
    await page.goto(fixture.origin)
    const result = await page.evaluate(async () => {
      const { installSubtitleOverlay } = await import('/subtitleOverlay.js')
      const video = document.querySelector('#pc video')
      const host = document.querySelector('#pc')
      const cueListeners = new Set()
      const track = {
        mode: 'showing',
        activeCues: [{ text: '<i>第一行</i><br>第二行 &amp; 内容' }],
        addEventListener(type, listener) {
          if (type === 'cuechange') cueListeners.add(listener)
        },
        removeEventListener(type, listener) {
          if (type === 'cuechange') cueListeners.delete(listener)
        },
      }
      const textTracks = {
        0: track,
        length: 1,
        addEventListener() {},
        removeEventListener() {},
      }
      Object.defineProperty(video, 'textTracks', { configurable: true, value: textTracks })
      const session = installSubtitleOverlay(video, host)
      await Promise.resolve()
      const overlay = host.querySelector('.sanye-subtitle-overlay')
      const initial = {
        text: overlay.textContent,
        opacity: getComputedStyle(overlay).opacity,
      }
      host.classList.add('sanye-realtime-interpolation-active')
      const activeOpacity = getComputedStyle(overlay).opacity
      host.classList.add('sanye-media-pending')
      const pendingOpacity = getComputedStyle(overlay).opacity
      host.classList.remove('sanye-media-pending')
      track.activeCues = [{ text: '换轨后的字幕' }]
      for (const listener of cueListeners) listener(new Event('cuechange'))
      await Promise.resolve()
      const changedText = overlay.textContent
      session.destroy()
      return {
        initial,
        activeOpacity,
        pendingOpacity,
        changedText,
        remains: Boolean(host.querySelector('.sanye-subtitle-overlay')),
        listeners: cueListeners.size,
      }
    })
    assert.equal(result.initial.text, '第一行\n第二行 & 内容')
    assert.equal(result.initial.opacity, '0')
    assert.equal(result.activeOpacity, '1')
    assert.equal(result.pendingOpacity, '0')
    assert.equal(result.changedText, '换轨后的字幕')
    assert.equal(result.remains, false)
    assert.equal(result.listeners, 0)
  } finally {
    await browser.close()
    await fixture.close()
  }
})

test('轨道菜单在 320 与 390 宽度下不越界，长名称可换行且保持 40px 命中区', async () => {
  const fixture = await serveFixture()
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.goto(fixture.origin)
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 })
      const geometry = await page.evaluate(() => {
        const stage = document.querySelector('#android')
        stage.classList.add('sanye-realtime-interpolation-active')
        const menu = document.querySelector('#tracksMenu')
        const item = menu.querySelector('.android-player-list-item')
        const menuRect = menu.getBoundingClientRect()
        const itemRect = item.getBoundingClientRect()
        return {
          left: menuRect.left,
          right: menuRect.right,
          width: menuRect.width,
          itemHeight: itemRect.height,
          itemWhiteSpace: getComputedStyle(item).whiteSpace,
          itemOverflowWrap: getComputedStyle(item).overflowWrap,
        }
      })
      assert.ok(geometry.left >= 0 && geometry.right <= width, `${width}px 下轨道菜单越界：${JSON.stringify(geometry)}`)
      assert.ok(geometry.width >= 200 && geometry.width <= width - 16, `${width}px 下轨道菜单宽度异常：${JSON.stringify(geometry)}`)
      assert.ok(geometry.itemHeight >= 40, `${width}px 下轨道命中区不足 40px：${JSON.stringify(geometry)}`)
      assert.equal(geometry.itemWhiteSpace, 'normal')
      assert.ok(['anywhere', 'break-word'].includes(geometry.itemOverflowWrap))
    }
  } finally {
    await browser.close()
    await fixture.close()
  }
})
