const MEASURE_MS = 8000
const WARMUP_MS = 2200

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right)
  if (!sorted.length) return null
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function percentile(values, ratio) {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right)
  if (!sorted.length) return null
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)]
}

function summarize(stats) {
  const settled = stats.slice(2)
  return {
    windows: settled.length,
    flowBackends: [...new Set(settled.map(value => value.flowBackend).filter(Boolean))],
    fallbackReasons: [...new Set(settled.map(value => value.flowFallbackReason).filter(Boolean))],
    outputFpsMedian: median(settled.map(value => value.outputFps)),
    outputFpsMin: settled.length ? Math.min(...settled.map(value => value.outputFps)) : null,
    displayFpsMedian: median(settled.map(value => value.displayFps)),
    computeMsMedian: median(settled.map(value => value.computeMs)),
    computeMsP95: percentile(settled.map(value => value.computeMs), 0.95),
    frameIntervalP95Median: median(settled.map(value => value.frameIntervalP95Ms)),
    frameIntervalP99Median: median(settled.map(value => value.frameIntervalP99Ms)),
    contentHolds: settled.reduce((sum, value) => sum + (value.contentHolds || 0), 0),
    contentJumps: settled.reduce((sum, value) => sum + (value.contentJumps || 0), 0),
    contentBacksteps: settled.reduce((sum, value) => sum + (value.contentBacksteps || 0), 0),
    stallFrames: settled.reduce((sum, value) => sum + (value.stallFrames || 0), 0),
    missedPairs: settled.reduce((sum, value) => sum + (value.missedPairs || 0), 0),
    droppedSourceFrames: settled.reduce((sum, value) => sum + (value.droppedSourceFrames || 0), 0),
    effectiveProfiles: [...new Set(settled.map(value => value.effectiveProfile).filter(Boolean))],
  }
}

async function waitFor(check, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`等待超时：${label}`)
}

async function runMode(player, url, backend) {
  const {
    startRealtimeInterpolation,
    releaseInterpolationAudio,
  } = await import(`${location.origin}/src/video/realtimeInterpolation.ts`)
  const video = document.createElement('video')
  video.className = 'art-video'
  video.crossOrigin = 'anonymous'
  video.playsInline = true
  video.muted = true
  video.loop = true
  video.style.cssText = 'width:1280px;height:720px;object-fit:contain'
  player.append(video)
  const stats = []
  const errors = []
  video.pause()
  video.removeAttribute('src')
  video.load()
  video.src = `${url}${url.includes('?') ? '&' : '?'}ab=${backend}-${Date.now()}`
  video.load()
  await waitFor(() => video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA, 15000, backend + ' canplay')
  video.muted = true
  video.loop = true
  await video.play()
  let session
  try {
    session = await startRealtimeInterpolation(video, {
      enhance: true,
      profile: 'balanced',
      interpolation: true,
      targetFps: 120,
      interpolationDemand: 'always',
      interpolationDelay: 'adaptive',
      presentationAlignment: 'refresh',
      flowBackend: backend,
      onStats: value => stats.push(value),
      onError: value => errors.push(value),
    })
    await new Promise(resolve => setTimeout(resolve, WARMUP_MS + MEASURE_MS))
    return {
      backend,
      requestedBackend: backend,
      videoSize: [video.videoWidth, video.videoHeight],
      errors,
      stats,
      summary: summarize(stats),
    }
  } finally {
    session?.stop()
    releaseInterpolationAudio(video)
    video.pause()
    video.removeAttribute('src')
    video.load()
    video.remove()
  }
}

export async function run(videoUrl) {
  let stage = 'setup'
  const player = document.createElement('div')
  player.className = 'art-video-player'
  player.style.cssText = 'position:fixed;inset:0;background:#000;z-index:999999'
  document.body.replaceChildren(player)
  try {
    const runs = []
    for (const backend of ['cpu', 'webgpu']) {
      stage = backend
      runs.push(await runMode(player, videoUrl, backend))
    }
    return {
      size: runs[0].videoSize,
      runs,
      comparison: {
        cpu: runs.find(item => item.backend === 'cpu')?.summary ?? null,
        webgpu: runs.find(item => item.backend === 'webgpu')?.summary ?? null,
      },
    }
  } catch (error) {
    return {
      failure: {
        stage,
        detail: [error?.name, error?.message, error?.stack].filter(Boolean).join(' | ') || String(error),
      },
    }
  } finally {
    player.remove()
  }
}
