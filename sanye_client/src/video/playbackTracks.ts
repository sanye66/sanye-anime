export interface PlaybackTrackLike {
  name?: string
  lang?: string
  label?: string
  default?: boolean
}

export interface PlaybackTrackOption {
  index: number
  key: string
  label: string
  language: string
}

export type PlaybackTrackKind = 'audio' | 'subtitle'

export interface PlaybackTrackPreference {
  audio?: string
  subtitle?: string | null
}

const STORAGE_KEY = 'sanye:playback:tracks:v1'
const MAX_SCOPES = 24

const LANGUAGE_LABELS: Record<string, string> = {
  zh: '中文',
  chi: '中文',
  zho: '中文',
  cmn: '中文',
  ja: '日语',
  jpn: '日语',
  en: '英语',
  eng: '英语',
  ko: '韩语',
  kor: '韩语',
  yue: '粤语',
  cantonese: '粤语',
  fr: '法语',
  fra: '法语',
  fre: '法语',
  de: '德语',
  deu: '德语',
  ger: '德语',
  es: '西班牙语',
  spa: '西班牙语',
  sp: '西班牙语',
  pt: '葡萄牙语',
  por: '葡萄牙语',
  ru: '俄语',
  rus: '俄语',
  it: '意大利语',
  ita: '意大利语',
  th: '泰语',
  tha: '泰语',
  id: '印度尼西亚语',
  ind: '印度尼西亚语',
  ms: '马来语',
  msa: '马来语',
  may: '马来语',
  vi: '越南语',
  vie: '越南语',
  ar: '阿拉伯语',
  ara: '阿拉伯语',
  hi: '印地语',
  hin: '印地语',
}

export function playbackLanguageLabel(value?: string): string {
  const normalized = (value ?? '').trim().toLowerCase().replace('_', '-')
  if (!normalized || normalized === 'und') return ''
  const base = normalized.split('-')[0] ?? normalized
  return LANGUAGE_LABELS[base] ?? value!.trim()
}

function uniqueLabel(label: string, seen: Map<string, number>): string {
  const count = (seen.get(label) ?? 0) + 1
  seen.set(label, count)
  return count > 1 ? `${label} ${count}` : label
}

/** 把 hls.js 的音轨/字幕轨转换为稳定、可展示的选项。 */
export function playbackTrackOptions(tracks: readonly PlaybackTrackLike[]): PlaybackTrackOption[] {
  const labels = new Map<string, number>()
  const keys = new Map<string, number>()
  return tracks.map((track, index) => {
    const language = playbackLanguageLabel(track.lang)
    const name = (track.name || track.label || '').trim()
    const base = language && name && !name.includes(language)
      ? `${language} · ${name}`
      : language || name || `轨道 ${index + 1}`
    const identity = `${(track.lang || '').trim().toLowerCase()}|${name.toLowerCase()}|${language}`
    const occurrence = (keys.get(identity) ?? 0) + 1
    keys.set(identity, occurrence)
    return {
      index,
      // 同名同语言轨道也应能独立命中；首个轨道保留旧键，避免已有偏好失效。
      key: occurrence === 1 ? identity : `${identity}#${occurrence}`,
      label: uniqueLabel(base, labels),
      language,
    }
  })
}

/** 先精确命中上次选择的轨道，再按语言回退；null 表示明确关闭字幕。 */
export function choosePlaybackTrack(
  options: readonly PlaybackTrackOption[],
  preference: string | null | undefined,
  preferredLanguage = '',
): number | null {
  if (preference === null) return -1
  if (preference) {
    const exact = options.find((option) => option.key === preference)
    if (exact) return exact.index
    const legacy = options.find((option) => option.label === preference)
    if (legacy) return legacy.index
  }
  if (preferredLanguage) {
    const language = playbackLanguageLabel(preferredLanguage)
    const matched = options.find((option) => option.language === language)
    if (matched) return matched.index
  }
  return null
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function readPlaybackTrackPreference(scope: string): PlaybackTrackPreference {
  const store = storage()
  if (!store || !scope) return {}
  try {
    const data = JSON.parse(store.getItem(STORAGE_KEY) || '{}') as Record<string, PlaybackTrackPreference>
    const value = data[scope]
    if (!value || typeof value !== 'object') return {}
    return {
      ...(typeof value.audio === 'string' && value.audio ? { audio: value.audio } : {}),
      ...(value.subtitle === null || typeof value.subtitle === 'string' ? { subtitle: value.subtitle } : {}),
    }
  } catch {
    return {}
  }
}

export function savePlaybackTrackPreference(scope: string, update: PlaybackTrackPreference): void {
  const store = storage()
  if (!store || !scope) return
  try {
    const data = JSON.parse(store.getItem(STORAGE_KEY) || '{}') as Record<string, PlaybackTrackPreference>
    const previous = data[scope] && typeof data[scope] === 'object' ? data[scope] : {}
    delete data[scope]
    data[scope] = {
      ...previous,
      ...(update.audio !== undefined ? { audio: update.audio } : {}),
      ...(update.subtitle !== undefined ? { subtitle: update.subtitle } : {}),
    }
    while (Object.keys(data).length > MAX_SCOPES) delete data[Object.keys(data)[0]!]
    store.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // 轨道记忆只影响下次默认选择，存储失败不阻断当前播放。
  }
}
