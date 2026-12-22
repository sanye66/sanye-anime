package com.sanye.anime.sanye_search;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanye.anime.sanye_core.exception.BusinessException;
import com.sanye.anime.sanye_core.exception.ErrorCode;
import com.sanye.anime.sanye_search.model.ExternalSearchHitView;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.parser.Parser;
import org.jsoup.select.Elements;
import org.springframework.stereotype.Service;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.time.Duration;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;

/** 声明式订阅解析；不执行脚本、用户正则或浏览器请求头规则。 */
@Service
public class SubscriptionPlaybackService {
    private static final Semaphore REQUESTS = new Semaphore(4);
    private static final int JSON_PATH_MAX_LENGTH = 512;
    private static final int JSON_PATH_MAX_STEPS = 32;
    private static final int JSON_PATH_MAX_RESULTS = 1000;
    private static final Set<String> JSON_PATH_UNSAFE_FIELDS = Set.of("__proto__", "prototype", "constructor");
    private static final ThreadPoolExecutor SEARCH_EXECUTOR = new ThreadPoolExecutor(4, 4, 0, TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(24), runnable -> {
        Thread thread = new Thread(runnable, "sanye-subscription-search");
        thread.setDaemon(true);
        return thread;
    }, new ThreadPoolExecutor.AbortPolicy());
    private static final Pattern URL_LITERAL = Pattern.compile("https://[^\\s\"'<>\\\\]+", Pattern.CASE_INSENSITIVE);
    private final ObjectMapper mapper;
    private final SubscriptionFetchService.Fetcher fetcher;
    interface UrlValidator { void validate(String url) throws Exception; }
    private final UrlValidator validator;
    private final ThreadPoolExecutor searchExecutor;
    private final long searchTimeoutNanos;
    record Source(int index, String name, boolean rss, boolean api, JsonNode config, URI origin,
                  Set<String> apiHosts) {}
    public record Episode(long id, int episodeNo, String title, String sourcePageUrl, String playbackUrl,
                          String mimeType, String sourceLabel) {}
    public record Preview(String title, String sourceUrl, String coverUrl, List<String> tags, String type,
                          List<Episode> episodes, List<String> warnings) {}
    public record Playback(String url, String mimeType, List<String> warnings) {}

    @org.springframework.beans.factory.annotation.Autowired
    public SubscriptionPlaybackService(ObjectMapper mapper) { this(mapper, SubscriptionFetchPolicy::fetch, SubscriptionFetchPolicy::validatePublic); }
    SubscriptionPlaybackService(ObjectMapper mapper, SubscriptionFetchService.Fetcher fetcher) {
        this(mapper, fetcher, SubscriptionFetchPolicy::validatePublic);
    }
    SubscriptionPlaybackService(ObjectMapper mapper, SubscriptionFetchService.Fetcher fetcher, UrlValidator validator) {
        this(mapper, fetcher, validator, SEARCH_EXECUTOR, Duration.ofSeconds(30));
    }
    SubscriptionPlaybackService(ObjectMapper mapper, SubscriptionFetchService.Fetcher fetcher, UrlValidator validator,
                                ThreadPoolExecutor searchExecutor, Duration searchTimeout) {
        this.mapper = mapper; this.fetcher = fetcher; this.validator = validator;
        this.searchExecutor = searchExecutor;
        this.searchTimeoutNanos = searchTimeout.toNanos();
        if (searchTimeoutNanos <= 0) throw new IllegalArgumentException("搜索超时必须大于零");
    }
    public List<ExternalSearchHitView> search(String content, String keyword, Integer requestedSize) {
        return search(content, keyword, requestedSize, null);
    }

