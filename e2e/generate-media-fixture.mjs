import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DURATION_MS = 8_000

function topLevelMp4Boxes(buffer) {
  const boxes = []
  let offset = 0
  while (offset + 8 <= buffer.length) {
    let size = buffer.readUInt32BE(offset)
    const type = buffer.toString('latin1', offset + 4, offset + 8)
    let header = 8
    if (size === 1) {
      if (offset + 16 > buffer.length) break
      size = Number(buffer.readBigUInt64BE(offset + 8))
      header = 16
    } else if (size === 0) {
      size = buffer.length - offset
    }
    if (size < header || offset + size > buffer.length) break
    boxes.push({ type, offset, size })
    offset += size
  }
  return boxes
}

/**
 * MediaRecorder 输出 fragmented MP4。把首个 moof 前的 ftyp/moov 作为初始化段，
 * 每个 moof+mdat 作为独立媒体段，既能验证真实分段请求，也不依赖外部 ffmpeg。
 */
function splitFragmentedMp4(buffer) {
  const boxes = topLevelMp4Boxes(buffer)
  const firstMedia = boxes.find(box => box.type === 'moof')
  if (!firstMedia) throw new Error('MP4 夹具缺少 moof，无法生成 DASH 分段')
  const mediaStarts = boxes.filter(box => box.type === 'moof').map(box => box.offset)
  const initialization = buffer.subarray(0, mediaStarts[0])
  const segments = mediaStarts.map((start, index) => buffer.subarray(start, mediaStarts[index + 1] ?? buffer.length))
  if (!boxes.some(box => box.type === 'moov') || segments.length < 2) {
    throw new Error('MP4 未形成可验证的初始化段和多个媒体段')
  }
  return { initialization, segments }
}

function mp4Timescale(buffer) {
  const offset = buffer.indexOf('mdhd')
  if (offset < 0 || offset + 28 > buffer.length) throw new Error('MP4 初始化段缺少 mdhd')
  return buffer[offset + 4] === 1
    ? buffer.readUInt32BE(offset + 24)
    : buffer.readUInt32BE(offset + 16)
}

function segmentStart(buffer) {
  const offset = buffer.indexOf('tfdt')
  if (offset < 0 || offset + 12 > buffer.length) throw new Error('MP4 媒体段缺少 tfdt')
  return buffer[offset + 4] === 1
    ? Number(buffer.readBigUInt64BE(offset + 8))
    : buffer.readUInt32BE(offset + 8)
}

function mediaRecorderScript() {
  return async ({ mimeType, kind, durationMs, frequency }) => {
    const audioContext = new AudioContext()
    if (audioContext.state !== 'running') await audioContext.resume()
    let oscillator
    let stream
    let drawFrame = () => {}
    if (kind === 'video') {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const context = canvas.getContext('2d')
      if (!context) throw new Error('测试画布不可用')
      const videoStream = canvas.captureStream(30)
      const started = performance.now()
      drawFrame = () => {
        const elapsed = performance.now() - started
        context.fillStyle = elapsed >= durationMs / 2 ? '#214d63' : '#142d43'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.fillStyle = '#eaf2c4'
        context.fillRect(24 + (elapsed % 2_600) / 20, 54, 70, 72)
        context.fillStyle = '#e77d65'
        context.font = 'bold 24px sans-serif'
        context.fillText(`${(elapsed / 1000).toFixed(1)}s`, 220, 36)
      }
      drawFrame()
      if (Number.isFinite(frequency)) {
        oscillator = audioContext.createOscillator()
        const gain = audioContext.createGain()
        const destination = audioContext.createMediaStreamDestination()
        oscillator.frequency.value = frequency
        gain.gain.value = 0.025
        oscillator.connect(gain).connect(destination)
        oscillator.start()
        stream = new MediaStream([...videoStream.getVideoTracks(), ...destination.stream.getAudioTracks()])
      } else {
        stream = videoStream
      }
    } else {
      oscillator = audioContext.createOscillator()
      const gain = audioContext.createGain()
      const destination = audioContext.createMediaStreamDestination()
      oscillator.frequency.value = frequency
      gain.gain.value = 0.025
      oscillator.connect(gain).connect(destination)
      oscillator.start()
      stream = destination.stream
    }
    if (kind === 'audio' && stream.getAudioTracks().length !== 1) throw new Error('浏览器未提供音频轨')
    if (kind === 'video' && stream.getVideoTracks().length !== 1) throw new Error('浏览器未提供视频轨')
    if (Number.isFinite(frequency) && stream.getAudioTracks().length !== 1) throw new Error('浏览器未提供音频轨')
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 320_000,
      audioBitsPerSecond: 64_000,
    })
    const chunks = []
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    const stopped = new Promise(resolve => { recorder.onstop = resolve })
    recorder.start(1_000)
    const startedAt = performance.now()
    const animation = () => {
      drawFrame()
      if (performance.now() - startedAt < durationMs) requestAnimationFrame(animation)
    }
    if (kind === 'video') requestAnimationFrame(animation)
    await new Promise(resolve => setTimeout(resolve, durationMs))
    recorder.stop()
    await stopped
    oscillator?.stop()
    for (const track of stream.getTracks()) track.stop()
    await audioContext.close()
    const bytes = new Uint8Array(await new Blob(chunks, { type: mimeType }).arrayBuffer())
    let binary = ''
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
    }
    return btoa(binary)
  }
}

