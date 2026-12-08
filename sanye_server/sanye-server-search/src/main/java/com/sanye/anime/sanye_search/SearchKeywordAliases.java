package com.sanye.anime.sanye_search;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 为明确的作品简称补充正式标题，同时保留用户原词的正常召回。 */
final class SearchKeywordAliases {

    private static final Map<String, String> ALIASES = Map.ofEntries(
            Map.entry("春物", "我的青春恋爱物语果然有问题"),
            Map.entry("俺ガイル", "我的青春恋爱物语果然有问题"),
            Map.entry("oregairu", "我的青春恋爱物语果然有问题"),
            Map.entry("无职", "无职转生"),
            Map.entry("wuzhizhuansheng", "无职转生"),
            Map.entry("wzzs", "无职转生"),
            Map.entry("mushokutensei", "无职转生"),
            Map.entry("wuzhizhuansheng3", "无职转生 第三季"),
            Map.entry("wuzhizhuansheng2", "无职转生 第二季"),
            Map.entry("wuzhizhuansheng2part2", "无职转生 第二季 Part.2"),
            Map.entry("wuzhizhuanshengoad", "无职转生 OAD"),
            Map.entry("nidemingzi", "你的名字"),
            Map.entry("ndmz", "你的名字"),
            Map.entry("yourname", "你的名字")
    );

    private SearchKeywordAliases() {
    }

    static String resolve(String keyword) {
        String trimmed = keyword == null ? "" : keyword.trim();
        return ALIASES.getOrDefault(aliasKey(trimmed), trimmed);
    }

    /** 正式标题优先，原词随后；普通关键词只返回自身。 */
    static List<String> expand(String keyword) {
        String trimmed = keyword == null ? "" : keyword.trim();
        if (trimmed.isBlank()) {
            return List.of();
        }
        String canonical = resolve(trimmed);
        if (aliasKey(canonical).equals(aliasKey(trimmed))) {
            return List.of(trimmed);
        }
        return List.of(canonical, trimmed);
    }

    private static String aliasKey(String value) {
        return Normalizer.normalize(value, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT)
                .replaceAll("[\\p{P}\\p{S}\\s]+", "");
    }
}
