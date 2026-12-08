export type CatalogKind = 'main' | 'special' | 'movie'
export type CatalogSort = 'catalog' | 'newest' | 'score' | 'title'

export interface CatalogEntryLike {
  id: string | number
  title: string
  type?: string
  tags?: string[]
  year?: number
  score?: number
}

export interface CatalogIdentity {
  key: string
  seriesKey: string
  season: number
  part: number
  kind: CatalogKind
  order: number
}

const CHINESE_NUMBERS: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
}

function titleKey(value?: string | null): string {
  return (value ?? '').normalize('NFKC').toLocaleLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '')
}

function numeric(value?: string): number {
  if (!value) return 0
  if (/^\d+$/.test(value)) return Number(value)
  if (value === '十') return 10
  if (value.startsWith('十')) return 10 + (CHINESE_NUMBERS[value[1] ?? ''] ?? 0)
  if (value.endsWith('十')) return (CHINESE_NUMBERS[value[0] ?? ''] ?? 0) * 10
  if (value.includes('十')) {
    const [tens, ones] = value.split('十')
    return (CHINESE_NUMBERS[tens ?? ''] ?? 0) * 10 + (CHINESE_NUMBERS[ones ?? ''] ?? 0)
  }
  return CHINESE_NUMBERS[value] ?? 0
}

/**
 * 从未结构化标题中提取系列、季度、Part 与特别篇形态。
 * 该结果只用于目录排序和去重；不能替代来源页身份或授权元数据。
 */
export function inferCatalogIdentity(entry: CatalogEntryLike): CatalogIdentity {
  const tags = entry.tags ?? []
  const sourceTitle = entry.title.trim()
  const movie = entry.type === '剧场版' || tags.includes('剧场版') || /剧场版|電影版|电影版/.test(sourceTitle)
  const special = !movie && (tags.includes('特别篇') || tags.includes('OAD') || tags.includes('OVA')
    || /(?:^|[\s·:：-])(?:OAD|OVA|特别篇|特別篇)(?:$|[\s·:：-])/i.test(sourceTitle))
  const seasonMatch = sourceTitle.match(/第\s*([一二三四五六七八九十\d]+)\s*季/i)
    ?? sourceTitle.match(/\bseason\s*(\d+)\b/i)
  const partMatch = sourceTitle.match(/\bpart[\s._-]*(\d+)\b/i)
    ?? sourceTitle.match(/第\s*([一二三四五六七八九十\d]+)\s*部分/)
  const season = numeric(seasonMatch?.[1])
  const part = numeric(partMatch?.[1])
  const baseTitle = sourceTitle
    .replace(/\bseason\s*\d+\b/gi, '')
    .replace(/\bpart[\s._-]*\d+\b/gi, '')
    .replace(/第\s*[一二三四五六七八九十\d]+\s*(?:季|部分)/g, '')
    .replace(/[（(]?\s*(?:OAD|OVA|特别篇|特別篇)\s*[)）]?/gi, '')
    .replace(/(?:剧场版|電影版|电影版)/g, '')
    .replace(/[\s·:：\-—]+$/g, '')
    .trim()
  const seriesKey = titleKey(baseTitle) || titleKey(sourceTitle)
  const kind: CatalogKind = movie ? 'movie' : special ? 'special' : 'main'
  const order = kind === 'movie' ? 100 : kind === 'special' ? 900 : season * 100 + (part > 0 ? 1 : 0)
  return {
    key: `${seriesKey}|${kind}|${kind === 'main' ? season : 0}|${kind === 'main' ? part : 0}`,
    seriesKey,
    season,
    part,
    kind,
    order,
  }
}

export function compareCatalogEntries(left: CatalogEntryLike, right: CatalogEntryLike, sort: CatalogSort = 'catalog'): number {
  if (sort === 'newest') return (right.year ?? 0) - (left.year ?? 0) || compareCatalogEntries(left, right)
  if (sort === 'score') return (right.score ?? 0) - (left.score ?? 0) || compareCatalogEntries(left, right)
  if (sort === 'title') return left.title.localeCompare(right.title, 'zh-CN') || compareCatalogEntries(left, right)
  const a = inferCatalogIdentity(left)
  const b = inferCatalogIdentity(right)
  return a.seriesKey.localeCompare(b.seriesKey, 'zh-CN') || a.order - b.order || String(left.id).localeCompare(String(right.id))
}

/** 同一系列同一季度只保留首次出现的条目；不同季、Part、特别篇和剧场版不会互相吞并。 */
export function dedupeCatalogEntries<T extends CatalogEntryLike>(entries: readonly T[], prefer: (current: T, candidate: T) => boolean = () => false): T[] {
  const byIdentity = new Map<string, T>()
  for (const entry of entries) {
    const key = inferCatalogIdentity(entry).key
    const current = byIdentity.get(key)
    if (!current || prefer(current, entry)) byIdentity.set(key, entry)
  }
  return [...byIdentity.values()]
}
