const settings = globalThis.__sanyeLongPlaySettings

function summarize(stats) {
  const sum = key => stats.reduce((total, value) => total + (Number.isFinite(value[key]) ? value[key] : 0), 0)
  const sorted = key => stats.map(value => value[key]).filter(Number.isFinite).sort((left, right) => left - right)
  const percentile = (key, ratio) => {
    const values = sorted(key)
    return values.length ? values[Math.min(values.length - 1, Math.ceil(values.length * ratio) - 1)] : null
  }
  return {
    windows: stats.length,
    outputFpsP50: percentile('outputFps', 0.5),
    outputFpsP95: percentile('outputFps', 0.95),
    computeMsP95: percentile('computeMs', 0.95),
    frameIntervalP95: percentile('frameIntervalP95Ms', 0.95),
    contentHolds: sum('contentHolds'),
    contentJumps: sum('contentJumps'),
    contentBacksteps: sum('contentBacksteps'),
    stallFrames: sum('stallFrames'),
    droppedSourceFrames: sum('droppedSourceFrames'),
    flowBackends: [...new Set(stats.map(value => value.flowBackend).filter(Boolean))],
    fallbackReasons: [...new Set(stats.map(value => value.flowFallbackReason).filter(Boolean))],
  }
}

function waitFor(check, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const started = performance.now()
    const tick = () => {
      if (check()) { resolve(); return }
      if (performance.now() - started > timeoutMs) { reject(new Error(`等待超时：${label}`)); return }
      setTimeout(tick, 100)
    }
    tick()
  })
}

function waitSeek(video, target) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('定位超时')), 8000)
    const done = () => { clearTimeout(timer); video.removeEventListener('seeked', done); resolve() }
    video.addEventListener('seeked', done, { once: true })
    video.currentTime = target
  })
}

export async function run(videoUrl) {
  const durationMs = Math.max(10_000, settings.durationMs)
  const sampleMs = Math.max(5_000, settings.sampleMs)
  const { startRealtimeInterpolation, releaseInterpolationAudio } = await import(`${location.origin}/src/video/realtimeInterpolation.ts`)
  const player = document.createElement('div')
  player.className = 'art-video-player'
  player.style.cssText = 'position:fixed;inset:0;background:#000;z-index:999999'
  document.body.replaceChildren(player)
  const video = document.createElement('video')
  video.className = 'art-video'
  video.crossOrigin = 'anonymous'
  video.muted = true
  video.loop = true
  video.playsInline = true
  video.style.cssText = 'width:1280px;height:720px;object-fit:contain'
  player.append(video)
  const stats = []
  const errors = []
  const samples = []
  let session
  try {
    video.src = videoUrl
    video.load()
    await waitFor(() => video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA, 20_000, '首帧')
    await video.play()
    session = await startRealtimeInterpolation(video, {
      enhance: true,
      profile: 'balanced',
      interpolation: true,
      targetFps: 120,
      interpolationDemand: 'always',
      interpolationDelay: 'adaptive',
      presentationAlignment: 'refresh',
      flowBackend: 'cpu',
      onStats: value => stats.push(value),
      onError: value => errors.push(value),
    })
    const deadline = performance.now() + durationMs
    let nextSample = performance.now()
    while (performance.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, Math.min(1_000, Math.max(0, deadline - performance.now()))))
      if (performance.now() < nextSample) continue
      nextSample += sampleMs
      const memory = performance.memory
      samples.push({
        atMs: Math.round(durationMs - (deadline - performance.now())),
        currentTime: video.currentTime,
        paused: video.paused,
        readyState: video.readyState,
        bufferedAhead: video.buffered.length ? Math.max(0, video.buffered.end(video.buffered.length - 1) - video.currentTime) : 0,
        usedJsHeapBytes: Number(memory?.usedJSHeapSize) || null,
        totalJsHeapBytes: Number(memory?.totalJSHeapSize) || null,
      })
    }
    const seeks = []
    for (let index = 0; index < 20; index += 1) {
      const target = Math.max(0, Math.min(video.duration - 1, video.duration * ((index + 1) / 21)))
      const started = performance.now()
      await waitSeek(video, target)
      seeks.push({ target, milliseconds: performance.now() - started })
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    return {
      durationMs,
      sampleMs,
      video: { width: video.videoWidth, height: video.videoHeight, sourceDuration: video.duration },
      errors,
      samples,
      seeks,
      windows: summarize(stats),
      final: {
        paused: video.paused,
        error: video.error ? { code: video.error.code, message: video.error.message } : null,
        usedJsHeapBytes: Number(performance.memory?.usedJSHeapSize) || null,
      },
    }
  } catch (error) {
    return { failure: [error?.name, error?.message, error?.stack].filter(Boolean).join(' | ') || String(error), stats: stats.slice(-3), errors }
  } finally {
    session?.stop()
    releaseInterpolationAudio(video)
    video.pause()
    video.removeAttribute('src')
    video.load()
    player.remove()
  }
}