    public List<ExternalSearchHitView> search(String content, String keyword, Integer requestedSize, Integer sourceIndex) {
        long deadline = System.nanoTime() + searchTimeoutNanos;
        if (keyword == null || keyword.isBlank() || keyword.length() > 200) throw invalid("搜索关键词不能为空且不能超过 200 字符");
        int size = requestedSize == null ? 30 : Math.max(1, Math.min(100, requestedSize));
        List<Source> sources = sourceIndex != null && sourceIndex == -1
            ? sources(content).stream().filter(Source::rss).toList()
            : selectedSources(sources(content), sourceIndex);
        List<FutureTask<SearchAttempt>> tasks = new ArrayList<>();
        CountDownLatch completed = new CountDownLatch(sources.size());
        try {
            for (Source source : sources) {
                checkDeadline(deadline);
                FutureTask<SearchAttempt> task = new FutureTask<>(() -> {
                    try {
                        return new SearchAttempt(searchSource(source, keyword, size, deadline), true);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        return new SearchAttempt(List.of(), false);
                    } catch (Exception ignored) {
                        return new SearchAttempt(List.of(), false);
                    }
                }) {
                    @Override protected void done() { completed.countDown(); }
                };
                tasks.add(task);
                searchExecutor.execute(task);
            }
            long remaining = deadline - System.nanoTime();
            if (remaining > 0) completed.await(remaining, TimeUnit.NANOSECONDS);
        } catch (RejectedExecutionException rejected) {
            throw new BusinessException(ErrorCode.RATE_LIMITED, "订阅搜索繁忙，请稍后重试");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (TimeoutException ignored) {
        } finally {
            for (FutureTask<SearchAttempt> task : tasks) {
                if (!task.isDone()) task.cancel(true);
                searchExecutor.remove(task);
            }
        }

        List<ExternalSearchHitView> hits = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int succeeded = 0;
        for (FutureTask<SearchAttempt> task : tasks) {
            if (task.isCancelled()) continue;
            SearchAttempt attempt = task.resultNow();
            if (!attempt.success()) continue;
            succeeded++;
            for (ExternalSearchHitView hit : attempt.hits()) {
                if (hits.size() >= size) break;
                String identity = hit.sourceUrl() + "\u0000" + hit.type();
                if (seen.add(identity)) hits.add(hit);
            }
        }
        if (succeeded == 0) throw invalid("订阅搜索来源均不可用，可能为 HTTPS 限制、重定向、站点防护或不支持的规则");
        return List.copyOf(hits);
    }

    private record SearchAttempt(List<ExternalSearchHitView> hits, boolean success) {}

    private List<ExternalSearchHitView> searchSource(Source source, String keyword, int limit, long deadline) throws Exception {
        Map<String, ExternalSearchHitView> found = new LinkedHashMap<>();
        Exception lastFailure = null;
        boolean succeeded = false;
        for (String term : SearchKeywordAliases.expand(keyword)) {
            checkDeadline(deadline);
            try {
                for (ExternalSearchHitView hit : searchSourceTerm(source, term, limit, deadline)) {
                    found.putIfAbsent(hit.sourceUrl(), hit);
                }
                succeeded = true;
            } catch (Exception failure) {
                lastFailure = failure;
            }
            if (found.size() >= limit) break;
        }
        if (!succeeded && lastFailure != null) throw lastFailure;
        return found.values().stream().limit(limit).toList();
    }

    private List<ExternalSearchHitView> searchSourceTerm(Source source, String keyword, int limit, long deadline) throws Exception {
        checkDeadline(deadline);
        String term = keyword.trim();
        if (source.config.path("searchRemoveSpecial").asBoolean()) term = term.replaceAll("[^\\p{L}\\p{N}\\s]", " ").trim();
        if (source.config.path("searchUseOnlyFirstWord").asBoolean()) term = term.split("\\s+")[0];
        String url = source.config.path("searchUrl").asText()
                .replace("{keyword}", URLEncoder.encode(term, StandardCharsets.UTF_8).replace("+", "%20"))
                .replace("[", "%5B").replace("]", "%5D")
                .replace("{", "%7B").replace("}", "%7D").replace("\"", "%22");
        String body = read(url, deadline);
        if (source.api) return searchApi(body, source, url, limit);
        var document = source.rss ? Jsoup.parse(body, url, Parser.xmlParser()) : Jsoup.parse(body, url);
        List<ExternalSearchHitView> hits = new ArrayList<>();
        if (source.rss) {
            for (Element item : document.select("item")) {
                String title = item.select("title").text();
                String link = item.select("link").text();
                Element enclosure = item.selectFirst("enclosure[url]");
                if (enclosure != null) link = enclosure.attr("url");
                if (!resourceUrl(link)) continue;
                if (!title.isBlank()) hits.add(new ExternalSearchHitView(
                        title, link, "", source.name + " · BT 资源，不支持在线播放", "resource"));
                if (hits.size() >= limit) break;
            }
            return hits;
        }
        boolean indexed = "indexed".equals(source.config.path("subjectFormatId").asText());
        JsonNode rule = source.config.path(indexed ? "selectorSubjectFormatIndexed" : "selectorSubjectFormatA");
        Elements names = select(document, rule.path(indexed ? "selectNames" : "selectLists").asText());
        Elements links = indexed ? select(document, rule.path("selectLinks").asText()) : names;
        for (int i = 0; i < Math.min(names.size(), links.size()) && hits.size() < limit; i++) {
            try {
                String title = names.get(i).text().trim();
                String link = absolute(source, url, links.get(i).attr("href"));
                if (!title.isBlank() && sameOrigin(source.origin, URI.create(link))) {
                    hits.add(new ExternalSearchHitView(title, link, cardCover(links.get(i), links), source.name, "anime"));
                }
            } catch (Exception ignored) { /* 跳过非法链接，保留其余条目。 */ }
        }
        return hits;
    }

    public Preview preview(String content, String sourceUrl, String title) {
        return preview(content, sourceUrl, title, null);
    }

    public Preview preview(String content, String sourceUrl, String title, Integer sourceIndex) {
        Source source = match(sources(content), sourceUrl, sourceIndex);
        if (source.rss) throw invalid("BT 订阅仅提供资源下载，不支持在线播放");
        try {
            if (source.api) return previewApi(source, sourceUrl, title);
            var doc = Jsoup.parse(read(sourceUrl), sourceUrl);
            List<Episode> episodes = new ArrayList<>();
            JsonNode c = source.config;
            boolean grouped = "index-grouped".equals(c.path("channelFormatId").asText());
            JsonNode rule = c.path(grouped ? "selectorChannelFormatFlattened" : "selectorChannelFormatNoChannel");
            Elements groups = grouped ? select(doc, rule.path("selectEpisodeLists").asText()) : new Elements(doc);
            Elements channels = grouped ? optionalSelect(doc, rule.path("selectChannelNames").asText()) : new Elements();
            Set<String> seen = new HashSet<>();
            for (int g = 0; g < Math.min(groups.size(), 32); g++) {
                Elements names = select(groups.get(g), rule.path(grouped ? "selectEpisodesFromList" : "selectEpisodes").asText());
                String linkSelector = rule.path(grouped ? "selectEpisodeLinksFromList" : "selectEpisodeLinks").asText();
                Elements links = linkSelector.isBlank() ? names : select(groups.get(g), linkSelector);
                String channel = g < channels.size() ? channels.get(g).text() : source.name;
                for (int i = 0; i < Math.min(names.size(), links.size()) && episodes.size() < 500; i++) {
                    try {
                    String url = absolute(source, sourceUrl, links.get(i).attr("href"));
                    if (!sameOrigin(source.origin, URI.create(url)) || !seen.add(url)) continue;
                    String episodeTitle = names.get(i).text();
                    var number = Pattern.compile("\\d+").matcher(episodeTitle);
                    int no = i + 1;
                    if (number.find()) { try { no = Integer.parseInt(number.group()); } catch (NumberFormatException ignored) { } }
                    episodes.add(new Episode(episodes.size() + 1L, no, episodeTitle, url, "", "", channel));
                    } catch (Exception ignored) { /* 来源不能用非法链接污染其他选集。 */ }
                }
            }
            if (episodes.isEmpty()) throw invalid("订阅详情未找到选集；不支持的频道格式或需要浏览器执行脚本");
            return new Preview(title == null || title.isBlank() ? doc.title() : title, sourceUrl, detailCover(doc),
                    List.of(source.name), "anime", List.copyOf(episodes), warnings(source));
        } catch (BusinessException failure) { throw failure; }
        catch (Exception failure) { throw invalid("订阅详情读取失败，请检查 HTTPS 来源、选择器和网络连接"); }
    }

    public Playback resolve(String content, String sourceUrl) {
        return resolve(content, sourceUrl, null);
    }

    public Playback resolve(String content, String sourceUrl, Integer sourceIndex) {
        Source source = match(sources(content), sourceUrl, sourceIndex);
        if (source.rss) throw invalid("BT 资源不能作为在线播放地址");
        try {
            String html = read(sourceUrl).replace("\\/", "/");
            var doc = Jsoup.parse(html, sourceUrl);
            LinkedHashSet<String> candidates = new LinkedHashSet<>();
            for (Element e : doc.select("video[src], video source[src], source[src]")) candidates.add(e.absUrl("src"));
            // 仅提取静态字符串，不运行内联脚本或订阅中的正则表达式。
            var matcher = URL_LITERAL.matcher(html);
            while (matcher.find() && candidates.size() < 100) candidates.add(matcher.group().replace("&amp;", "&"));
            var literals = Pattern.compile("[\"']?url[\"']?\\s*:\\s*[\"']([^\"']{1,4096})[\"']", Pattern.CASE_INSENSITIVE).matcher(html);
            for (int count = 0; count < 32 && literals.find(); count++) {
                String value = literals.group(1);
                try { candidates.add(java.net.URLDecoder.decode(value, StandardCharsets.UTF_8)); } catch (IllegalArgumentException ignored) { }
                try {
                    String decoded = new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
                    if (decoded.startsWith("https://")) candidates.add(decoded);
                } catch (IllegalArgumentException ignored) { }
            }
            for (String candidate : candidates) {
                try {
                    URI uri = publicUrl(candidate);
                    String mime = mime(uri);
                    if (!mime.isEmpty()) return new Playback(uri.toString(), mime, warnings(source));
                } catch (Exception ignored) { }
            }
            throw invalid("未找到静态 HTTPS 视频地址；需要脚本、嵌套解析或专用请求头的来源不能直接播放");
        } catch (BusinessException failure) { throw failure; }
        catch (Exception failure) { throw invalid("订阅播放解析失败，请检查来源和网络连接"); }
    }

    private List<String> warnings(Source source) {
        List<String> result = new ArrayList<>();
        result.add("直链未经过浏览器播放验证，跨域权限由视频站点决定");
        JsonNode video = source.config.path("matchVideo");
        if (!video.path("cookies").asText().isBlank() || video.path("addHeadersToVideo").size() > 0)
            result.add("订阅声明了 Cookie 或视频请求头；网页播放器不能设置 Cookie、Referer 或 User-Agent，未代理这些要求");
        return List.copyOf(result);
    }
    private List<ExternalSearchHitView> searchApi(String body, Source source, String requestUrl, int limit) throws Exception {
        JsonNode root;
        try (var parser = mapper.getFactory().createParser(body)) {
            root = mapper.readTree(parser);
            if (root == null || parser.nextToken() != null) throw invalid("API 来源必须返回单个 JSON 文档");
        }
        List<ExternalSearchHitView> hits = new ArrayList<>();
        for (JsonNode item : restrictedPath(root, source.config.path("listPath").asText())) {
            if (hits.size() >= limit) break;
            String title = textAt(item, source.config.path("namePath").asText());
            String sourceValue = textAt(item, source.config.path("sourcePath").asText());
            if (title.isBlank() || sourceValue.isBlank()) continue;
            String page = source.config.path("sourceTemplate").asText().replace("{source}",
                    URLEncoder.encode(sourceValue, StandardCharsets.UTF_8).replace("+", "%20"));
            if (page.isBlank()) page = URI.create(requestUrl).resolve(sourceValue).toString();
            page = publicUrl(page).toString();
            String cover = optionalPublicUrl(textAt(item, source.config.path("coverPath").asText()));
            hits.add(new ExternalSearchHitView(title, page, cover, source.name, "anime"));
        }
        return hits;
    }

    private Preview previewApi(Source source, String sourceUrl, String title) throws Exception {
        String body = read(sourceUrl);
        JsonNode root;
        try (var parser = mapper.getFactory().createParser(body)) {
            root = mapper.readTree(parser);
            if (root == null || parser.nextToken() != null) throw invalid("API 选集必须返回单个 JSON 文档");
        }
        List<Episode> episodes = new ArrayList<>();
        JsonNode config = source.config;
        String fallbackChannel = config.path("channelName").asText(source.name);
        for (String[] item : apiEpisodeEntries(root, config)) {
            if (episodes.size() >= 500) break;
            String episodeTitle = item[0];
            String media = item[1];
            if (episodeTitle.isBlank() || media.isBlank()) continue;
            try {
                URI uri = publicUrl(media);
                String mime = mime(uri);
                if (mime.isEmpty()) continue;
                int no = episodes.size() + 1;
                var number = Pattern.compile("\\d+").matcher(episodeTitle);
                if (number.find()) try { no = Integer.parseInt(number.group()); } catch (NumberFormatException ignored) {}
                episodes.add(new Episode(episodes.size() + 1L, no, episodeTitle, sourceUrl,
                        uri.toString(), mime, fallbackChannel));
            } catch (Exception ignored) { }
        }
        if (episodes.isEmpty()) throw invalid("API 选集没有可播放媒体");
        String detailTitle = textAt(root, config.path("titlePath").asText());
        String detailCoverPath = config.path("detailCoverPath").asText();
        return new Preview(!detailTitle.isBlank() ? detailTitle : title == null || title.isBlank() ? config.path("title").asText(source.name) : title,
                sourceUrl, optionalPublicUrl(textAt(root, detailCoverPath.isBlank() ? config.path("coverPath").asText() : detailCoverPath)),
                List.of(source.name), "anime", List.copyOf(episodes), warnings(source));
    }

    private static List<String[]> apiEpisodeEntries(JsonNode root, JsonNode config) {
        List<String[]> entries = new ArrayList<>();
        JsonNode road = config.path("delimitedRoad");
        if (road.isEmpty()) {
            for (JsonNode item : restrictedPath(root, config.path("episodesPath").asText())) {
                entries.add(new String[]{textAt(item, config.path("episodeNamePath").asText()), textAt(item, config.path("playbackPath").asText())});
            }
            return entries;
        }
        String selectedRoad = road.path("name").asText().trim();
        if (selectedRoad.isEmpty()) return entries;
        String[] names = textAt(root, road.path("namesPath").asText()).split(Pattern.quote("$$$"), -1);
        String[] urls = textAt(root, road.path("urlsPath").asText()).split(Pattern.quote("$$$"), -1);
        for (int index = 0; index < Math.min(names.length, urls.length); index++) {
            if (!selectedRoad.equals(names[index].trim())) continue;
            for (String episode : urls[index].split("#", 1001)) {
                String[] parts = episode.split(Pattern.quote("$"), 2);
                if (parts.length == 2) entries.add(new String[]{parts[0].trim(), parts[1].trim()});
                if (entries.size() >= 1000) break;
            }
            break;
        }
        return entries;
    }

    static List<JsonNode> restrictedPath(JsonNode root, String expression) {
        if (expression == null || !expression.startsWith("$") || expression.length() > JSON_PATH_MAX_LENGTH
                || expression.contains("..") || expression.contains("[?(") || expression.contains("length()")) {
            throw invalid("JSONPath 仅支持字段、索引和 [*]");
        }
        List<JsonNode> current = List.of(root);
        var matcher = Pattern.compile("\\.([A-Za-z_][A-Za-z0-9_-]*)|\\[(\\d+|\\*)]").matcher(expression.substring(1));
        int cursor = 0;
        int steps = 0;
        while (matcher.find()) {
            if (matcher.start() != cursor) throw invalid("JSONPath 语法无效");
            if (++steps > JSON_PATH_MAX_STEPS) throw invalid("JSONPath 不能超过 32 段");
            cursor = matcher.end();
            List<JsonNode> next = new ArrayList<>();
            String field = matcher.group(1), index = matcher.group(2);
            if (field != null && JSON_PATH_UNSAFE_FIELDS.contains(field)) throw invalid("JSONPath 不能读取原型字段");
            for (JsonNode value : current) {
                if (field != null) {
                    JsonNode child = value.path(field);
                    if (!child.isMissingNode()) next.add(child);
                } else if ("*".equals(index)) {
                    if (!value.isArray() && !value.isObject()) continue;
                    value.elements().forEachRemaining(next::add);
                } else {
                    int position;
                    try {
                        position = Integer.parseInt(index);
                    } catch (NumberFormatException invalidIndex) {
                        throw invalid("JSONPath 索引无效");
                    }
                    if (value.isArray() && position < value.size()) next.add(value.get(position));
                }
                if (next.size() > JSON_PATH_MAX_RESULTS) throw invalid("JSONPath 结果超过 1000 项");
            }
            current = next;
        }
        if (cursor != expression.length() - 1) throw invalid("JSONPath 语法无效");
        return current;
    }

    private Set<String> apiHosts(JsonNode config) throws Exception {
        Set<String> hosts = new HashSet<>();
        String search = config.path("searchUrl").asText().trim();
        hosts.add(publicUrl(search.replace("{keyword}", "query")
                .replace("[", "%5B").replace("]", "%5D")
                .replace("{", "%7B").replace("}", "%7D").replace("\"", "%22")).getHost().toLowerCase(Locale.ROOT));
        String template = config.path("sourceTemplate").asText().trim();
        if (!template.isBlank()) {
            int placeholder = template.indexOf("{source}");
            if (placeholder < 0 || placeholder != template.lastIndexOf("{source}")) {
                throw invalid("API sourceTemplate 必须包含且只含一个 {source}");
            }
            String expanded = template.replace("{source}", "source");
            if (expanded.contains("{") || expanded.contains("}")) throw invalid("API sourceTemplate 包含未知占位符");
            hosts.add(publicUrl(expanded).getHost().toLowerCase(Locale.ROOT));
        }
        return Set.copyOf(hosts);
    }

    private static String textAt(JsonNode root, String path) {
        if (path == null || path.isBlank()) return "";
        List<JsonNode> values = restrictedPath(root, path);
        if (values.size() != 1 || !values.getFirst().isValueNode()) return "";
        return values.getFirst().asText("").trim();
    }

    private static String optionalPublicUrl(String value) {
        if (value == null || value.isBlank()) return "";
        try { return SubscriptionFetchPolicy.validateUrl(value).toString(); } catch (Exception ignored) { return ""; }
    }

    private List<Source> sources(String content) {
        if (content == null || content.getBytes(StandardCharsets.UTF_8).length > SubscriptionFetchPolicy.MAX_BYTES) throw invalid("订阅配置为空或超过 2 MB");
        try (var parser = mapper.getFactory().createParser(content)) {
            JsonNode root = mapper.readTree(parser);
            if (root == null || parser.nextToken() != null) throw invalid("订阅配置必须是单个 JSON 文档");
            JsonNode nodes = root.path("exportedMediaSourceDataList").path("mediaSources");
            if (!nodes.isArray() || nodes.size() > 24) throw invalid("订阅来源必须为数组且不能超过 24 个");
            List<Source> result = new ArrayList<>();
            for (int index = 0; index < nodes.size(); index++) {
                JsonNode node = nodes.get(index);
                boolean rss = "rss".equals(node.path("factoryId").asText()) && node.path("version").asInt() == 1;
                boolean web = "web-selector".equals(node.path("factoryId").asText()) && node.path("version").asInt() == 2;
                boolean api = "web-json-api".equals(node.path("factoryId").asText()) && node.path("version").asInt() == 1;
                if (!rss && !web && !api) continue;
                JsonNode c = node.path("arguments").path(api ? "apiConfig" : "searchConfig");
                if (web && (!Set.of("a", "indexed").contains(c.path("subjectFormatId").asText())
                        || !Set.of("index-grouped", "no-channel").contains(c.path("channelFormatId").asText()))) continue;
                try {
                    String searchUrl = api ? c.path("searchUrl").asText() : c.path("searchUrl").asText();
                    URI origin = SubscriptionFetchPolicy.validateUrl(searchUrl.replace("{keyword}", "query").replace("[", "%5B").replace("]", "%5D").replace("{", "%7B").replace("}", "%7D").replace("\"", "%22"));
                    result.add(new Source(index, node.path("arguments").path("name").asText("订阅"), rss, api, c, origin,
                            api ? apiHosts(c) : Set.of()));
                } catch (Exception ignored) { }
            }
            if (result.isEmpty()) throw invalid("没有支持的 HTTPS web-selector v2、web-json-api v1 或 RSS v1 来源");
            return result;
        } catch (BusinessException failure) { throw failure; }
        catch (Exception failure) { throw invalid("订阅配置格式无效"); }
    }
    private List<Source> selectedSources(List<Source> sources, Integer sourceIndex) {
        if (sourceIndex == null) return sources;
        return List.of(sources.stream().filter(source -> source.index == sourceIndex).findFirst()
            .orElseThrow(() -> invalid("所选订阅来源不存在或不受支持")));
    }

    private Source match(List<Source> sources, String url, Integer sourceIndex) {
        try {
            URI uri = SubscriptionFetchPolicy.validateUrl(url);
            List<Source> matching = selectedSources(sources, sourceIndex).stream()
                .filter(source -> source.api
                    ? source.apiHosts.contains(uri.getHost().toLowerCase(Locale.ROOT))
                    : sameOrigin(source.origin, uri)).toList();
            if (matching.isEmpty()) throw invalid("链接不属于当前订阅来源");
            if (sourceIndex == null && matching.size() > 1) throw invalid("同一站点存在多条来源规则，请重新选择来源");
            return matching.getFirst();
        } catch (BusinessException failure) { throw failure; }
        catch (Exception failure) { throw invalid("来源链接必须为公网 HTTPS 地址"); }
    }
    private String read(String url) throws Exception {
        return read(url, Long.MAX_VALUE);
    }
    private String read(String url, long deadline) throws Exception {
        checkDeadline(deadline);
        SubscriptionFetchPolicy.validateUrl(url);
        if (!REQUESTS.tryAcquire()) throw invalid("订阅请求繁忙，请稍后重试");
        try {
            checkDeadline(deadline);
            String body = fetcher.fetch(url);
            checkDeadline(deadline);
            if (body == null || body.getBytes(StandardCharsets.UTF_8).length > SubscriptionFetchPolicy.MAX_BYTES) throw invalid("来源正文为空或超过 2 MB");
            return body;
        } finally { REQUESTS.release(); }
    }
    private static void checkDeadline(long deadline) throws InterruptedException, TimeoutException {
        if (Thread.currentThread().isInterrupted()) throw new InterruptedException("订阅搜索已中断");
        if (deadline != Long.MAX_VALUE && deadline - System.nanoTime() <= 0) throw new TimeoutException("订阅搜索已超时");
    }
    private URI publicUrl(String url) throws Exception {
        URI uri = SubscriptionFetchPolicy.validateUrl(url);
        validator.validate(url);
        return uri;
    }
    private static String mime(URI uri) {
        String path = Optional.ofNullable(uri.getPath()).orElse("").toLowerCase(Locale.ROOT);
        if (path.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
        if (path.endsWith(".mpd")) return "application/dash+xml";
        if (path.endsWith(".mp4")) return "video/mp4";
        if (path.endsWith(".webm")) return "video/webm";
        if (path.endsWith(".mkv")) return "video/x-matroska";
        return "";
    }
    private static boolean resourceUrl(String url) {
        if (url.startsWith("magnet:?xt=urn:btih:")) return url.length() < 4096;
        try { SubscriptionFetchPolicy.validateUrl(url); return true; } catch (Exception failure) { return false; }
    }
    private static boolean sameOrigin(URI left, URI right) { return left.getHost().equalsIgnoreCase(right.getHost()); }
    private static String absolute(Source source, String page, String href) throws Exception {
        if (href.isBlank()) throw new IllegalArgumentException();
        String base = source.config.path("rawBaseUrl").asText();
        return SubscriptionFetchPolicy.validateUrl(URI.create(base.isBlank() ? page : base).resolve(href).toString()).toString();
    }
    private static Elements optionalSelect(Element element, String selector) { return selector.isBlank() ? new Elements() : select(element, selector); }
    private static String cardCover(Element link, Elements links) {
        Element card = link;
        for (int depth = 0; card != null && depth < 8; depth++, card = card.parent()) {
            Element current = card;
            Set<String> groupedLinks = links.stream().filter(candidate ->
                    candidate == current || candidate.parents().contains(current))
                    .map(candidate -> candidate.absUrl("href")).filter(value -> !value.isBlank())
                    .collect(java.util.stream.Collectors.toSet());
            if (groupedLinks.size() > 1) return "";
            Elements images = card.select("img[data-original],img[data-src],img[data-lazy-src],img[src],"
                    + "a[data-original],a[data-src],a[data-lazy-src]");
            if (images.size() > 1) return "";
            if (images.size() == 1) {
                String cover = imageUrl(images.first());
                if (!cover.isBlank()) return cover;
            }
        }
        return "";
    }
    private static String detailCover(Document doc) {
        for (String selector : new String[]{"meta[property=og:image]", "meta[name=twitter:image]"}) {
            Elements meta = doc.select(selector);
            if (meta.size() != 1) continue;
            String cover = imageUrl(meta.first());
            if (!cover.isBlank()) return cover;
        }
        String selector = ".stui-content__thumb img,.module-info-poster img,.module-item-cover img,.video_img img,.fire > .thumb > img";
        Elements images = doc.select(selector);
        return images.size() == 1 ? imageUrl(images.first()) : "";
    }
    private static String imageUrl(Element image) {
        for (String attribute : new String[]{"data-original", "data-src", "data-lazy-src", "src", "content"}) {
            String value = image.absUrl(attribute);
            if (value.isBlank()) continue;
            try {
                URI uri = SubscriptionFetchPolicy.validateUrl(value);
                if ("https".equalsIgnoreCase(uri.getScheme())) return uri.toString();
            } catch (Exception ignored) { }
        }
        return "";
    }
    private static Elements select(Element element, String selector) {
        if (selector.isBlank() || selector.length() > 512 || selector.contains(":matches")) throw invalid("选择器为空、过长或包含不支持的正则");
        return element.select(selector);
    }
    private static BusinessException invalid(String message) { return new BusinessException(ErrorCode.PARAM_INVALID, message); }
}
