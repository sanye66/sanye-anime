package com.sanye.anime.sanye_anime;

import com.sanye.anime.sanye_core.exception.BusinessException;
import com.sanye.anime.sanye_core.exception.ErrorCode;

import java.util.Locale;

/**
 * 首页公开标签。FEATURED 保持完整聚合，JV 排除剧场版，MOVIE 只返回剧场版。
 */
public enum HomeTab {
    FEATURED,
    JV,
    MOVIE;

    /** 接受大小写和首尾空白，但只生成稳定的大写缓存键。 */
    public static HomeTab parse(String value) {
        if (value == null || value.isBlank()) {
            throw invalid();
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw invalid();
        }
    }

    private static BusinessException invalid() {
        return new BusinessException(ErrorCode.PARAM_INVALID, "首页标签仅支持 FEATURED、JV 或 MOVIE");
    }
}
