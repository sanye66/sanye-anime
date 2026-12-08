package com.sanye.sanye_anime;

import android.os.PowerManager;

/**
 * 按设备内存、低内存标记和热状态选择 Media3 常驻预算。
 *
 * 高性能档刻意不大幅放大默认值：当前缺少实体设备整集内存曲线，144 MiB
 * 仍是已知上限。低内存档降低缓冲、退避缓冲和解码上限，避免后台被杀与发热。
 */
final class Media3MemoryPolicy {
    enum Tier { LOW, STANDARD, HIGH }

    record Budget(
            Tier tier,
            int minBufferMs,
            int maxBufferMs,
            int startBufferMs,
            int rebufferMs,
            int backBufferMs,
            int targetBufferBytes,
            int maxVideoWidth,
            int maxVideoHeight,
            String reason) {}

    static final Budget LOW = new Budget(
            Tier.LOW, 15_000, 20_000, 800, 2_000, 15_000,
            64 * 1024 * 1024, 1280, 720, "低内存或高负载热状态");
    static final Budget STANDARD = new Budget(
            Tier.STANDARD, 24_000, 30_000, 800, 2_000, 24_000,
            112 * 1024 * 1024, 1920, 1080, "标准设备预算");
    static final Budget HIGH = new Budget(
            Tier.HIGH, 30_000, 35_000, 800, 2_000, 30_000,
            144 * 1024 * 1024, 1920, 1080, "高性能设备保持已校准的 1080p 安全上限");

    private Media3MemoryPolicy() {}

    static Budget select(long totalMemoryBytes, boolean lowRamDevice, int thermalStatus) {
        if (lowRamDevice || totalMemoryBytes > 0 && totalMemoryBytes <= 3L * 1024 * 1024 * 1024) return LOW;
        Budget budget = totalMemoryBytes > 0 && totalMemoryBytes >= 8L * 1024 * 1024 * 1024 ? HIGH : STANDARD;
        if (thermalStatus >= PowerManager.THERMAL_STATUS_SEVERE) return LOW;
        return budget;
    }
}
