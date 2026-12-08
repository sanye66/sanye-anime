package com.sanye.sanye_anime;

/**
 * 热状态对画质增强的上限。
 *
 * <p>Android thermal status：0=NONE、1=LIGHT、2=MODERATE、3=SEVERE、4=CRITICAL、
 * 5=EMERGENCY、6=SHUTDOWN。温度升高后不自动回升，避免在临界温度附近反复切换 shader。
 */
final class Media3ThermalPolicy {
    static final int MODERATE = 2;
    static final int SEVERE = 3;

    private Media3ThermalPolicy() {}

    static String constrain(String requestedMode, int thermalStatus) {
        String mode = Media3EnhancementPolicy.normalize(requestedMode);
        if (thermalStatus >= SEVERE) return Media3EnhancementPolicy.OFF;
        if (thermalStatus >= MODERATE && Media3EnhancementPolicy.QUALITY.equals(mode)) {
            return Media3EnhancementPolicy.PERFORMANCE;
        }
        return mode;
    }

    static String description(int thermalStatus) {
        if (thermalStatus >= 5) return "设备温度过高";
        if (thermalStatus >= SEVERE) return "设备温度较高";
        if (thermalStatus >= MODERATE) return "设备温度升高";
        return "";
    }
}
