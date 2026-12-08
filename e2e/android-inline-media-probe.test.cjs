const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')

const ts = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))('typescript')
const source = fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/inlineMediaLoader.ts'), 'utf8')

function load(read, available = true) {
  const exports = {}
  const capacitor = {
    Capacitor: {
      isNativePlatform: () => true,
      isPluginAvailable: name => available && name === 'SanyeMediaFetch',
    },
    registerPlugin: () => ({ read, cancel: async () => {} }),
  }
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(compiled, {
    exports,
    module: { exports },
    require(name) {
      if (name === '@capacitor/core') return capacitor
      throw new Error(`Unexpected import: ${name}`)
    },
    URL,
    atob,
    performance,
    setTimeout,
    clearTimeout,
    console,
  })
  return exports
}

const encoded = text => Buffer.from(text, 'utf8').toString('base64')

test('安卓原生媒体桥后台读取 HLS 主清单与子清单，不读取视频分片', async () => {
  const reads = []
  const api = load(async options => {
    reads.push(options.url)
    const data = options.url.endsWith('/child.m3u8')
      ? '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:5\n#EXT-X-ENDLIST\n'
      : '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1200000\nchild.m3u8\n'
    return { data: encoded(data), url: options.url, status: 200, elapsedMs: 5 }
  })
  const result = await api.probeInlineMedia(
    'https://media.example/master.m3u8',
    'application/vnd.apple.mpegurl',
    { Referer: 'https://source.example/' },
  )
  assert.equal(result.supported, true)
  assert.equal(result.reachable, true)
  assert.deepEqual(reads, ['https://media.example/master.m3u8', 'https://media.example/child.m3u8'])
})

test('无效清单保持不可达，缺少原生桥时明确标记不支持', async () => {
  const invalid = load(async options => ({
    data: encoded('<html>拦截页面</html>'),
    url: options.url,
    status: 200,
    elapsedMs: 1,
  }))
  const failed = await invalid.probeInlineMedia('https://media.example/video.m3u8', 'application/vnd.apple.mpegurl')
  assert.equal(failed.supported, true)
  assert.equal(failed.reachable, false)
  assert.equal(failed.reason, 'invalid-manifest')

  const unavailable = load(async () => { throw new Error('不应调用') }, false)
  const missing = await unavailable.probeInlineMedia('https://media.example/video.m3u8', 'application/vnd.apple.mpegurl')
  assert.equal(missing.supported, false)
  assert.equal(missing.reachable, false)
  assert.equal(missing.reason, 'bridge-unavailable')
})
