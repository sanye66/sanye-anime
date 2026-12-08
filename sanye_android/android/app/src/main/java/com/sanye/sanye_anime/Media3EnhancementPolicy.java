package com.sanye.sanye_anime;

/**
 * 原生 Media3 画质档位映射。
 *
 * <p>WebView 路径可以运行完整 Anime4K；原生 Media3 路径只开放一个可承受的轻量锐化 effect，
 * 并沿用 Animeko 的做法把效果接入播放器 effect graph，而不是在 View 层再叠一层 Canvas。
 */
final class Media3EnhancementPolicy {
    static final String OFF = "off";
    static final String PERFORMANCE = "performance";
    static final String QUALITY = "quality";

    private Media3EnhancementPolicy() {}

    static String normalize(String value) {
        if (value == null) return OFF;
        switch (value.trim().toLowerCase(java.util.Locale.ROOT)) {
            case PERFORMANCE:
            case "fast":
                return PERFORMANCE;
            case QUALITY:
            case "balanced":
            case "sharp":
            case "restore":
            case "upscale":
                return QUALITY;
            default:
                return OFF;
        }
    }

    /** 只把原生菜单实际支持的两档写回 WebView 设置，避免覆盖为不存在的档位。 */
    static String qualityProfile(String mode) {
        return PERFORMANCE.equals(normalize(mode)) ? "fast" : QUALITY.equals(normalize(mode)) ? "sharp" : "off";
    }

    static String label(String mode) {
        String normalized = normalize(mode);
        if (PERFORMANCE.equals(normalized)) return "性能";
        if (QUALITY.equals(normalized)) return "质量";
        return "关闭";
    }

    static boolean enabled(String mode) {
        return !OFF.equals(normalize(mode));
    }
}
