package com.sanye.sanye_anime;

/**
 * 原生画质增强的持续掉帧预算。
 *
 * <p>单次掉帧可能来自起播、场景切换或系统调度，不立即降档；只有连续五秒的观测窗口内，
 * 丢帧数达到源帧率的 8% 才降一档。原画档不会触发任何自动变化。
 */
final class Media3EnhancementBudget {
    static final long WINDOW_MS = 5_000;
    static final float MAX_DROP_RATIO = 0.08f;
    private long startedAt;
    private int droppedFrames;

    synchronized String observe(String mode, long nowMs, int newDroppedFrames, float sourceFps) {
        String normalized = Media3EnhancementPolicy.normalize(mode);
        if (Media3EnhancementPolicy.OFF.equals(normalized)) {
            reset();
            return normalized;
        }
        if (startedAt == 0) startedAt = nowMs;
        droppedFrames += Math.max(0, newDroppedFrames);
        long elapsed = Math.max(0, nowMs - startedAt);
        if (elapsed < WINDOW_MS) return normalized;
        float fps = Float.isFinite(sourceFps) && sourceFps > 0 ? sourceFps : 30f;
        float expectedFrames = Math.max(1f, fps * elapsed / 1000f);
        boolean overBudget = droppedFrames / expectedFrames >= MAX_DROP_RATIO;
        startedAt = nowMs;
        droppedFrames = 0;
        return overBudget ? downgrade(normalized) : normalized;
    }

    static String downgrade(String mode) {
        String normalized = Media3EnhancementPolicy.normalize(mode);
        if (Media3EnhancementPolicy.QUALITY.equals(normalized)) {
            return Media3EnhancementPolicy.PERFORMANCE;
        }
        return Media3EnhancementPolicy.OFF;
    }

    synchronized void reset() {
        startedAt = 0;
        droppedFrames = 0;
    }
}
