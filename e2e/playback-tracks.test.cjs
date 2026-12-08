const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')

const ts = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))('typescript')
const source = readFileSync(path.resolve(__dirname, '../sanye_client/src/video/playbackTracks.ts'), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function loadSaved(initial = '{}') {
  const values = new Map([['sanye:playback:tracks:v1', initial]])
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: () => ({}),
    window: { localStorage },
    JSON,
  })
  return { api: module.exports, values }
}

test('HLS 音轨和字幕标签可读且重复名称可区分', () => {
  const { api } = loadSaved()
  const options = api.playbackTrackOptions([
    { lang: 'ja', name: 'Main' },
    { lang: 'zh-CN', name: 'Main' },
    { lang: 'zh-TW', name: 'Main' },
    { lang: 'zh-CN', name: 'Main' },
  ])
  assert.deepEqual(options.map(option => option.label), ['日语 · Main', '中文 · Main', '中文 · Main 2', '中文 · Main 3'])
  assert.equal(options[1].language, '中文')
  assert.equal(new Set(options.map(option => option.key)).size, options.length)
  assert.equal(options[1].key, 'zh-cn|main|中文')
  assert.equal(api.playbackLanguageLabel('fr-CA'), '法语')
  assert.equal(api.playbackLanguageLabel('pt_BR'), '葡萄牙语')
})

test('跨集优先精确命中上次轨道，轨道消失时按语言回退，字幕可明确关闭', () => {
  const { api } = loadSaved()
  const options = api.playbackTrackOptions([
    { lang: 'ja', label: 'Japanese' },
    { lang: 'zh', label: 'Chinese' },
  ])
  assert.equal(api.choosePlaybackTrack(options, options[1].key), options[1].index)
  assert.equal(api.choosePlaybackTrack(options, 'missing', 'ja'), options[0].index)
  assert.equal(api.choosePlaybackTrack(options, null), -1)
})

test('轨道偏好按作品保存，关闭字幕状态不会退化成自动开启', () => {
  const { api, values } = loadSaved()
  api.savePlaybackTrackPreference('your-name', { audio: 'ja|main|日语', subtitle: null })
  assert.equal(JSON.stringify(api.readPlaybackTrackPreference('your-name')),
    JSON.stringify({ audio: 'ja|main|日语', subtitle: null }))
  api.savePlaybackTrackPreference('your-name', { subtitle: 'zh|简中|中文' })
  assert.equal(JSON.stringify(api.readPlaybackTrackPreference('your-name')),
    JSON.stringify({ audio: 'ja|main|日语', subtitle: 'zh|简中|中文' }))
  assert.match(values.get('sanye:playback:tracks:v1'), /your-name/)
})

test('PC HLS 清单把音轨和字幕选择接入播放器控件并保存明确选择', () => {
  const { api } = loadSaved('{"your-name":{"audio":"ja|main|日语","subtitle":"zh|简中|中文"}}')
  const source = readFileSync(path.resolve(__dirname, '../sanye_client/src/views/animeDetailView.vue'), 'utf8')
  const start = source.indexOf('function applyHlsTracks(')
  const body = source.slice(start, source.indexOf('function updateAnime4KControl', start))
  const saved = []
  const controls = []
  const removed = []
  let overlayRefreshes = 0
  const player = {
    controls: {
      update(control) { controls.push(control) },
      remove(name) { removed.push(name) },
    },
    notice: { show: '' },
  }
  const hls = {
    audioTracks: [{ lang: 'ja', name: 'Main' }, { lang: 'zh', name: 'Main' }],
    subtitleTracks: [{ lang: 'zh-CN', name: '简体' }, { lang: 'zh-TW', name: '繁體' }],
    audioTrack: -1,
    subtitleTrack: -1,
    subtitleDisplay: false,
  }
  const scope = { playbackTrackOptions: api.playbackTrackOptions, choosePlaybackTrack: api.choosePlaybackTrack,
    readPlaybackTrackPreference: api.readPlaybackTrackPreference,
    savePlaybackTrackPreference: (scopeName, update) => saved.push({ scope: scopeName, update }),
    player, hls, playerRequestVersion: 1, artHls: hls,
    clearLocalSubtitle: () => {},
    subtitleOverlay: { refresh: () => { overlayRefreshes += 1 } } }
  vm.createContext(scope)
  vm.runInContext(ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope)
  scope.applyHlsTracks(player, hls, 1, 'your-name')
  assert.equal(hls.audioTrack, 0)
  assert.equal(hls.subtitleTrack, 0)
  assert.equal(hls.subtitleDisplay, true)
  assert.deepEqual(controls.map(control => control.name), ['audioTrack', 'subtitleTrack'])
  controls[0].onSelect({ value: 1 })
  controls[1].onSelect({ value: -1 })
  assert.equal(saved.length, 2)
  assert.equal(saved[0].scope, 'your-name')
  assert.equal(saved[0].update.audio, 'zh|main|中文')
  assert.equal(saved[1].scope, 'your-name')
  assert.equal(saved[1].update.subtitle, null)
  hls.audioTrack = 1
  hls.subtitleTrack = -1
  scope.applyHlsTracks(player, hls, 1, 'your-name', false)
  assert.equal(hls.audioTrack, 1)
  assert.equal(hls.subtitleTrack, -1)
  assert.equal(overlayRefreshes, 2)
})

