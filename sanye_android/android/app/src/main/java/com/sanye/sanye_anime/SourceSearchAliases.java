package com.sanye.sanye_anime;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 与 PC 订阅搜索共享同一组明确作品简称；未知关键词不扩张。 */
final class SourceSearchAliases {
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

    private SourceSearchAliases() {}

    static List<String> expand(String keyword) {
        String trimmed = keyword == null ? "" : keyword.trim();
        if (trimmed.isBlank()) return List.of();
        String canonical = ALIASES.getOrDefault(key(trimmed), trimmed);
        return key(canonical).equals(key(trimmed)) ? List.of(trimmed) : List.of(canonical, trimmed);
    }

    private static String key(String value) {
        return Normalizer.normalize(value, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT)
                .replaceAll("[\\p{P}\\p{S}\\s]+", "");
    }
}
