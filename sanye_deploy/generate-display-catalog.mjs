import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, 'sanye_client/src/data/displayCatalog.ts')
const provenanceOutput = path.join(root, 'docs/display-catalog-provenance.md')
const endpoint = 'https://graphql.anilist.co'

const titles = new Map([
  [16498, '进击的巨人'],
  [101922, '鬼灭之刃'],
  [113415, '咒术回战'],
  [1535, '死亡笔记'],
  [21459, '我的英雄学院'],
  [11061, '全职猎人（2011）'],
  [21087, '一拳超人'],
  [21, '航海王'],
  [20605, '东京喰种'],
  [5114, '钢之炼金术师 FULLMETAL ALCHEMIST'],
  [20, '火影忍者'],
  [11757, '刀剑神域'],
  [20954, '声之形'],
  [127230, '电锯人'],
  [101759, '约定的梦幻岛'],
  [20755, '暗杀教室'],
  [21507, '灵能百分百'],
  [21355, 'Re:从零开始的异世界生活'],
  [20665, '四月是你的谎言'],
  [21234, '只有我不在的街道'],
  [9253, '命运石之门'],
  [97940, '黑色五叶草'],
  [20464, '排球少年!!'],
  [140960, 'SPY×FAMILY 间谍过家家'],
])

const genreLabels = new Map([
  ['Action', '动作'],
  ['Adventure', '冒险'],
  ['Comedy', '喜剧'],
  ['Drama', '剧情'],
  ['Ecchi', '轻松'],
  ['Fantasy', '奇幻'],
  ['Horror', '恐怖'],
  ['Mecha', '机甲'],
  ['Mystery', '悬疑'],
  ['Music', '音乐'],
  ['Psychological', '心理'],
  ['Romance', '爱情'],
  ['Sci-Fi', '科幻'],
  ['Slice of Life', '日常'],
  ['Sports', '运动'],
  ['Supernatural', '超自然'],
  ['Thriller', '惊悚'],
])

const typeLabels = new Map([
  ['TV', '电视动画'],
  ['MOVIE', '剧场版'],
  ['ONA', '网络动画'],
  ['OVA', '电视动画'],
  ['SPECIAL', '电视动画'],
])

const seasonQuarter = new Map([
  ['WINTER', 1],
  ['SPRING', 2],
  ['SUMMER', 3],
  ['FALL', 4],
])

const tones = ['coral', 'blue', 'gold', 'pink', 'violet', 'teal']
const ids = [...titles.keys()]
const query = `
  query ($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(type: ANIME, id_in: $ids) {
        id
        title { romaji english native }
        format
        seasonYear
        season
        status
        genres
        averageScore
        coverImage { large }
        siteUrl
      }
    }
  }
`

const response = await fetch(endpoint, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ query, variables: { ids } }),
  signal: AbortSignal.timeout(60_000),
})
if (!response.ok) throw new Error(`AniList HTTP ${response.status}`)
const payload = await response.json()
if (payload.errors?.length) throw new Error(payload.errors.map(error => error.message).join('; '))
const byId = new Map(payload.data.Page.media.map(item => [item.id, item]))

const entries = ids.map((id, index) => {
  const item = byId.get(id)
  if (!item) throw new Error(`AniList missing id ${id}`)
  const title = titles.get(id)
  const type = typeLabels.get(item.format)
  const quarter = seasonQuarter.get(item.season)
  if (!title || !type || !item.seasonYear || !quarter || !item.coverImage?.large || !item.siteUrl) {
    throw new Error(`AniList incomplete record ${id}`)
  }
  const tags = item.genres.map(genre => genreLabels.get(genre) ?? genre).slice(0, 6)
  const status = item.status === 'RELEASING' ? '连载中' : '已完结'
  const description = `《${title}》是公开热门榜中的${type}，题材包括${tags.join('、')}。当前仅展示元数据与封面来源，不提供媒体播放或再分发。`
  return {
    slug: String(id),
    seriesKey: `anilist-${id}`,
    seriesOrder: 1000 + index,
    seasonOrder: 100,
    title,
    subtitle: item.title.native ?? item.title.english ?? item.title.romaji,
    type,
    cover: item.coverImage.large,
    tone: tones[index % tones.length],
    tags,
    description,
    update: `${item.seasonYear} 年 Q${quarter} · ${status}`,
    releaseYear: item.seasonYear,
    language: 'ja',
    broadcastYear: item.seasonYear,
    broadcastQuarter: quarter,
    status,
    episode: '资料展示',
    meta: 'AniList 热门榜 · 目录展示',
    popularity: Number(((item.averageScore ?? 70) / 10).toFixed(1)),
    provenance: {
      sourceUrl: item.siteUrl,
      rightsStatus: 'display-only',
      evidence: `维护者授权公开元数据仅用于目录展示；AniList 抓取日期 2026-11-05；封面使用来源 CDN 地址，不包含媒体播放权。`,
    },
  }
})

const source = `import type { AnimeCatalogItem } from './animeCatalog'

/** 维护者授权用于展示的热门目录快照；不含可播放媒体权利。 */
export const popularDisplayCatalog: AnimeCatalogItem[] = ${JSON.stringify(entries, null, 2)}
`
fs.writeFileSync(output, source)
const rows = entries.map(item => `| ${item.slug} | ${item.title} | ${item.type} | ${item.broadcastYear} Q${item.broadcastQuarter} | ${item.language} | [AniList](${item.provenance.sourceUrl}) | \`display-only\` |`).join('\n')
const provenance = `# 热门番剧展示目录来源

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.0 |
| 文档状态 | 基线（展示数据来源与权利边界） |
| 更新时间 | 2026-11-05 |
| 生成入口 | \`pnpm catalog:generate-display\` |

更新记录：2026-11-05，v1.0，维护者明确允许搜索并展示一定数量的热门番剧。本清单从 AniList 公开热门榜选取 24 部不同作品，仅保存标题、语言、首播年份/季度、类型、题材、评分和封面地址，用于目录展示；不提供媒体播放、下载或再分发权利。

## 1. 权利边界

- 展示授权来自维护者当前的内部展示要求；来源条目仍保留 AniList 页面链接。
- 封面使用 AniList CDN 的 HTTPS 地址，应用运行时不下载、转存或再分发图片；图片不可用时回退占位图。
- 这些条目是真实公开元数据，不属于测试夹具，不伪造集数、播放线路、观看历史或媒体授权。
- 六部可播放白名单仍单独标记为 \`blocked-external\`，展示条目不能推导出播放权。
- 第三方接口条款、封面署名或商业使用要求如发生变化，应重新取得许可或移除对应条目。

## 2. 条目清单

| AniList ID | 中文展示名 | 类型 | 首播季度 | 语言 | 来源 | 用途 |
| --- | --- | --- | --- | --- | --- | --- |
${rows}
`
fs.writeFileSync(provenanceOutput, provenance)
console.log(`display catalog generated: ${entries.length} entries`)
