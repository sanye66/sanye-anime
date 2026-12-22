package com.sanye.anime.sanye_search;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanye.anime.sanye_core.exception.BusinessException;
import com.sanye.anime.sanye_core.exception.ErrorCode;
import com.sanye.anime.sanye_search.model.ExternalSearchHitView;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import java.net.InetAddress;
import java.net.URI;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;

class SubscriptionPlaybackServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    @Test
    void delimitedApiSelectsOnlyNamedDirectRoadAndKeepsAllEpisodes() throws Exception {
        String content = """
            {"exportedMediaSourceDataList":{"mediaSources":[{"factoryId":"web-json-api","version":1,
              "arguments":{"name":"光速资源","apiConfig":{
                "searchUrl":"https://api.example/?wd={keyword}","listPath":"$.list[*]",
                "namePath":"$.vod_name","sourcePath":"$.vod_id","sourceTemplate":"https://api.example/?ids={source}",
                "titlePath":"$.list[0].vod_name","delimitedRoad":{"namesPath":"$.list[0].vod_play_from",
                  "urlsPath":"$.list[0].vod_play_url","name":"direct"}}}}]}}
            """;
        var svc = service(Map.of(
                "https://api.example/?wd=sample", "{\"list\":[{\"vod_name\":\"样本作品\",\"vod_id\":7}]}",
                "https://api.example/?ids=7", """
                    {"list":[{"vod_name":"样本作品","vod_play_from":"cloud$$$direct",
                      "vod_play_url":"正片$https://media.example/wrong.m3u8$$$第1集$https://media.example/1.m3u8#坏链接$http://media.example/bad.m3u8#第2集$https://media.example/2.m3u8"}]}
                    """
        ), new ArrayList<>());
        var hit = svc.search(content, "sample", 10).getFirst();
        var preview = svc.preview(content, hit.sourceUrl(), hit.title());
        assertEquals("样本作品", preview.title());
        assertEquals(List.of("https://media.example/1.m3u8", "https://media.example/2.m3u8"),
                preview.episodes().stream().map(SubscriptionPlaybackService.Episode::playbackUrl).toList());
        assertThrows(BusinessException.class, () -> svc.preview(content.replace("\"name\":\"direct\"", "\"name\":\"missing\""), hit.sourceUrl(), hit.title()));
    }

    @Test
    void restrictedJsonApiSourceSearchesAndBuildsDirectEpisodes() throws Exception {
        String content = mapper.writeValueAsString(Map.of("exportedMediaSourceDataList", Map.of("mediaSources", List.of(
                Map.of("factoryId", "web-json-api", "version", 1, "arguments", Map.of("name", "API 来源", "apiConfig", Map.of(
                        "searchUrl", "https://api.example/search?q={keyword}",
                        "listPath", "$.data[*]", "namePath", "$.name", "sourcePath", "$.detail",
                        "sourceTemplate", "https://api.example/chapters/{source}",
                        "episodesPath", "$.episodes[*]", "episodeNamePath", "$.name", "playbackPath", "$.media",
                        "coverPath", "$.cover")))))));
        var svc = service(Map.of(
                "https://api.example/search?q=%E6%B5%8B%E8%AF%95",
                "{\"data\":[{\"name\":\"API 作品\",\"detail\":\"one\",\"cover\":\"https://img.example/a.jpg\"}]}",
                "https://api.example/chapters/one",
                "{\"cover\":\"https://img.example/a.jpg\",\"episodes\":[{\"name\":\"第 1 集\",\"media\":\"https://cdn.example/1.m3u8\"}]}"
        ), new ArrayList<>());
        var hits = svc.search(content, "测试", 10);
        assertEquals("API 作品", hits.getFirst().title());
        assertEquals("https://api.example/chapters/one", hits.getFirst().sourceUrl());
        var preview = svc.preview(content, hits.getFirst().sourceUrl(), hits.getFirst().title());
        assertEquals("https://cdn.example/1.m3u8", preview.episodes().getFirst().playbackUrl());
        assertEquals("application/vnd.apple.mpegurl", preview.episodes().getFirst().mimeType());
    }

    @Test
    void restrictedJsonPathRejectsExpressionsAndBoundsResults() {
        var root = mapper.createObjectNode().set("data", mapper.createArrayNode().add(
                mapper.createObjectNode().put("name", "one")));
        assertEquals("one", SubscriptionPlaybackService.restrictedPath(root, "$.data[0].name").getFirst().asText());
        assertThrows(BusinessException.class, () -> SubscriptionPlaybackService.restrictedPath(root, "$..name"));
        assertThrows(BusinessException.class, () -> SubscriptionPlaybackService.restrictedPath(root, "$.data[?(@.name)]"));
        assertThrows(BusinessException.class, () -> SubscriptionPlaybackService.restrictedPath(root, "$.__proto__.name"));
        assertThrows(BusinessException.class, () -> SubscriptionPlaybackService.restrictedPath(root, "$.data[999999999999999999999]"));
        assertThrows(BusinessException.class, () -> SubscriptionPlaybackService.restrictedPath(root,
                "$" + ".data".repeat(33)));
    }

    @Test
    void jsonApiRejectsUnlistedDetailOriginsAndAllowsDeclaredTemplateOrigin() throws Exception {
        String content = mapper.writeValueAsString(Map.of("exportedMediaSourceDataList", Map.of("mediaSources", List.of(
                Map.of("factoryId", "web-json-api", "version", 1, "arguments", Map.of("name", "API 来源", "apiConfig", Map.of(
                        "searchUrl", "https://api.example/search?q={keyword}",
                        "listPath", "$.data[*]", "namePath", "$.name", "sourcePath", "$.detail",
                        "sourceTemplate", "https://chapters.example/{source}",
                        "episodesPath", "$.episodes[*]", "episodeNamePath", "$.name", "playbackPath", "$.media")))))));
        var reads = new ArrayList<String>();
        var svc = service(Map.of(
                "https://api.example/search?q=word",
                "{\"data\":[{\"name\":\"API 作品\",\"detail\":\"one\"}]}",
                "https://chapters.example/one",
                "{\"episodes\":[{\"name\":\"第 1 集\",\"media\":\"https://cdn.example/1.mp4\"}]}"
        ), reads);
        var hit = svc.search(content, "word", 10).getFirst();
        assertEquals("https://chapters.example/one", hit.sourceUrl());
        assertEquals(1, svc.preview(content, hit.sourceUrl(), hit.title()).episodes().size());
        assertThrows(BusinessException.class,
                () -> svc.preview(content, "https://attacker.example/one", hit.title()));
        assertTrue(reads.stream().noneMatch(url -> url.startsWith("https://attacker.example/")));
    }
    @Test
    @EnabledIfEnvironmentVariable(named = "SANYE_LIVE_SUBSCRIPTION", matches = "1")
    void configuredSourceSearchPreviewAndResolveAreUsableToday() throws Exception {
        var root = mapper.readTree(
                SubscriptionFetchPolicy.fetch("https://sub.creamycake.org/v1/css1.json"));
        var sources = root.path("exportedMediaSourceDataList").path("mediaSources");
        int sourceIndex = -1;
        for (int index = 0; index < sources.size(); index++) {
            if ("wedm".equals(sources.get(index).path("arguments").path("name").asText())) { sourceIndex = index; break; }
        }
        assertTrue(sourceIndex >= 0, "当前默认来源不在订阅中");
        String content = mapper.writeValueAsString(root);
        var service = new SubscriptionPlaybackService(mapper);
        var hits = service.search(content, "无职转生", 10, sourceIndex);
        assertFalse(hits.isEmpty(), "默认来源搜索没有作品");
        assertTrue(hits.stream().anyMatch(hit -> !hit.coverUrl().isBlank()), "默认来源搜索结果没有封面");
        var preview = service.preview(content, hits.getFirst().sourceUrl(), hits.getFirst().title(), sourceIndex);
        assertFalse(preview.episodes().isEmpty(), "搜索作品没有选集");
        assertFalse(preview.coverUrl().isBlank(), "默认来源详情没有封面");
        var playable = service.resolve(content, preview.episodes().getFirst().sourcePageUrl(), sourceIndex);
        assertTrue(playable.url().startsWith("https://"), "未解析到公网 HTTPS 媒体");
        assertFalse(playable.mimeType().isBlank(), "媒体类型缺失");
    }
    private String config(String format, String channels, String selector) throws Exception {
        var search = new LinkedHashMap<String, Object>();
        search.put("searchUrl", "https://public.example/search?q={keyword}");
        search.put("subjectFormatId", format);
        search.put("selectorSubjectFormatA", Map.of("selectLists", selector));
        search.put("selectorSubjectFormatIndexed", Map.of("selectNames", ".name", "selectLinks", ".link"));
        search.put("channelFormatId", channels);
        search.put("selectorChannelFormatFlattened", Map.of("selectChannelNames", ".channel", "selectEpisodeLists", ".list", "selectEpisodesFromList", "a"));
        search.put("selectorChannelFormatNoChannel", Map.of("selectEpisodes", ".episode"));
        search.put("matchVideo", Map.of("cookies", "quality=1080", "addHeadersToVideo", Map.of("referer", "")));
        return mapper.writeValueAsString(Map.of("exportedMediaSourceDataList", Map.of("mediaSources", List.of(Map.of("factoryId", "web-selector", "version", 2, "arguments", Map.of("name", "测试来源", "searchConfig", search))))));
    }
    private SubscriptionPlaybackService service(Map<String, String> pages, List<String> reads) {
        return new SubscriptionPlaybackService(mapper, url -> {
            reads.add(url);
            if (!pages.containsKey(url)) throw new java.io.IOException("没有页面");
            return pages.get(url);
        }, url -> SubscriptionFetchPolicy.resolvePublic(URI.create(url), host -> new InetAddress[]{InetAddress.getByName("8.8.8.8")}));
    }
    @Test
    void selectedRuleKeepsSameHostSearchPreviewAndResolveSeparate() throws Exception {
        var first = (com.fasterxml.jackson.databind.node.ObjectNode) mapper.readTree(config("a", "no-channel", ".first"))
            .path("exportedMediaSourceDataList").path("mediaSources").get(0).deepCopy();
        var second = first.deepCopy();
        ((com.fasterxml.jackson.databind.node.ObjectNode) second.path("arguments")).put("name", "第二规则");
        ((com.fasterxml.jackson.databind.node.ObjectNode) second.path("arguments").path("searchConfig")
            .path("selectorSubjectFormatA")).put("selectLists", ".second");
        ((com.fasterxml.jackson.databind.node.ObjectNode) second.path("arguments").path("searchConfig")
            .path("selectorChannelFormatNoChannel")).put("selectEpisodes", ".other-episode");
        var root = mapper.createObjectNode();
        var list = root.putObject("exportedMediaSourceDataList").putArray("mediaSources");
        list.add(first); list.add(second);
        String content = mapper.writeValueAsString(root);
        var svc = service(Map.of(
            "https://public.example/search?q=word", "<a class='first' href='/first'>旧作品</a><a class='second' href='/second'>新作品</a>",
            "https://public.example/second", "<a class='episode' href='/old-play'>旧集</a><a class='other-episode' href='/new-play'>新集</a>",
            "https://public.example/new-play", "<video src='https://cdn.example/new.mp4'></video>"), new ArrayList<>());
        assertEquals("新作品", svc.search(content, "word", 10, 1).getFirst().title());
        var preview = svc.preview(content, "https://public.example/second", "新作品", 1);
        assertEquals("新集", preview.episodes().getFirst().title());
        assertEquals("https://cdn.example/new.mp4", svc.resolve(content, preview.episodes().getFirst().sourcePageUrl(), 1).url());
        assertThrows(BusinessException.class, () -> svc.preview(content, "https://public.example/second", "新作品", 2));
        assertThrows(BusinessException.class, () -> svc.preview(content, "https://public.example/second", "新作品"));
    }
    @Test
    void aSearchGroupedPreviewAndStaticPlaybackNeverReturnPageAsVideo() throws Exception {
        var reads = new ArrayList<String>();
        var svc = service(Map.of(
                "https://public.example/search?q=%E6%B5%8B%E8%AF%95", "<a class='hit' href='/detail'>测试作品</a>",
                "https://public.example/detail", "<b class='channel'>线路一</b><div class='list'><a href='/play/1'>第01集</a><a href='/play/2'>第02集</a></div>",
                "https://public.example/play/1", "<script>const player={url:'https:\\/\\/cdn.example\\/1.m3u8?token=a'};</script>",
                "https://public.example/play/2", "<iframe src='https://parser.example/page'></iframe>"), reads);
        String c = config("a", "index-grouped", ".hit");
        var hits = svc.search(c, "测试", 10);
        assertEquals("https://public.example/detail", hits.getFirst().sourceUrl());
        var preview = svc.preview(c, hits.getFirst().sourceUrl(), "测试作品");
        assertEquals(2, preview.episodes().size());
        assertEquals(2, preview.episodes().get(1).episodeNo());
        assertEquals("", preview.episodes().getFirst().playbackUrl());
        assertEquals("线路一", preview.episodes().getFirst().sourceLabel());
        var playback = svc.resolve(c, preview.episodes().getFirst().sourcePageUrl());
        assertEquals("https://cdn.example/1.m3u8?token=a", playback.url());
        assertEquals("application/vnd.apple.mpegurl", playback.mimeType());
        assertTrue(playback.warnings().stream().anyMatch(w -> w.contains("Referer")));
        assertThrows(BusinessException.class, () -> svc.resolve(c, "https://public.example/play/2"));
        assertFalse(reads.contains("https://parser.example/page"));
    }
    @Test
    void dashManifestIsReturnedWithItsNativeMimeType() throws Exception {
        var reads = new ArrayList<String>();
        var svc = service(Map.of(
                "https://public.example/play", "<script>const player={url:'https:\\/\\/cdn.example\\/video.mpd'};</script>"), reads);
        var playback = svc.resolve(config("a", "no-channel", ".hit"), "https://public.example/play");
        assertEquals("https://cdn.example/video.mpd", playback.url());
        assertEquals("application/dash+xml", playback.mimeType());
    }
    @Test
    void indexedAndNoChannelUseSeparateLinksAndDoNotReuseOtherConfiguration() throws Exception {
        var svc = service(Map.of("https://public.example/search?q=word", "<span class='name'>作品</span><a class='link' href='/detail'></a><a class='other' href='/different'>另一个作品</a>",
                "https://public.example/detail", "<a class='episode' href='/play'>第03集</a>"), new ArrayList<>());
        String c = config("indexed", "no-channel", ".unused");
        assertEquals("作品", svc.search(c, "word", 1).getFirst().title());
        assertEquals(3, svc.preview(c, "https://public.example/detail", "作品").episodes().getFirst().episodeNo());
        assertEquals("另一个作品", svc.search(config("a", "no-channel", ".other"), "word", 1).getFirst().title());
        assertEquals("https://public.example/different", svc.search(config("a", "no-channel", ".other"), "word", 1).getFirst().sourceUrl());
    }
    @Test
    void subscriptionSearchAndPreviewExposeSourceCoversWithoutBorrowingNeighbourImages() throws Exception {
        String searchPage = "<div class='stui-vodlist__box'><div class='thumb'><a href='/detail' data-original='/poster.jpg'></a></div>"
                + "<div class='detail'><h3><a class='hit' href='/detail'>春物</a></h3></div></div>"
                + "<div class='ad'><img src='/ad.jpg'></div>"
                + "<div class='stui-vodlist__box'><div class='thumb'><a href='/different' data-original='/other.jpg'></a></div>"
                + "<div class='detail'><h3><a class='other' href='/different'>另一部</a></h3></div></div>";
        String detailPage = "<meta property='og:image' content='/detail-cover.jpg'><h1>春物</h1><a class='episode' href='/play'>第01集</a>";
        var svc = service(Map.of(
                "https://public.example/search?q=%E6%88%91%E7%9A%84%E9%9D%92%E6%98%A5%E6%81%8B%E7%88%B1%E7%89%A9%E8%AF%AD%E6%9E%9C%E7%84%B6%E6%9C%89%E9%97%AE%E9%A2%98", searchPage,
                "https://public.example/search?q=%E6%98%A5%E7%89%A9", searchPage,
                "https://public.example/detail", detailPage), new ArrayList<>());
        var hit = svc.search(config("a", "no-channel", ".hit,.other"), "春物", 10).getFirst();
        assertEquals("https://public.example/poster.jpg", hit.coverUrl());
        assertEquals("https://public.example/detail-cover.jpg",
                svc.preview(config("a", "no-channel", ".hit,.other"), hit.sourceUrl(), hit.title()).coverUrl());
    }
    @Test
    void registeredPinyinAliasesExpandToCanonicalSearchTerms() {
        assertEquals(List.of("无职转生 第三季", "wuzhizhuansheng3"),
                SearchKeywordAliases.expand("wuzhizhuansheng3"));
        assertEquals(List.of("你的名字", "nidemingzi"), SearchKeywordAliases.expand("nidemingzi"));
    }
    @Test
    void rssResourcesAreNotOnlinePlayback() throws Exception {
        String c = "{\"exportedMediaSourceDataList\":{\"mediaSources\":[{\"factoryId\":\"rss\",\"version\":1,\"arguments\":{\"name\":\"BT\",\"searchConfig\":{\"searchUrl\":\"https://public.example/feed?q={keyword}\"}}}]}}";
        var svc = service(Map.of("https://public.example/feed?q=word", "<rss><channel><item><title>资源</title><link>https://public.example/detail</link><enclosure url='https://public.example/a.torrent'/></item></channel></rss>"), new ArrayList<>());
        var hit = svc.search(c, "word", 5).getFirst();
        assertEquals("resource", hit.type());
        assertEquals("https://public.example/a.torrent", hit.sourceUrl());
        assertThrows(BusinessException.class, () -> svc.preview(c, hit.sourceUrl(), hit.title()));
        assertThrows(BusinessException.class, () -> svc.resolve(c, hit.sourceUrl()));
    }
    @Test
    void noSelectedWebRuleSearchesOnlyRssResources() throws Exception {
        var web = mapper.readTree(config("a", "no-channel", ".hit"))
            .path("exportedMediaSourceDataList").path("mediaSources").get(0);
        var rss = mapper.readTree("{\"factoryId\":\"rss\",\"version\":1,\"arguments\":{\"name\":\"BT\",\"searchConfig\":{\"searchUrl\":\"https://public.example/feed?q={keyword}\"}}}");
        var root = mapper.createObjectNode();
        var sources = root.putObject("exportedMediaSourceDataList").putArray("mediaSources");
        sources.add(web); sources.add(rss);
        var reads = new ArrayList<String>();
        var svc = service(Map.of("https://public.example/feed?q=word",
            "<rss><channel><item><title>资源</title><link>https://public.example/a.torrent</link></item></channel></rss>"), reads);
        var hits = svc.search(mapper.writeValueAsString(root), "word", 10, -1);
        assertEquals(1, hits.size());
        assertEquals("resource", hits.getFirst().type());
        assertEquals(List.of("https://public.example/feed?q=word"), reads);
    }

    @Test
    void multipleSourcesSearchConcurrentlyAndKeepSourceOrder() throws Exception {
        var first = (com.fasterxml.jackson.databind.node.ObjectNode) mapper.readTree(config("a", "no-channel", ".hit"))
            .path("exportedMediaSourceDataList").path("mediaSources").get(0).deepCopy();
        var second = first.deepCopy();
        ((com.fasterxml.jackson.databind.node.ObjectNode) first.path("arguments").path("searchConfig"))
            .put("searchUrl", "https://public.example/a?q={keyword}");
        ((com.fasterxml.jackson.databind.node.ObjectNode) second.path("arguments").path("searchConfig"))
            .put("searchUrl", "https://public.example/b?q={keyword}");
        var root = mapper.createObjectNode();
        var list = root.putObject("exportedMediaSourceDataList").putArray("mediaSources");
        list.add(first); list.add(second);

        CountDownLatch entered = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);
        var service = new SubscriptionPlaybackService(mapper, url -> {
            entered.countDown();
            if (!entered.await(2, TimeUnit.SECONDS)) throw new IllegalStateException("请求未并行进入");
            release.await(2, TimeUnit.SECONDS);
            return url.contains("/a?") ? "<a class='hit' href='/a-detail'>甲</a>"
                : "<a class='hit' href='/b-detail'>乙</a>";
        }, url -> SubscriptionFetchPolicy.resolvePublic(URI.create(url),
            host -> new InetAddress[]{InetAddress.getByName("8.8.8.8")}));

        String content = mapper.writeValueAsString(root);
        var search = CompletableFuture.supplyAsync(() -> service.search(content, "word", 10));
        assertTrue(entered.await(2, TimeUnit.SECONDS), "两个来源必须同时进入请求阶段");
        release.countDown();
        assertEquals(List.of("甲", "乙"), search.get(3, TimeUnit.SECONDS).stream()
            .map(ExternalSearchHitView::title).toList());
    }

    @Test
    void timeoutKeepsCompletedResultsAndCancelsRunningAndQueuedSources() throws Exception {
        var executor = searchExecutor(1, 3);
        var reads = Collections.synchronizedList(new ArrayList<String>());
        var entered = new CountDownLatch(1);
        var interrupted = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var service = new SubscriptionPlaybackService(mapper, url -> {
            reads.add(url);
            if (url.contains("/b?")) {
                entered.countDown();
                try {
                    release.await();
                } catch (InterruptedException failure) {
                    interrupted.countDown();
                    throw failure;
                }
            }
            return "<a class='hit' href='/detail'>已完成</a>";
        }, url -> {}, executor, Duration.ofMillis(500));
        try {
            String content = searchSources("a", "b", "c");
            var result = CompletableFuture.supplyAsync(() -> service.search(content, "word", 10));
            assertTrue(entered.await(2, TimeUnit.SECONDS));
            assertEquals(List.of("已完成"), result.get(2, TimeUnit.SECONDS).stream()
                .map(ExternalSearchHitView::title).toList());
            assertTrue(interrupted.await(2, TimeUnit.SECONDS));
            executor.submit(() -> {}).get(2, TimeUnit.SECONDS);
            assertEquals(List.of("https://public.example/a?q=word", "https://public.example/b?q=word"), reads);
            assertTrue(executor.getQueue().isEmpty());
            assertEquals(1, service.search(searchSources("d"), "word", 10).size());
        } finally {
            release.countDown();
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(2, TimeUnit.SECONDS));
        }
    }

    @Test
    void saturationReturnsRateLimitedAndRemovesAlreadyQueuedWork() throws Exception {
        var executor = searchExecutor(1, 1);
        var occupied = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var reads = new ArrayList<String>();
        executor.execute(() -> {
            occupied.countDown();
            try { release.await(); }
            catch (InterruptedException failure) { Thread.currentThread().interrupt(); }
        });
        try {
            assertTrue(occupied.await(2, TimeUnit.SECONDS));
            var service = new SubscriptionPlaybackService(mapper, url -> {
                reads.add(url);
                return "";
            }, url -> {}, executor, Duration.ofSeconds(5));
            var failure = assertThrows(BusinessException.class,
                () -> service.search(searchSources("a", "b"), "word", 10));
            assertEquals(ErrorCode.RATE_LIMITED, failure.errorCode());
            assertTrue(failure.getMessage().contains("繁忙"));
            assertEquals(1, executor.getQueue().remainingCapacity());
            release.countDown();
            executor.submit(() -> {}).get(2, TimeUnit.SECONDS);
            assertTrue(reads.isEmpty());
        } finally {
            release.countDown();
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(2, TimeUnit.SECONDS));
        }
    }

    @Test
    void callerInterruptionPreservesFlagAndPartialResultsAndCleansPendingWork() throws Exception {
        var executor = searchExecutor(1, 3);
        var entered = new CountDownLatch(1);
        var interrupted = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var reads = Collections.synchronizedList(new ArrayList<String>());
        var preserved = new AtomicBoolean();
        var result = new AtomicReference<List<ExternalSearchHitView>>();
        var failure = new AtomicReference<Throwable>();
        var service = new SubscriptionPlaybackService(mapper, url -> {
            reads.add(url);
            if (url.contains("/b?")) {
                entered.countDown();
                try { release.await(); }
                catch (InterruptedException stopped) {
                    interrupted.countDown();
                    throw stopped;
                }
            }
            return "<a class='hit' href='/detail'>已完成</a>";
        }, url -> {}, executor, Duration.ofSeconds(5));
        String content = searchSources("a", "b", "c");
        var caller = new Thread(() -> {
            try {
                result.set(service.search(content, "word", 10));
                preserved.set(Thread.currentThread().isInterrupted());
            } catch (Throwable stopped) { failure.set(stopped); }
        });
        try {
            caller.start();
            assertTrue(entered.await(2, TimeUnit.SECONDS));
            caller.interrupt();
            caller.join(2000);
            assertFalse(caller.isAlive());
            assertNull(failure.get());
            assertTrue(preserved.get());
            assertEquals(List.of("已完成"), result.get().stream().map(ExternalSearchHitView::title).toList());
            assertTrue(interrupted.await(2, TimeUnit.SECONDS));
            executor.submit(() -> {}).get(2, TimeUnit.SECONDS);
            assertEquals(2, reads.size());
            assertTrue(executor.getQueue().isEmpty());
        } finally {
            caller.interrupt();
            release.countDown();
            caller.join(2000);
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(2, TimeUnit.SECONDS));
        }
    }

    @Test
    void deadlineIncludesSourcePreparationAndExpiredSearchDoesNotFetch() throws Exception {
        var executor = searchExecutor(1, 1);
        var reads = new ArrayList<String>();
        try {
            var service = new SubscriptionPlaybackService(mapper, url -> {
                reads.add(url);
                return "";
            }, url -> {}, executor, Duration.ofNanos(1));
            assertThrows(BusinessException.class, () -> service.search(searchSources("a"), "word", 10));
            assertTrue(reads.isEmpty());
            assertEquals(0, executor.getTaskCount());
        } finally {
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(2, TimeUnit.SECONDS));
        }
    }

    private ThreadPoolExecutor searchExecutor(int workers, int capacity) {
        return new ThreadPoolExecutor(workers, workers, 0, TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(capacity), new ThreadPoolExecutor.AbortPolicy());
    }

    private String searchSources(String... paths) throws Exception {
        var root = mapper.createObjectNode();
        var sources = root.putObject("exportedMediaSourceDataList").putArray("mediaSources");
        for (String path : paths) {
            var source = (com.fasterxml.jackson.databind.node.ObjectNode) mapper.readTree(config("a", "no-channel", ".hit"))
                .path("exportedMediaSourceDataList").path("mediaSources").get(0).deepCopy();
            ((com.fasterxml.jackson.databind.node.ObjectNode) source.path("arguments").path("searchConfig"))
                .put("searchUrl", "https://public.example/" + path + "?q={keyword}");
            sources.add(source);
        }
        return mapper.writeValueAsString(root);
    }

    @Test
    void rejectsForeignOriginsUnsupportedRulesInvalidJsonAndPrivateMedia() throws Exception {
        var reads = new ArrayList<String>();
        var svc = new SubscriptionPlaybackService(mapper, url -> { reads.add(url); return "<video src='https://127.0.0.1/a.mp4'></video>"; },
                url -> SubscriptionFetchPolicy.resolvePublic(URI.create(url), host -> new InetAddress[]{InetAddress.getByName(host)}));
        String c = config("a", "no-channel", ".hit");
        for (String url : List.of("http://public.example/detail", "https://private.example/detail", "https://public.example:444/detail", "https://localhost/detail"))
            assertThrows(BusinessException.class, () -> svc.preview(c, url, null));
        assertTrue(reads.isEmpty());
        assertThrows(BusinessException.class, () -> svc.resolve(c, "https://public.example/play"));
        assertThrows(BusinessException.class, () -> svc.search(c + " {}", "word", 1));
        assertThrows(BusinessException.class, () -> svc.search(config("javascript", "no-channel", ".hit"), "word", 1));
        assertThrows(BusinessException.class, () -> svc.search(c, " ", 1));
    }
}
