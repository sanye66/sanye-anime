package com.sanye.sanye_anime;

import java.util.Locale;

/** 根据 GL_RENDERER 决定是否运行四遍 CNN；软件后端直接使用轻量增强。 */
final class Media3Anime4KPolicy {
    private Media3Anime4KPolicy() {}

    static boolean supportsNetwork(String renderer) {
        if (renderer == null || renderer.isBlank()) return false;
        String normalized = renderer.toLowerCase(Locale.ROOT);
        return !normalized.contains("swiftshader")
                && !normalized.contains("software")
                && !normalized.contains("llvmpipe")
                && !normalized.contains("offscreen")
                && !normalized.contains("mesa");
    }
}