async function recordFixture(page, { mimeType, kind, frequency, durationMs = DURATION_MS }) {
  const record = mediaRecorderScript()
  const base64 = await page.evaluate(record, { mimeType, kind, durationMs, frequency })
  return Buffer.from(base64, 'base64')
}

async function writeMp4Fixture(output, page, { name, mimeType, frequency, durationMs }) {
  const source = await recordFixture(page, {
    mimeType,
    kind: frequency === undefined ? 'video' : 'audio',
    frequency,
    durationMs,
  })
  const split = splitFragmentedMp4(source)
  const timescale = mp4Timescale(split.initialization)
  const starts = split.segments.map(segmentStart)
  const basename = name.replace(/[^a-z0-9_-]/gi, '-')
  await writeFile(path.join(output, `${basename}-init.mp4`), split.initialization)
  const segmentNames = []
  for (let index = 0; index < split.segments.length; index++) {
    const segmentName = `${basename}-${index + 1}.m4s`
    segmentNames.push(segmentName)
    await writeFile(path.join(output, segmentName), split.segments[index])
  }
  return {
    segmentNames,
    count: split.segments.length,
    bytes: source.length,
    durationMs,
    timescale,
    starts,
  }
}

function segmentTemplate(name, segment) {
  const finalStart = segment.starts.at(-1) ?? 0
  const finalDuration = Math.max(1, Math.round(segment.durationMs * segment.timescale / 1000) - finalStart)
  const timeline = segment.starts.map((start, index) => {
    const end = segment.starts[index + 1] ?? finalStart + finalDuration
    return `<S t="${start}" d="${end - start}"/>`
  }).join('')
  return `<SegmentTemplate timescale="${segment.timescale}" initialization="${name}-init.mp4"
          media="${name}-$Number$.m4s" startNumber="1"><SegmentTimeline>${timeline}</SegmentTimeline></SegmentTemplate>`
}

function splitWebmClusters(buffer) {
  const clusterId = Buffer.from([0x1f, 0x43, 0xb6, 0x75])
  const starts = []
  let offset = 0
  while (offset < buffer.length) {
    const found = buffer.indexOf(clusterId, offset)
    if (found < 0) break
    starts.push(found)
    offset = found + clusterId.length
  }
  if (!starts.length || starts[0] === 0) throw new Error('WebM 夹具缺少可分离的 Cluster')
  return {
    initialization: buffer.subarray(0, starts[0]),
    segments: starts.map((start, index) => buffer.subarray(start, starts[index + 1] ?? buffer.length)),
  }
}

async function writeWebmFixture(output, page, durationMs) {
  const source = await recordFixture(page, {
    mimeType: 'video/webm;codecs=vp9,opus',
    kind: 'video',
    frequency: 330,
    durationMs,
  })
  const split = splitWebmClusters(source)
  await writeFile(path.join(output, 'webm-init.webm'), split.initialization)
  const segmentNames = []
  for (let index = 0; index < split.segments.length; index++) {
    const segmentName = `webm-${index + 1}.webm`
    segmentNames.push(segmentName)
    await writeFile(path.join(output, segmentName), split.segments[index])
  }
  return { source, split, segmentNames, durationMs }
}

