import { catalogSnapshot, type CatalogSnapshotItem } from './bundledCatalog'
import { titleKey } from './titleKey'

const chineseDigits: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
}
const romanDigits: Record<string, number> = {
  'Ⅰ': 1, 'Ⅱ': 2, 'Ⅲ': 3, 'Ⅳ': 4, 'Ⅴ': 5, 'Ⅵ': 6,
  'Ⅶ': 7, 'Ⅷ': 8, 'Ⅸ': 9, 'Ⅹ': 10, 'Ⅺ': 11, 'Ⅻ': 12,
}
const bundledAliases: Record<string, string> = {
  无职: '无职转生',
  wuzhizhuansheng: '无职转生',
  wzzs: '无职转生',
  mushokutensei: '无职转生',
  wuzhizhuansheng3: '无职转生 第三季',
  wuzhizhuansheng2: '无职转生 第二季',
  wuzhizhuansheng2part2: '无职转生 第二季 Part.2',
  wuzhizhuanshengoad: '无职转生 OAD',
  nidemingzi: '你的名字',
  ndmz: '你的名字',
  yourname: '你的名字',
}

function seasonNumber(value: string): number | undefined {
  if (/^\d+$/.test(value)) return Number(value)
  if (value === '十') return 10
  if (value.includes('十')) {
    const [tens, units] = value.split('十')
    return (tens ? chineseDigits[tens] ?? 0 : 1) * 10 + (units ? chineseDigits[units] ?? 0 : 0)
  }
  return chineseDigits[value]
}

/** 搜索时统一“第 3 季 / season 3 / Ⅲ”，身份匹配仍使用更严格的 titleKey。 */
function canonicalSeasonKey(value: string): string {
  // NFKC 会把 Ⅲ 转成 ASCII “iii”，必须在归一化前先按罗马数字处理。
  const romanized = value.replace(/[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫ]/g,
    (roman) => `s${romanDigits[roman] ?? roman}`)
  return titleKey(romanized)
    .replace(/第([一二三四五六七八九十\d]+)季/g, (_match, number: string) => `s${seasonNumber(number) ?? number}`)
    .replace(/season(\d+)/g, 's$1')
    .replace(/\bs(\d+)\b/g, 's$1')
}

function queryVariants(keyword: string): string[] {
  const original = titleKey(keyword)
  const canonical = canonicalSeasonKey(keyword)
  const variants = new Set([original, canonical])
  const trailing = original.match(/^(.+?)(\d{1,2})$/)
  if (trailing?.[2]) variants.add(`${trailing[1]}s${Number(trailing[2])}`)
  const alias = bundledAliases[original]
  if (alias) {
    variants.add(titleKey(alias))
    variants.add(canonicalSeasonKey(alias))
  }
  return [...variants].filter(Boolean)
}

function titleVariants(title: string): string[] {
  return [...new Set([titleKey(title), canonicalSeasonKey(title)])].filter(Boolean)
}

function scoreTitle(title: string, query: string): number {
  return title === query ? 0
    : title.startsWith(query) ? 1
      : title.includes(query) ? 2
        : query.length >= 2 && query.includes(title) ? 3
          : Number.POSITIVE_INFINITY
}

/**
 * 在随包已核验目录中按标题查找作品。
 *
 * 搜索结果必须先来自本地，外部来源只用于补充新作品和备用地址。
 * 排序固定为完全匹配、前缀匹配、包含匹配、被搜索词包含，避免短语搜索时
 * 某一季或特别篇仅因目录顺序而排到主作品前面。
 */
export function searchBundledCatalog(keyword: string): CatalogSnapshotItem[] {
  const queries = queryVariants(keyword)
  if (!queries.length) return []
  return catalogSnapshot
    .flatMap((work, order) => {
      const titles = titleVariants(work.title)
      if (!titles.length) return []
      const score = Math.min(...titles.flatMap(title => queries.map(query => scoreTitle(title, query))))
      return Number.isFinite(score) ? [{ work, score, order }] : []
    })
    .sort((left, right) => left.score - right.score || left.order - right.order)
    .map(entry => entry.work)
}

/** 来源标题与随包作品标题归一化后完全一致时才复用站内线路。 */
export function matchBundledWork(title: string): CatalogSnapshotItem | undefined {
  const key = titleKey(title)
  if (!key) return undefined
  return catalogSnapshot.find(work => titleKey(work.title) === key)
}
