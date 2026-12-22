async function fetchText(url, timeout = 15000) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/127 Safari/537.36' },
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) throw new Error(`来源请求失败：${response.status} ${url}`)
  return response.text()
}

async function resolveCurrentSource(page, options = {}) {
  const name = options.name || 'wedm'
  const keyword = options.keyword || '无职转生'
  const timingsMs = {}
  let started = performance.now()
  const mark = phase => {
    const finished = performance.now()
    timingsMs[phase] = Math.round(finished - started)
    started = finished
  }
  const configResponse = await fetch('https://sub.creamycake.org/v1/css1.json', { signal: AbortSignal.timeout(15000) })
  if (!configResponse.ok) throw new Error(`订阅配置请求失败：${configResponse.status}`)
  const config = await configResponse.json()
  mark('subscription')
  const sources = config.exportedMediaSourceDataList?.mediaSources || []
  const sourceIndex = sources.findIndex(source => source.arguments?.name === name)
  if (sourceIndex < 0) throw new Error(`订阅配置中不存在来源：${name}`)
  const source = sources[sourceIndex]
  const rule = source.arguments.searchConfig
  if (!rule || rule.subjectFormatId !== 'a' || rule.channelFormatId !== 'index-grouped') {
    throw new Error(`来源 ${name} 不是当前真实测试支持的网页选择器格式`)
  }

  const searchUrl = rule.searchUrl.replace('{keyword}', encodeURIComponent(keyword))
  const searchHtml = await fetchText(searchUrl)
  const detailHref = await page.evaluate(({ html, selector }) => {
    const document = new DOMParser().parseFromString(html, 'text/html')
    return document.querySelector(selector)?.getAttribute('href') || ''
  }, { html: searchHtml, selector: rule.selectorSubjectFormatA.selectLists })
  if (!detailHref) throw new Error(`来源 ${name} 搜索未找到作品：${keyword}`)
  const detailUrl = new URL(detailHref, searchUrl).toString()
  mark('search')

  const detailHtml = await fetchText(detailUrl)
  const episodeHref = await page.evaluate(({ html, groupSelector, linkSelector }) => {
    const document = new DOMParser().parseFromString(html, 'text/html')
    const group = document.querySelector(groupSelector) || document
    return group.querySelector(linkSelector)?.getAttribute('href') || ''
  }, {
    html: detailHtml,
    groupSelector: rule.selectorChannelFormatFlattened.selectEpisodeLists,
    linkSelector: rule.selectorChannelFormatFlattened.selectEpisodesFromList,
  })
  if (!episodeHref) throw new Error(`来源 ${name} 详情未找到选集：${keyword}`)
  const episodeUrl = new URL(episodeHref, detailUrl).toString()
  mark('detail')

  const episodeHtml = await fetchText(episodeUrl)
  const rawPlayer = episodeHtml.match(/player_aaaa\s*=\s*(\{[^;]+\})\s*;?/)?.[1]
  if (!rawPlayer) throw new Error(`来源 ${name} 播放页没有静态播放器配置`)
  const player = JSON.parse(rawPlayer)
  const media = player.encrypt === 2
    ? decodeURIComponent(Buffer.from(player.url, 'base64').toString('utf8'))
    : player.encrypt === 1 ? decodeURIComponent(player.url) : player.url
  if (!/^https:\/\//i.test(media)) {
    throw new Error(`来源 ${name} 返回了需要二次解析的媒体标识，不是可直接验证的 HTTPS 地址`)
  }
  const parsed = new URL(media)
  if (parsed.protocol !== 'https:') throw new Error(`来源 ${name} 返回了非 HTTPS 媒体地址`)
  mark('episode')
  const headers = {}
  const referer = rule.matchVideo?.addHeadersToVideo?.referer
  const userAgent = rule.matchVideo?.addHeadersToVideo?.userAgent
  if (referer) headers.Referer = referer
  if (userAgent) headers['User-Agent'] = userAgent
  return {
    sourceIndex,
    sourceName: name,
    keyword,
    searchUrl,
    detailUrl,
    episodeUrl,
    media: parsed.toString(),
    requestHeaders: headers,
    timingsMs,
  }
}

module.exports = { resolveCurrentSource }
