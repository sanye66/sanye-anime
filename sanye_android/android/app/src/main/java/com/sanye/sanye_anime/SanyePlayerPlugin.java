package com.sanye.sanye_anime;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.util.Log;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SanyePlayer")
public class SanyePlayerPlugin extends Plugin {
    private static final String TAG = "SanyePlayer";
    private int previousOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
    private boolean landscapeRequested;
    private SystemPlaybackController systemPlayback;
    private boolean foreground = true;

    @PluginMethod
    public void getSystemPlaybackCapabilities(PluginCall call) {
        call.resolve(new JSObject().put("supported", true).put("backgroundPlayback", true));
    }

    @PluginMethod
    public void updateSystemPlayback(PluginCall call) {
        Activity activity = getActivity();
        String id = call.getString("id");
        if (activity == null || id == null || id.isEmpty()) {
            call.reject("系统播放会话不可用", "E_PLAYER_SESSION");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                if (systemPlayback == null || !systemPlayback.owns(id)) {
                    if (!Boolean.TRUE.equals(call.getBoolean("initialize"))) {
                        call.resolve(new JSObject().put("accepted", false));
                        return;
                    }
                    if (systemPlayback != null) systemPlayback.close();
                    systemPlayback = new SystemPlaybackController(activity, id,
                        event -> notifyListeners("systemPlaybackAction", event), foreground,
                        Boolean.TRUE.equals(call.getBoolean("allowBackgroundPlayback")));
                } else {
                    systemPlayback.setAllowBackground(Boolean.TRUE.equals(call.getBoolean("allowBackgroundPlayback")));
                }
                boolean accepted = systemPlayback.update(call.getString("title", "sanye_anime"),
                    call.getString("episode", ""), call.getDouble("duration", 0.0), call.getDouble("position", 0.0),
                    Boolean.TRUE.equals(call.getBoolean("playing")), Boolean.TRUE.equals(call.getBoolean("explicitPlay")),
                    Boolean.TRUE.equals(call.getBoolean("buffering")), Boolean.TRUE.equals(call.getBoolean("ended")),
                    call.getDouble("rate", 1.0));
                call.resolve(new JSObject().put("accepted", accepted));
            } catch (Exception failure) {
                call.reject("系统播放状态同步失败", "E_PLAYER_SESSION", failure);
            }
        });
    }

    @PluginMethod
    public void requestSystemPlaybackFocus(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) { call.resolve(new JSObject().put("accepted", false)); return; }
        activity.runOnUiThread(() -> {
            try {
                boolean accepted = systemPlayback != null && systemPlayback.owns(call.getString("id", ""))
                    && systemPlayback.acquireFocus(true);
                call.resolve(new JSObject().put("accepted", accepted));
            } catch (Exception failure) {
                call.reject("播放音频焦点不可用", "E_PLAYER_FOCUS", failure);
            }
        });
    }

    @PluginMethod
    public void releaseSystemPlayback(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) { call.resolve(); return; }
        activity.runOnUiThread(() -> {
            if (systemPlayback != null && systemPlayback.owns(call.getString("id", ""))) {
                systemPlayback.close();
                systemPlayback = null;
            }
            call.resolve();
        });
    }

    @Override
    protected void handleOnPause() {
        foreground = false;
        if (systemPlayback != null) systemPlayback.setForeground(false);
        super.handleOnPause();
    }

    @Override
    protected void handleOnResume() {
        foreground = true;
        if (systemPlayback != null) systemPlayback.setForeground(true);
        super.handleOnResume();
    }

    @PluginMethod
    public void setLandscape(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled"));
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("播放窗口不可用", "E_PLAYER_WINDOW");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                if (enabled && !landscapeRequested) {
                    previousOrientation = activity.getRequestedOrientation();
                    activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    landscapeRequested = true;
                } else if (!enabled && landscapeRequested) {
                    activity.setRequestedOrientation(previousOrientation);
                    landscapeRequested = false;
                }
            } catch (Exception failure) {
                // 窗口在回调执行前被销毁时以前会把 Promise 永久挂起：客户端只 catch 不设超时，
                // 界面就一直停在「旋转中」。这里明确回错（VQ-60）。
                Log.w(TAG, "横竖屏切换失败", failure);
                call.reject("横竖屏切换失败", "E_PLAYER_WINDOW", failure);
                return;
            }
            call.resolve(new JSObject());
        });
    }

    /** 横屏全屏时收起状态栏和导航栏，退出后立即恢复，避免系统栏占用画面。 */
    @PluginMethod
    public void setImmersive(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled"));
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("播放窗口不可用", "E_PLAYER_WINDOW");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
                controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                if (enabled) {
                    // 全屏时内容可以铺满整块屏幕（含刘海/挖孔区），与网页侧的 viewport-fit=cover 配套，
                    // 否则横屏会沿挖孔留出一条空白，画面看起来被推到一边。
                    // minSdk 29 > P(28)，版本判断是死代码（lint ObsoleteSdkInt），这里直接执行。
                    WindowManager.LayoutParams attributes = window.getAttributes();
                    attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                    window.setAttributes(attributes);
                    WindowCompat.setDecorFitsSystemWindows(window, false);
                    controller.hide(WindowInsetsCompat.Type.systemBars());
                } else {
                    WindowCompat.setDecorFitsSystemWindows(window, true);
                    WindowManager.LayoutParams attributes = window.getAttributes();
                    attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
                    window.setAttributes(attributes);
                    controller.show(WindowInsetsCompat.Type.systemBars());
                }
            } catch (Exception failure) {
                Log.w(TAG, "全屏系统栏切换失败", failure);
                call.reject("全屏切换失败", "E_PLAYER_WINDOW", failure);
                return;
            }
            call.resolve(new JSObject());
        });
    }

    /** 播放中保持屏幕常亮，暂停、出错或退出播放器时立即恢复系统休眠策略。 */
    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled"));
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("播放窗口不可用", "E_PLAYER_WINDOW");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                if (enabled) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } catch (Exception failure) {
                Log.w(TAG, "屏幕常亮切换失败", failure);
                call.reject("屏幕常亮切换失败", "E_PLAYER_WINDOW", failure);
                return;
            }
            call.resolve(new JSObject());
        });
    }

    /** WebView 播放页的外部播放入口；请求头和本地字幕不会静默丢弃。 */
    @PluginMethod
    public void openExternalPlayback(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("播放窗口不可用", "E_PLAYER_WINDOW");
            return;
        }
        try {
            java.util.Map<String, String> headers = new java.util.LinkedHashMap<>();
            JSObject supplied = call.getObject("requestHeaders");
            if (supplied != null) {
                java.util.Iterator<String> keys = supplied.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    Object value = supplied.get(key);
                    if (!(value instanceof String)) throw new IllegalArgumentException("媒体请求头必须为字符串");
                    headers.put(key, (String) value);
                }
            }
            headers = Media3PlaybackPolicy.requestHeaders(headers);
            android.net.Uri uri = android.net.Uri.parse(Media3PlaybackPolicy.externalPlaybackUri(
                    call.getString("url", ""), headers).toString());
            String mime = Media3PlaybackPolicy.externalPlaybackMimeType(call.getString("mimeType", ""));
            android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_VIEW)
                    .setDataAndType(uri, mime)
                    .putExtra(android.content.Intent.EXTRA_TITLE, call.getString("title", "正在播放"));
            if (intent.resolveActivity(activity.getPackageManager()) == null) {
                call.reject("未找到可打开此视频的外部播放器", "E_EXTERNAL_PLAYER_MISSING");
                return;
            }
            activity.runOnUiThread(() -> {
                try {
                    activity.startActivity(android.content.Intent.createChooser(intent, "选择外部播放器"));
                    call.resolve(new JSObject().put("accepted", true));
                } catch (Exception failure) {
                    call.reject("外部播放器暂时不可用", "E_EXTERNAL_PLAYER", failure);
                }
            });
        } catch (Exception failure) {
            call.reject(failure.getMessage() == null ? "外部播放器暂时不可用" : failure.getMessage(),
                    "E_EXTERNAL_PLAYER_SOURCE", failure);
        }
    }

    /**
     * WebView 重载后 JS 侧会重新下发一次横竖屏状态，插件内的标志必须回到初始值，
     * 否则「上次播放退出后仍是横屏」会让下一次进入播放器不再下发横屏请求（VQ-60）。
     *
     * 同时把窗口上的状态一起复位（VQ-62）：此前只复位了插件里的两个布尔量，
     * 「常亮 / 沉浸式 / 方向锁 / 挖孔模式」会留在窗口上；重载后的 JS 只要没有重新下发
     * enabled=false，用户就会拿到永不熄屏或锁死横屏的残留状态。
     */
    @Override
    protected void handleOnDestroy() {
        if (systemPlayback != null) {
            systemPlayback.close();
            systemPlayback = null;
        }
        final boolean restoreOrientation = landscapeRequested;
        final int orientation = previousOrientation;
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                try {
                    Window window = activity.getWindow();
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    WindowManager.LayoutParams attributes = window.getAttributes();
                    attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
                    window.setAttributes(attributes);
                    WindowCompat.setDecorFitsSystemWindows(window, true);
                    WindowCompat.getInsetsController(window, window.getDecorView()).show(WindowInsetsCompat.Type.systemBars());
                    if (restoreOrientation) activity.setRequestedOrientation(orientation);
                } catch (Exception failure) {
                    Log.w(TAG, "退出播放器时复位窗口状态失败", failure);
                }
            });
        }
        landscapeRequested = false;
        previousOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
        super.handleOnDestroy();
    }
}