function mpd({ video, audioJapanese, audioChinese, durationMs }) {
  return `<?xml version="1.0" encoding="utf-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-live:2011"
  type="static" mediaPresentationDuration="PT${durationMs / 1000}S" minBufferTime="PT1S">
  <Period id="fixture">
    <AdaptationSet id="video" contentType="video" mimeType="video/mp4" segmentAlignment="true" lang="und">
      <Representation id="video-avc1" bandwidth="320000" codecs="avc1.42E01E" width="320" height="180">
        ${segmentTemplate('video', video)}
      </Representation>
    </AdaptationSet>
    <AdaptationSet id="audio-ja" contentType="audio" mimeType="audio/mp4" segmentAlignment="true" lang="ja">
      <Representation id="audio-ja" bandwidth="64000" codecs="mp4a.40.2" audioSamplingRate="48000">
        ${segmentTemplate('audio-ja', audioJapanese)}
      </Representation>
    </AdaptationSet>
    <AdaptationSet id="audio-zh" contentType="audio" mimeType="audio/mp4" segmentAlignment="true" lang="zh">
      <Representation id="audio-zh" bandwidth="64000" codecs="mp4a.40.2" audioSamplingRate="48000">
        ${segmentTemplate('audio-zh', audioChinese)}
      </Representation>
    </AdaptationSet>
    <AdaptationSet id="text-zh" contentType="text" mimeType="text/vtt" lang="zh">
      <Representation id="text-zh" bandwidth="512">
        <BaseURL>subtitle-zh.vtt</BaseURL>
      </Representation>
    </AdaptationSet>
    <AdaptationSet id="text-en" contentType="text" mimeType="text/vtt" lang="en">
      <Representation id="text-en" bandwidth="512">
        <BaseURL>subtitle-en.vtt</BaseURL>
      </Representation>
    </AdaptationSet>
  </Period>
</MPD>`
}

function webmMpd({ segmentNames, durationMs }) {
  const duration = Math.max(1, Math.round(durationMs / segmentNames.length))
  return `<?xml version="1.0" encoding="utf-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-live:2011"
  type="static" mediaPresentationDuration="PT${durationMs / 1000}S" minBufferTime="PT1S">
  <Period id="webm-fixture">
    <AdaptationSet id="webm-av" contentType="video" mimeType="video/webm" segmentAlignment="true">
      <Representation id="webm-vp9-opus" bandwidth="384000" codecs="vp9,opus" width="320" height="180">
        <SegmentTemplate timescale="1000" initialization="webm-init.webm"
          media="webm-$Number$.webm" startNumber="1">
          <SegmentTimeline><S t="0" d="${duration}" r="${segmentNames.length - 1}"/></SegmentTimeline>
        </SegmentTemplate>
      </Representation>
    </AdaptationSet>
  </Period>
</MPD>`
}

function vtt(label) {
  return `WEBVTT

00:00:00.000 --> 00:00:03.500
${label} fixture subtitle

00:00:03.500 --> 00:00:07.500
${label} seeked subtitle
`
}

export async function generateMediaFixtures(outputDirectory) {
  const output = path.resolve(outputDirectory)
  await mkdir(output, { recursive: true })
  const browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  })
  try {
    const page = await browser.newPage()
    const [video, audioJapanese, audioChinese, webm] = await Promise.all([
      writeMp4Fixture(output, page, {
        name: 'video',
        mimeType: 'video/mp4;codecs=avc1',
      }),
      writeMp4Fixture(output, page, {
        name: 'audio-ja',
        mimeType: 'audio/mp4;codecs=mp4a.40.2',
        frequency: 440,
      }),
      writeMp4Fixture(output, page, {
        name: 'audio-zh',
        mimeType: 'audio/mp4;codecs=mp4a.40.2',
        frequency: 660,
      }),
      writeWebmFixture(output, page, DURATION_MS),
    ])
    await writeFile(path.join(output, 'fixture.webm'), webm.source)
    await writeFile(path.join(output, 'subtitle-zh.vtt'), vtt('中文'))
    await writeFile(path.join(output, 'subtitle-en.vtt'), vtt('English'))
    await writeFile(path.join(output, 'fixture.mpd'), mpd({
      video,
      audioJapanese,
      audioChinese,
      durationMs: DURATION_MS,
    }))
    await writeFile(path.join(output, 'fixture-webm.mpd'), webmMpd(webm))
    return {
      output,
      durationMs: DURATION_MS,
      mpd: path.join(output, 'fixture.mpd'),
      webm: path.join(output, 'fixture.webm'),
      webmMpd: path.join(output, 'fixture-webm.mpd'),
      videoSegments: video.count,
      audioSegments: { ja: audioJapanese.count, zh: audioChinese.count },
    }
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await generateMediaFixtures(process.argv[2] || 'sanye_deploy/.local/dash-fixtures')
  console.log(JSON.stringify(result, null, 2))
}