test('安卓 WebView 清单解析后恢复音轨，字幕保持关闭且不显示入口', () => {
  const { api } = loadSaved('{"your-name":{"audio":"ja|main|日语","subtitle":"zh|简体|中文"}}')
  const source = readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/androidApp.vue'), 'utf8')
  const start = source.indexOf('function playbackTrackScope')
  const end = source.indexOf('function fallbackKey', start)
  assert.ok(start >= 0 && end > start, '应能从安卓页面定位轨道处理函数')
  const body = source.slice(start, end)
  const calls = []
  let overlayRefreshes = 0
  const scope = {
    hls: {
      audioTracks: [{ lang: 'ja', name: 'Main' }, { lang: 'zh', name: 'Main' }],
      subtitleTracks: [{ lang: 'zh', name: '简体' }],
      audioTrack: -1,
      subtitleTrack: -1,
      subtitleDisplay: false,
    },
    selected: { value: { title: 'your-name' } }, sourcePreview: { value: null }, activeEpisodeTitle: { value: '' },
    audioTracks: { value: [] }, subtitleTracks: { value: [] },
    selectedAudioTrack: { value: -1 }, selectedSubtitleTrack: { value: -1 },
    playbackTrackOptions: api.playbackTrackOptions, choosePlaybackTrack: api.choosePlaybackTrack,
    readPlaybackTrackPreference: api.readPlaybackTrackPreference,
    savePlaybackTrackPreference: (scopeName, update) => calls.push({ scope: scopeName, update }),
    titleKey: value => value,
    showQualityNotice: message => calls.push({ message }),
    clearLocalSubtitle: () => {},
    subtitleOverlay: { refresh: () => { overlayRefreshes += 1 } },
  }
  vm.createContext(scope)
  vm.runInContext(ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope)
  scope.applyPlaybackTracks()
  assert.equal(scope.hls.audioTrack, 0)
  assert.equal(scope.hls.subtitleTrack, -1)
  assert.equal(scope.hls.subtitleDisplay, false)
  assert.equal(scope.selectedAudioTrack.value, 0)
  assert.equal(scope.selectedSubtitleTrack.value, -1)
  scope.changeAudioTrack(1)
  const updates = calls.filter(item => item.update)
  assert.equal(updates.length, 1)
  assert.equal(updates[0].scope, 'your-name')
  assert.equal(updates[0].update.audio, 'zh|main|中文')
  assert.equal(calls.filter(item => item.update?.subtitle).length, 0)
  assert.equal(overlayRefreshes, 0)
  scope.hls.audioTrack = 1
  scope.hls.subtitleTrack = -1
  scope.applyPlaybackTracks(false)
  assert.equal(scope.hls.audioTrack, 1)
  assert.equal(scope.hls.subtitleTrack, -1)
  assert.equal(scope.hls.subtitleDisplay, false)
})

test('PC 与安卓都监听延迟到达的音轨和字幕轨，并保留当前选择', () => {
  const pc = readFileSync(path.resolve(__dirname, '../sanye_client/src/views/animeDetailView.vue'), 'utf8')
  const android = readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/androidApp.vue'), 'utf8')
  const policy = readFileSync(path.resolve(__dirname, '../sanye_client/src/video/hlsPlaybackPolicy.ts'), 'utf8')
  for (const source of [pc, android]) {
    assert.match(source, /AUDIO_TRACKS_UPDATED/)
    assert.match(source, /SUBTITLE_TRACKS_UPDATED/)
    assert.match(source, /refreshDynamicTracks[\s\S]{0,800}?false/)
  }
  assert.match(policy, /startLevel:\s*0/)
})

test('PC 没有内嵌轨道时不会因删除不存在的 ArtPlayer 控件中断清单启动', () => {
  const { api } = loadSaved()
  const source = readFileSync(path.resolve(__dirname, '../sanye_client/src/views/animeDetailView.vue'), 'utf8')
  const start = source.indexOf('function applyHlsTracks(')
  const body = source.slice(start, source.indexOf('function updateAnime4KControl', start))
  const player = {
    controls: { update() {}, remove() { throw new Error("Can't find control") } },
    notice: { show: '' },
  }
  const hls = { audioTracks: [], subtitleTracks: [], audioTrack: -1, subtitleTrack: -1, subtitleDisplay: false }
  const scope = {
    playbackTrackOptions: api.playbackTrackOptions, choosePlaybackTrack: api.choosePlaybackTrack,
    readPlaybackTrackPreference: api.readPlaybackTrackPreference, savePlaybackTrackPreference() {},
    player, hls, playerRequestVersion: 1, artHls: hls, subtitleOverlay: null,
  }
  vm.createContext(scope)
  vm.runInContext(ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope)
  assert.doesNotThrow(() => scope.applyHlsTracks(player, hls, 1, 'single-track'))
})
