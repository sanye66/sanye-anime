package com.sanye.anime.sanye_anime;

import com.sanye.anime.sanye_core.web.PageResult;
import com.sanye.anime.sanye_anime.store.InMemoryAnimeCatalogStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AnimeCatalogServiceTest {

    private final AnimeCatalogService service = new AnimeCatalogService(new InMemoryAnimeCatalogStore());

    @BeforeEach
    void resetCatalog() {
        AnimeMemoryStore.resetForTest();
    }

    @Test
    void listAllReturnsPublishedOnly() {
        PageResult<AnimeMemoryStore.AnimeCard> result = service.list(null, null, null, null, null, 1, 20);
        assertEquals(15, result.items().size());
        assertTrue(result.items().stream().allMatch(card -> card.status().equals("已发布")));
    }

    @Test
    void keywordMatchesTitleButNotTags() {
        PageResult<AnimeMemoryStore.AnimeCard> byTitle = service.list("星海", null, null, null, null, 1, 20);
        assertEquals(1, byTitle.items().size());
        assertEquals("星海回声", byTitle.items().get(0).title());

        PageResult<AnimeMemoryStore.AnimeCard> byTag = service.list("悬疑", null, null, null, null, 1, 20);
        assertTrue(byTitle.total() > 0);
        assertEquals(0, byTag.total());
    }

    @Test
    void tagFilterMatchesExactLabelsOnly() {
        PageResult<AnimeMemoryStore.AnimeCard> tagged = service.list(null, null, null, "悬疑", null, null, 1, 50);
        assertTrue(tagged.total() > 0);
        assertTrue(tagged.items().stream().allMatch(card -> card.tags().contains("悬疑")));
        assertEquals(0, service.list(null, null, null, "悬", null, null, 1, 50).total());
    }

    @Test
    void typeFilterWorks() {
        PageResult<AnimeMemoryStore.AnimeCard> result = service.list(null, "剧场版", null, null, null, 1, 20);
        assertTrue(result.total() >= 2);
        assertTrue(result.items().stream().allMatch(card -> card.type().equals("剧场版")));
    }

    @Test
    void statusFilterMapsChineseLabels() {
        PageResult<AnimeMemoryStore.AnimeCard> airing = service.list(null, null, "连载中", null, null, 1, 50);
        assertTrue(airing.total() >= 7);
        assertTrue(airing.items().stream().allMatch(card -> card.updateText().contains("更新")));

        PageResult<AnimeMemoryStore.AnimeCard> finished = service.list(null, null, "已完结", null, null, 1, 50);
        assertTrue(finished.total() >= 5);
        assertTrue(finished.items().stream().allMatch(card -> card.updateText().equals("已完结")));
    }

    @Test
    void missingUpdateTextRemainsReadableWithoutInventingScheduleOrStatus() {
        var card = new AnimeMemoryStore.AnimeCard(91004L, "recovery-null", "", "TV", 2026, 0,
                "已发布", "", List.of(), null);
        AnimeMemoryStore.addCard(card, "recovery");
        assertEquals(1, service.list("recovery-null", null, null, null, null, 1, 50).total());
        assertEquals(0, service.list("recovery-null", null, "连载中", null, null, 1, 50).total());
        assertEquals(0, service.list("recovery-null", null, "已完结", null, null, 1, 50).total());
        assertEquals(1, service.list("recovery-null", null, "已发布", null, null, 1, 50).total());
        assertTrue(service.detail(card.id()).schedule().isEmpty());
    }

    @Test
    void yearAndYearBeforeFilter() {
        PageResult<AnimeMemoryStore.AnimeCard> exact = service.list(null, null, null, 2025, null, 1, 50);
        assertTrue(exact.total() >= 4);
        assertTrue(exact.items().stream().allMatch(card -> card.year() == 2025));

        PageResult<AnimeMemoryStore.AnimeCard> before = service.list(null, null, null, null, 2022, 1, 50);
        assertTrue(before.total() >= 1);
        assertTrue(before.items().stream().allMatch(card -> card.year() <= 2022));
    }

    @Test
    void paginationCalculatesPages() {
        PageResult<AnimeMemoryStore.AnimeCard> page1 = service.list(null, null, null, null, null, 1, 6);
        assertEquals(6, page1.items().size());
        assertEquals(15, page1.total());
        assertEquals(3, page1.totalPages());

        PageResult<AnimeMemoryStore.AnimeCard> page3 = service.list(null, null, null, null, null, 3, 6);
        assertEquals(3, page3.items().size());
    }

    @Test
    void kindSeasonAndStableSortApplyBeforePagination() {
        List<AnimeMemoryStore.AnimeCard> fixtures = List.of(
                new AnimeMemoryStore.AnimeCard(92001, "身份测试 第三季", "", "电视动画", 2026, 8.8,
                        "已发布", "", List.of(), "已完结"),
                new AnimeMemoryStore.AnimeCard(92002, "身份测试 第二季 Part.2", "", "电视动画", 2026, 9.0,
                        "已发布", "", List.of(), "已完结"),
                new AnimeMemoryStore.AnimeCard(92003, "身份测试 第一季", "", "电视动画", 2026, 9.2,
                        "已发布", "", List.of(), "已完结"),
                new AnimeMemoryStore.AnimeCard(92004, "身份测试 第二季", "", "电视动画", 2026, 9.4,
                        "已发布", "", List.of(), "已完结"),
                new AnimeMemoryStore.AnimeCard(92005, "身份测试 OAD", "", "电视动画", 2026, 8.5,
                        "已发布", "", List.of("特别篇"), "已完结"),
                new AnimeMemoryStore.AnimeCard(92006, "身份测试 剧场版", "", "剧场版", 2025, 9.6,
                        "已发布", "", List.of("剧场版"), "已完结")
        );
        fixtures.forEach(card -> AnimeMemoryStore.addCard(card, "identity-test"));

        PageResult<AnimeMemoryStore.AnimeCard> ordered = service.list("身份测试", null, null, null,
                "main", null, null, null, "catalog", 1, 2);
        assertEquals(List.of("身份测试 第一季", "身份测试 第二季"), ordered.items().stream().map(AnimeMemoryStore.AnimeCard::title).toList());
        assertEquals(4, ordered.total());
        assertEquals(2, ordered.totalPages());

        PageResult<AnimeMemoryStore.AnimeCard> secondSeason = service.list("身份测试", null, null, null,
                "main", 2, null, null, "title", 1, 50);
        assertEquals(2, secondSeason.total());
        assertTrue(secondSeason.items().stream().allMatch(card -> card.title().contains("第二季")));

        assertEquals(List.of("身份测试 OAD"), service.list("身份测试", null, null, null,
                "special", null, null, null, "catalog", 1, 50).items().stream().map(AnimeMemoryStore.AnimeCard::title).toList());
        assertEquals(List.of("身份测试 剧场版"), service.list("身份测试", null, null, null,
                "movie", null, null, null, "catalog", 1, 50).items().stream().map(AnimeMemoryStore.AnimeCard::title).toList());

        assertThrows(RuntimeException.class, () -> service.list(null, null, null, null,
                "unknown", null, null, null, "catalog", 1, 20));
        assertThrows(RuntimeException.class, () -> service.list(null, null, null, null,
                null, 0, null, null, "catalog", 1, 20));
        assertThrows(RuntimeException.class, () -> service.list(null, null, null, null,
                null, null, null, null, "random", 1, 20));
    }

    @Test
    void languageAndBroadcastQuarterUseStructuredFields() {
        AnimeMemoryStore.addCard(new AnimeMemoryStore.AnimeCard(
                93001, "元数据测试 日文", "", "电视动画", 2021, 8.8, "已发布", "",
                List.of(), "已完结", "ja", 2021, 1), "metadata");
        AnimeMemoryStore.addCard(new AnimeMemoryStore.AnimeCard(
                93002, "元数据测试 英文", "", "电视动画", 2021, 8.6, "已发布", "",
                List.of(), "已完结", "en", 2021, 1), "metadata");

        PageResult<AnimeMemoryStore.AnimeCard> japanese = service.list(
                "元数据测试", null, null, null, null, null, "ja", 2021, 1,
                null, null, "catalog", 1, 50);
        assertEquals(1, japanese.total());
        assertEquals("元数据测试 日文", japanese.items().get(0).title());

        assertEquals(2, service.list(
                "元数据测试", null, null, null, null, null, null, 2021, 1,
                null, null, "catalog", 1, 50).total());
        assertEquals(0, service.list(
                "元数据测试", null, null, null, null, null, "ja", 2021, 2,
                null, null, "catalog", 1, 50).total());

        assertThrows(RuntimeException.class, () -> service.list(
                null, null, null, null, null, null, "javascript", null, null,
                null, null, "catalog", 1, 20));
        assertThrows(RuntimeException.class, () -> service.list(
                null, null, null, null, null, null, null, 1899, null,
                null, null, "catalog", 1, 20));
        assertThrows(RuntimeException.class, () -> service.list(
                null, null, null, null, null, null, null, null, 5,
                null, null, "catalog", 1, 20));
    }

    @Test
    void detailIncludesCharactersSimilarAndSchedule() {
        AnimeMemoryStore.AnimeDetail detail = service.detail(1);
        assertEquals("星海回声", detail.title());
        assertEquals(3, detail.characters().size());
        assertEquals(3, detail.similar().size());
        assertTrue(detail.schedule().size() >= 3);
        assertTrue(detail.similar().stream().noneMatch(card -> card.id() == 1));
    }

    @Test
    void homeTabsHaveDistinctFilteredContentAndRejectUnknownValues() {
        AnimeMemoryStore.HomeResponse featured = service.home("FEATURED");
        AnimeMemoryStore.HomeResponse jv = service.home("jv");
        AnimeMemoryStore.HomeResponse movie = service.home(" MOVIE ");

        List<AnimeMemoryStore.AnimeCard> allFeatured = featured.sections().stream()
                .flatMap(section -> section.anime().stream())
                .toList();
        List<AnimeMemoryStore.AnimeCard> jvCards = jv.sections().stream()
                .flatMap(section -> section.anime().stream())
                .toList();
        List<AnimeMemoryStore.AnimeCard> movieCards = movie.sections().stream()
                .flatMap(section -> section.anime().stream())
                .toList();

        assertFalse(allFeatured.isEmpty());
        assertTrue(allFeatured.stream().anyMatch(this::isMovie));
        assertTrue(allFeatured.stream().anyMatch(card -> !isMovie(card)));
        assertFalse(jvCards.isEmpty());
        assertTrue(jvCards.stream().noneMatch(this::isMovie));
        assertFalse(movieCards.isEmpty());
        assertTrue(movieCards.stream().allMatch(this::isMovie));
        assertThrows(RuntimeException.class, () -> service.home("INVALID"));
        assertThrows(RuntimeException.class, () -> service.home(""));
    }

    private boolean isMovie(AnimeMemoryStore.AnimeCard card) {
        return "剧场版".equals(card.type()) || card.tags().contains("剧场版")
                || card.title().matches(".*(?:剧场版|电影版|電影版).*");
    }
}
