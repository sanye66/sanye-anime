package com.sanye.anime.sanye_anime;

import com.sanye.anime.sanye_core.exception.BusinessException;
import com.sanye.anime.sanye_core.exception.ErrorCode;
import com.sanye.anime.sanye_core.web.PageResult;
import com.sanye.anime.sanye_anime.store.AnimeCatalogStore;
import org.springframework.stereotype.Service;

import java.text.Collator;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 作品目录服务（T-D-02/T-D-04）：列表组合筛选 + 分页（仅已发布）、详情聚合。
 * 数据面经 AnimeCatalogStore（内存/PG 双实现，T-B-04），接口契约不变。
 */
@Service
public class AnimeCatalogService {

    private static final Set<String> CONTENT_KINDS = Set.of("main", "special", "movie");
    private static final Set<String> SORTS = Set.of("catalog", "newest", "score", "title");
    private static final Pattern LANGUAGE_PATTERN = Pattern.compile("^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$");
    private static final Pattern SEASON_PATTERN = Pattern.compile("第\\s*([一二三四五六七八九十\\d]+)\\s*季", Pattern.CASE_INSENSITIVE);
    private static final Pattern ENGLISH_SEASON_PATTERN = Pattern.compile("\\bseason\\s*(\\d+)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern PART_PATTERN = Pattern.compile("\\bpart[\\s._-]*(\\d+)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CHINESE_PART_PATTERN = Pattern.compile("第\\s*([一二三四五六七八九十\\d]+)\\s*部分");
    private final AnimeCatalogStore catalogStore;

    /** 注入目录存储，确保公开查询始终通过统一发布状态校验。 */
    public AnimeCatalogService(AnimeCatalogStore catalogStore) {
        this.catalogStore = catalogStore;
    }

    /** 校验筛选参数，组合已发布数据、简介和标签后执行分页。 */
    public PageResult<AnimeMemoryStore.AnimeCard> list(String keyword, String type, String status,
                                                       Integer year, Integer yearBefore, int page, int size) {
        return list(keyword, type, status, null, null, null, year, yearBefore, "catalog", page, size);
    }

    public PageResult<AnimeMemoryStore.AnimeCard> list(String keyword, String type, String status, String tag,
                                                       Integer year, Integer yearBefore, int page, int size) {
        return list(keyword, type, status, tag, null, null, year, yearBefore, "catalog", page, size);
    }

    public PageResult<AnimeMemoryStore.AnimeCard> list(String keyword, String type, String status, String tag,
                                                       String kind, Integer season, Integer year, Integer yearBefore,
                                                       String sort, int page, int size) {
        return list(keyword, type, status, tag, kind, season, null, null, null, year, yearBefore,
                sort, page, size);
    }

    public PageResult<AnimeMemoryStore.AnimeCard> list(String keyword, String type, String status, String tag,
                                                       String kind, Integer season, String language,
                                                       Integer broadcastYear, Integer broadcastQuarter,
                                                       Integer year, Integer yearBefore,
                                                       String sort, int page, int size) {
        if (keyword != null && keyword.length() > 100) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "关键词不能超过 100 字");
        }
        if (type != null && type.length() > 20) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "类型参数过长");
        }
        if (status != null && status.length() > 20) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "状态参数过长");
        }
        if (tag != null && tag.length() > 20) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "标签参数过长");
        }
        String safeKind = kind == null || kind.isBlank() ? null : kind.trim().toLowerCase(Locale.ROOT);
        if (safeKind != null && !CONTENT_KINDS.contains(safeKind)) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "作品形态仅支持 main、special 或 movie");
        }
        if (season != null && (season < 1 || season > 100)) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "季度必须在 1 到 100 之间");
        }
        String safeLanguage = language == null || language.isBlank() ? null : language.trim().toLowerCase(Locale.ROOT);
        if (safeLanguage != null && !LANGUAGE_PATTERN.matcher(safeLanguage).matches()) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "语言必须使用 BCP-47 形式");
        }
        if (broadcastYear != null && (broadcastYear < 1900 || broadcastYear > 2100)) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "播出年份必须在 1900 到 2100 之间");
        }
        if (broadcastQuarter != null && (broadcastQuarter < 1 || broadcastQuarter > 4)) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "播出季度必须在 1 到 4 之间");
        }
        String safeSort = sort == null || sort.isBlank() ? "catalog" : sort.trim().toLowerCase(Locale.ROOT);
        if (!SORTS.contains(safeSort)) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "排序仅支持 catalog、newest、score 或 title");
        }
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 50);
        String normalizedKeyword = normalizeForMatch(keyword);
        List<AnimeMemoryStore.AnimeCard> all = catalogStore.publishedCards().stream()
                .filter(a -> normalizedKeyword.isBlank()
                        || normalizeForMatch(a.title() + a.originalTitle()).contains(normalizedKeyword))
                .filter(a -> type == null || type.isBlank() || a.type().equals(type))
                .filter(a -> !matchesStatus(a, status))
                .filter(a -> tag == null || tag.isBlank() || a.tags().contains(tag))
                .filter(a -> safeKind == null || contentKind(a).equals(safeKind))
                .filter(a -> season == null || seasonOf(a) == season)
                .filter(a -> safeLanguage == null || safeLanguage.equals(a.language()))
                .filter(a -> broadcastYear == null || broadcastYear.equals(a.broadcastYear()))
                .filter(a -> broadcastQuarter == null || broadcastQuarter.equals(a.broadcastQuarter()))
                .filter(a -> year == null || a.year() == year)
                .filter(a -> yearBefore == null || a.year() <= yearBefore)
                .toList();
        List<AnimeMemoryStore.AnimeCard> sorted = new ArrayList<>(all);
        sorted.sort(comparator(safeSort));
        List<AnimeMemoryStore.AnimeCard> rows = sorted.stream()
                .skip((long) (safePage - 1) * safeSize)
                .limit(safeSize)
                .toList();
        return PageResult.of(rows, safePage, safeSize, sorted.size());
    }

    /** 只允许读取已发布作品的详情，避免草稿通过公开接口泄露。 */
    public AnimeMemoryStore.AnimeDetail detail(long id) {
        AnimeMemoryStore.AnimeDetail detail = catalogStore.detailOf(id);
        if (detail == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND);
        }
        return detail;
    }

    /** 生成首页聚合；标签决定完整目录、非剧场版或剧场版内容。 */
    public AnimeMemoryStore.HomeResponse home(String tab) {
        return home(HomeTab.parse(tab));
    }

    /** 按已校验标签过滤首页候选，FEATURED 保持原全量行为。 */
    public AnimeMemoryStore.HomeResponse home(HomeTab tab) {
        List<AnimeMemoryStore.AnimeCard> published = catalogStore.publishedCards().stream()
                .filter(card -> switch (tab) {
                    case FEATURED -> true;
                    case JV -> !"movie".equals(contentKind(card));
                    case MOVIE -> "movie".equals(contentKind(card));
                })
                .toList();
        List<AnimeMemoryStore.AnimeCard> recent = published.stream()
                .filter(a -> a.updateText() != null
                        && (a.updateText().contains("更新") || a.updateText().equals("已完结")))
                .sorted((a, b) -> Integer.compare(b.year(), a.year()))
                .limit(4)
                .toList();
        List<AnimeMemoryStore.AnimeCard> popular = published.stream()
                .sorted((a, b) -> Double.compare(b.score(), a.score()))
                .limit(4)
                .toList();
        // 导入器写入的作品可能还没有评分和排期文案，单独按目录编号展示，避免导入成功后首页完全不可见。
        List<AnimeMemoryStore.AnimeCard> imported = published.stream()
                .filter(a -> a.updateText() == null || a.updateText().isBlank())
                .sorted(Comparator.comparingLong(AnimeMemoryStore.AnimeCard::id))
                .limit(6)
                .toList();
        return new AnimeMemoryStore.HomeResponse(
                List.of(),
                List.of(
                        new AnimeMemoryStore.HomeSection("recent", "最近更新", recent),
                        new AnimeMemoryStore.HomeSection("popular", "热门动漫", popular),
                        new AnimeMemoryStore.HomeSection("imported", "最近导入", imported)
                ),
                List.of());
    }

    /** 返回官网首屏所需的少量精选作品，限制数量避免公开接口过载。 */
    public List<AnimeMemoryStore.AnimeCard> publicHomePicks() {
        return catalogStore.publishedCards().stream().limit(3).toList();
    }

    /**
     * 状态筛选：连载中 → 更新文案含“更新”；已完结 → 更新文案为“已完结”；其余按原文匹配。
     */
    private boolean matchesStatus(AnimeMemoryStore.AnimeCard card, String status) {
        if (status == null || status.isBlank()) {
            return false;
        }
        if ("连载中".equals(status)) {
            return card.updateText() == null || !card.updateText().contains("更新");
        }
        if ("已完结".equals(status)) {
            return !"已完结".equals(card.updateText());
        }
        return !status.equals(card.updateText()) && !status.equals(card.status());
    }

    private Comparator<AnimeMemoryStore.AnimeCard> comparator(String sort) {
        Collator collator = Collator.getInstance(Locale.CHINA);
        collator.setStrength(Collator.PRIMARY);
        return switch (sort) {
            case "newest" -> Comparator.comparingInt(AnimeMemoryStore.AnimeCard::year).reversed()
                    .thenComparingLong(AnimeMemoryStore.AnimeCard::id);
            case "score" -> Comparator.comparingDouble(AnimeMemoryStore.AnimeCard::score).reversed()
                    .thenComparingLong(AnimeMemoryStore.AnimeCard::id);
            case "title" -> Comparator.comparing(AnimeMemoryStore.AnimeCard::title, collator)
                    .thenComparingLong(AnimeMemoryStore.AnimeCard::id);
            default -> Comparator.comparing((AnimeMemoryStore.AnimeCard card) -> seriesKey(card.title()), collator)
                    .thenComparingInt(this::catalogOrder)
                    .thenComparingLong(AnimeMemoryStore.AnimeCard::id);
        };
    }

    private String contentKind(AnimeMemoryStore.AnimeCard card) {
        String title = card.title() == null ? "" : card.title();
        if ("剧场版".equals(card.type()) || card.tags().contains("剧场版")
                || title.matches(".*(?:剧场版|电影版|電影版).*")) {
            return "movie";
        }
        if (card.tags().contains("特别篇") || card.tags().contains("OAD") || card.tags().contains("OVA")
                || title.matches("(?i).*(?:\\bOAD\\b|\\bOVA\\b|特别篇|特別篇).*")) {
            return "special";
        }
        return "main";
    }

    private int seasonOf(AnimeMemoryStore.AnimeCard card) {
        String title = card.title() == null ? "" : card.title();
        Matcher matcher = SEASON_PATTERN.matcher(title);
        if (!matcher.find()) matcher = ENGLISH_SEASON_PATTERN.matcher(title);
        return matcher.find(0) ? numeric(matcher.group(1)) : 0;
    }

    private int partOf(AnimeMemoryStore.AnimeCard card) {
        String title = card.title() == null ? "" : card.title();
        Matcher matcher = PART_PATTERN.matcher(title);
        if (!matcher.find()) matcher = CHINESE_PART_PATTERN.matcher(title);
        return matcher.find(0) ? numeric(matcher.group(1)) : 0;
    }

    private int catalogOrder(AnimeMemoryStore.AnimeCard card) {
        return switch (contentKind(card)) {
            case "movie" -> 100;
            case "special" -> 900;
            default -> Math.max(1, seasonOf(card)) * 100 + (partOf(card) > 0 ? 1 : 0);
        };
    }

    private String seriesKey(String title) {
        String source = title == null ? "" : title;
        return normalizeForMatch(source
                .replaceAll("(?i)\\bseason\\s*\\d+\\b", "")
                .replaceAll("(?i)\\bpart[\\s._-]*\\d+\\b", "")
                .replaceAll("第\\s*[一二三四五六七八九十\\d]+\\s*(?:季|部分)", "")
                .replaceAll("(?i)[（(]?\\s*(?:OAD|OVA|特别篇|特別篇)\\s*[)）]?", "")
                .replaceAll("(?:剧场版|电影版|電影版)", "")
                .replaceAll("[\\s·:：\\-—]+$", ""));
    }

    private int numeric(String value) {
        if (value == null || value.isBlank()) return 0;
        if (value.matches("\\d+")) return Integer.parseInt(value);
        return switch (value) {
            case "一" -> 1;
            case "二" -> 2;
            case "三" -> 3;
            case "四" -> 4;
            case "五" -> 5;
            case "六" -> 6;
            case "七" -> 7;
            case "八" -> 8;
            case "九" -> 9;
            case "十" -> 10;
            default -> 0;
        };
    }

    private String normalizeForMatch(String value) {
        String normalized = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT);
        return normalized.replaceAll("[\\p{P}\\p{S}\\s]+", "");
    }
}
