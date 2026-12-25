package com.sanye.sanye_anime;

import android.app.AlertDialog;
import android.app.ActivityManager;
import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.util.Rational;
import android.content.Intent;
import android.content.Context;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.ui.PlayerControlView;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.TimeBar;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

@UnstableApi
public final class SanyeMediaPlayerActivity extends AppCompatActivity {
    private static final String TRACK_PREFERENCES = "sanye_media3_tracks";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService subtitleIo = Executors.newSingleThreadExecutor();
    private WeakReference<SanyeMedia3Plugin> owner = new WeakReference<>(null);
    private Bundle request;
    private ExoPlayer player;
    private MediaSession mediaSession;
    private Media3PlaybackMetrics metrics;
    private Media3PlaybackWatchdog watchdog;
    private final Media3BufferingSuggestion bufferingSuggestion = new Media3BufferingSuggestion();
    private Media3VideoMetrics videoMetrics;
    private Player.Listener playbackListener;
    private AnalyticsListener analyticsListener;
    private volatile boolean handoff;
    private boolean locked;
    private boolean boosting;
    private float boostRestoreRate;
    private Button lockButton;
    private LinearLayout transitionPanel;
    private TextView transitionLabel;
    private boolean endedPanel;
    private int autoNextRemaining;
    private final Runnable handoffTimeout = () -> {
        if (!handoff || this.closing) return;
        toast("切换等待超时，请重试或选择其他线路");
        close("closed", null);
    };
    private final Runnable autoNextTick = new Runnable() {
        @Override public void run() {
            if (!canAutoNext() || !endedPanel) { cancelAutoNext(); return; }
            if (autoNextRemaining <= 0) { close("action", "next"); return; }
            transitionLabel.setText(getString(R.string.sanye_media3_auto_next, autoNextRemaining--));
            main.postDelayed(this, 1000);
        }
    };
    private AtomicLong renderedPositionUs = new AtomicLong(C.TIME_UNSET);
    private boolean userSeeking;
    private long seekBufferStartedAt = C.TIME_UNSET;
    private Media3SafeDataSource.NetworkLoads mediaLoads;
    private boolean seekRetryVisible;
    private PlayerView video;
    private PlayerControlView controls;
    private LinearLayout root;
    private FrameLayout stage;
    private TextView gestureHud;
    private final Runnable hideGestureHud = () -> { if (gestureHud != null) gestureHud.setVisibility(View.GONE); };
    private TextView heading;
    private TextView status;
    private LinearLayout playbackNotices;
    private ActionBar actionBar;
    private Button fullScreenButton;
    private Button episodesButton;
    private Button nextButton;
    private Button switchLineButton;
    private Button cancelAutoNextButton;
    private boolean fullscreen;
    private boolean pictureInPicture;
    private boolean pictureInPictureRequested;
    private boolean stopped;
    private boolean wasPictureInPicture;
    private boolean firstFrame;
    private volatile boolean closing;
    private boolean foreground;
    private boolean resumedOnce;
    private String error = "";
    private String errorCode = "";
    private volatile int generation;
    private File subtitleFile;
    private String subtitleSource;
    private long subtitleOffset;
    private String subtitleRequestToken = "";
    private String trackPreferenceScope = "";
    private String audioTrackPreference = "";
    private String subtitleTrackPreference = "";
    private boolean audioTrackPreferenceApplied = true;
    private boolean subtitleTrackPreferenceApplied = true;
    private String enhancementMode = Media3EnhancementPolicy.OFF;
    private String appliedEnhancementMode = "";
    private boolean enhancementChanged;
    private final Media3EnhancementBudget enhancementBudget = new Media3EnhancementBudget();
    private int enhancementRuntimeFallbacksRemaining = 2;
    private PowerManager powerManager;
    private PowerManager.OnThermalStatusChangedListener thermalListener;
    private int thermalStatus = PowerManager.THERMAL_STATUS_NONE;
    private Media3MemoryPolicy.Budget memoryBudget = Media3MemoryPolicy.STANDARD;
    private long lastEnhancementDroppedFrames;
    private long lastEnhancementSampleAt;
    private final Media3SubtitlePlayback subtitlePlayback = new Media3SubtitlePlayback();
    private final Runnable progress = new Runnable() {
        @Override public void run() {
            if (player != null && !closing) {
                if (handoff) return;
                if (checkBudget()) return;
                checkEnhancementBudget();
                emit(null, null, false);
                main.postDelayed(this, 1000);
            }
        }
    };
    private final Runnable sleep = () -> {
        if (player != null) {
            subtitlePlayback.cancel();
            player.pause();
            emit("sleep", null, false);
            toast("睡眠定时已暂停播放");
        }
    };
    private final ActivityResultLauncher<String[]> subtitlePicker = registerForActivityResult(
            new ActivityResultContracts.OpenDocument(), uri -> {
                boolean valid = !closing && !handoff && request != null
                        && subtitleRequestToken.equals(request.getString("token"));
                subtitleRequestToken = "";
                if (!valid) { subtitlePlayback.cancel(); return; }
                subtitlePlayback.returned();
                resumeAfterSubtitlePicker();
                if (uri != null) importSubtitle(uri);
            });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setVolumeControlStream(android.media.AudioManager.STREAM_MUSIC);
        Bundle incoming = getIntent().getBundleExtra("request");
        SanyeMedia3Plugin plugin = SanyeMedia3Plugin.owner(incoming);
        if (plugin == null || savedInstanceState != null) { finish(); return; }
        owner = new WeakReference<>(plugin);
        plugin.attach(this);
        powerManager = getSystemService(PowerManager.class);
        thermalStatus = powerManager == null ? PowerManager.THERMAL_STATUS_NONE : powerManager.getCurrentThermalStatus();
        if (powerManager != null) {
            thermalListener = status -> main.post(() -> applyThermalStatus(status));
            powerManager.addThermalStatusListener(getMainExecutor(), thermalListener);
        }
        buildInterface();
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (locked) { setLocked(false); return; }
                if (handoff) { close("closed", null); return; }
                if (fullscreen) setFullscreen(false);
                else close("closed", null);
            }
        });
        replace(incoming);
    }

    private void buildInterface() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(8, 20, 40));
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            androidx.core.graphics.Insets safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return insets;
        });
        heading = text(18);
        heading.setMaxLines(2);
        heading.setEllipsize(android.text.TextUtils.TruncateAt.END);
        heading.setPadding(dp(16), dp(12), dp(16), dp(8));
        root.addView(heading, new LinearLayout.LayoutParams(-1, -2));
        video = new PlayerView(this);
        video.setUseController(true);
        video.setControllerAutoShow(true);
        video.setControllerHideOnTouch(true);
        video.setControllerShowTimeoutMs(3200);
        GestureDetector gestures = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(@NonNull MotionEvent event) { return true; }
            @Override public boolean onSingleTapConfirmed(@NonNull MotionEvent event) {
                if (pictureInPicture || locked || handoff) return false;
                video.performClick();
                return true;
            }
            @Override public boolean onDoubleTap(@NonNull MotionEvent event) {
                if (player == null || closing || locked || handoff || pictureInPicture || !player.isCurrentMediaItemSeekable()) return false;
                long delta = event.getX() < video.getWidth() / 2f ? -10000 : 10000;
                long duration = player.getDuration();
                player.seekTo(Math.max(0, duration > 0 ? Math.min(duration, player.getCurrentPosition() + delta) : player.getCurrentPosition() + delta));
                video.showController();
                toast(delta < 0 ? "后退 10 秒" : "前进 10 秒");
                return true;
            }
            @Override public boolean onScroll(MotionEvent start, @NonNull MotionEvent current, float distanceX, float distanceY) {
                if (start == null || player == null || locked || handoff || pictureInPicture || boosting || Math.abs(current.getY() - start.getY()) < dp(24)
                        || Math.abs(current.getY() - start.getY()) < Math.abs(current.getX() - start.getX()) * 1.5) return false;
                float delta = distanceY / Math.max(dp(180), video.getHeight());
                if (start.getX() < video.getWidth() / 2f) {
                    WindowManager.LayoutParams params = getWindow().getAttributes();
                    float brightness = params.screenBrightness < 0 ? .5f : params.screenBrightness;
                    params.screenBrightness = Math.max(.02f, Math.min(1f, brightness + delta));
                    getWindow().setAttributes(params);
                    gestureHint("亮度 " + Math.round(params.screenBrightness * 100) + "%");
                } else {
                    player.setVolume(Math.max(0, Math.min(1, player.getVolume() + delta)));
                    gestureHint("音量 " + Math.round(player.getVolume() * 100) + "%");
                }
                return true;
            }
            @Override public void onLongPress(@NonNull MotionEvent event) {
                if (player == null || closing || handoff || locked || pictureInPicture || endedPanel || boosting) return;
                boostRestoreRate = player.getPlaybackParameters().speed;
                boosting = true;
                player.setPlaybackSpeed(2);
                gestureHint("临时 2 倍速，松开恢复");
            }
        });
        // 单击在 GestureDetector 确认后调用 PlayerView.performClick，双击/滑动不能被误识别为单击。
        video.setOnTouchListener(new View.OnTouchListener() {
            @android.annotation.SuppressLint("ClickableViewAccessibility")
            @Override public boolean onTouch(View view, MotionEvent event) {
                gestures.onTouchEvent(event);
                if (event.getActionMasked() == MotionEvent.ACTION_UP || event.getActionMasked() == MotionEvent.ACTION_CANCEL) restoreBoost();
                return true;
            }
        });
        video.setBackgroundColor(Color.BLACK);
        video.setResizeMode(androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT);
        video.setKeepContentOnPlayerReset(false);
        stage = new FrameLayout(this);
        stage.setBackgroundColor(Color.BLACK);
        stage.addView(video, new FrameLayout.LayoutParams(-1, -1));
        root.addView(stage, new LinearLayout.LayoutParams(-1, dp(180)));
        root.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> resizeVideo());
        controls = video.findViewById(androidx.media3.ui.R.id.exo_controller);
        controls.setShowTimeoutMs(3200);
        controls.setShowNextButton(false);
        controls.setShowPreviousButton(false);
        View progressView = controls.findViewById(androidx.media3.ui.R.id.exo_progress);
        if (progressView instanceof TimeBar) ((TimeBar) progressView).addListener(new TimeBar.OnScrubListener() {
            @Override public void onScrubStart(@NonNull TimeBar timeBar, long position) { userSeeking = true; cancelAutoNext(); checkBudget(); }
            @Override public void onScrubMove(@NonNull TimeBar timeBar, long position) { gestureHint("跳转至 " + timeLabel(position)); }
            @Override public void onScrubStop(@NonNull TimeBar timeBar, long position, boolean canceled) {
                userSeeking = false;
                if (watchdog != null) watchdog.discontinuity(SystemClock.elapsedRealtime(), renderedPositionUs.get());
            }
        });
        actionBar = new ActionBar(this);
        actionBar.setBackgroundColor(Color.rgb(8, 20, 40));
        stage.addView(actionBar, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        actionBar.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) ->
                updateControllerInsets());
        gestureHud = text(16);
        gestureHud.setPadding(dp(16), dp(8), dp(16), dp(8));
        gestureHud.setBackgroundColor(Color.argb(200, 8, 20, 40));
        gestureHud.setVisibility(View.GONE);
        stage.addView(gestureHud, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
        video.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) visibility -> {
            if (!pictureInPicture) actionBar.setVisibility(fullscreen ? visibility : View.VISIBLE);
        });
        button("返回", () -> close("closed", null));
        fullScreenButton = button("放大", () -> setFullscreen(!fullscreen));
        episodesButton = button("选集", this::episodes);
        nextButton = button("下一集", () -> close("action", "next"));
        lockButton = button("锁定", () -> setLocked(!locked));
        button("工具", this::tools);
        switchLineButton = actionButton("切换线路");
        switchLineButton.setVisibility(View.GONE);
        switchLineButton.setOnClickListener(view -> {
            String action = switchLineButton.getText().toString();
            updateBufferingSuggestion(SystemClock.elapsedRealtime());
            if (view.getVisibility() != View.VISIBLE || !action.contentEquals(switchLineButton.getText())) return;
            switch (action) {
                case "重试定位" -> retryMedia(true);
                case "重试播放" -> retryMedia(false);
                case "切换线路" -> close("action", "switch");
            }
        });
        status = text(14);
        status.setPadding(dp(16), dp(10), dp(16), dp(10));
        status.setBackgroundColor(Color.argb(235, 8, 20, 40));
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setVisibility(View.GONE);
        FrameLayout statusSlot = new FrameLayout(this);
        statusSlot.addView(status, new FrameLayout.LayoutParams(-2, -2, Gravity.START | Gravity.CENTER_VERTICAL));
        playbackNotices = new LinearLayout(this);
        playbackNotices.setGravity(Gravity.CENTER_VERTICAL);
        playbackNotices.addView(statusSlot, new LinearLayout.LayoutParams(0, -2, 1));
        LinearLayout.LayoutParams actionLayout = new LinearLayout.LayoutParams(-2, -2);
        actionLayout.setMarginStart(dp(8));
        playbackNotices.addView(switchLineButton, actionLayout);
        FrameLayout.LayoutParams noticesLayout = new FrameLayout.LayoutParams(-1, -2, Gravity.TOP);
        noticesLayout.setMarginStart(dp(12));
        noticesLayout.setMarginEnd(dp(12));
        stage.addView(playbackNotices, noticesLayout);
        transitionPanel = new LinearLayout(this);
        transitionPanel.setOrientation(LinearLayout.VERTICAL);
        transitionPanel.setGravity(Gravity.CENTER);
        transitionPanel.setPadding(dp(16), dp(12), dp(16), dp(12));
        transitionPanel.setBackgroundColor(Color.argb(235, 8, 20, 40));
        transitionLabel = text(16);
        transitionPanel.addView(transitionLabel);
        transitionPanel.setVisibility(View.GONE);
        stage.addView(transitionPanel, new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER));
        setContentView(root);
        controls.show();
    }

    private TextView text(int size) {
        TextView view = new TextView(this);
        view.setTextColor(Color.rgb(248, 243, 231));
        view.setTextSize(size);
        return view;
    }

    private void gestureHint(String label) {
        if (gestureHud == null) return;
        gestureHud.setText(label); gestureHud.setVisibility(View.VISIBLE);
        main.removeCallbacks(hideGestureHud); main.postDelayed(hideGestureHud, 800);
    }

    private Button button(String label, Runnable action) {
        Button button = actionButton(label);
        actionBar.addView(button, new ViewGroup.LayoutParams(-2, -2));
        button.setOnClickListener(view -> {
            if (locked && button != lockButton && !"返回".contentEquals(button.getText())) return;
            if (handoff && button != lockButton && !"返回".contentEquals(button.getText())) return;
            action.run();
        });
        return button;
    }

    private Button actionButton(String label) {
        Button button = new Button(this);
        button.setText(label);
        button.setTextSize(13);
        button.setAllCaps(false);
        button.setTextColor(new android.content.res.ColorStateList(
                new int[][] { new int[] { -android.R.attr.state_enabled }, new int[] {} },
                new int[] { Color.rgb(151, 169, 184), Color.rgb(232, 238, 245) }));
        button.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(18, 42, 63)));
        button.setMinWidth(dp(48));
        button.setMinimumWidth(dp(48));
        button.setMinHeight(dp(48));
        button.setMinimumHeight(dp(48));
        button.setPadding(dp(10), 0, dp(10), 0);
        return button;
    }

    private static final class ActionBar extends ViewGroup {
        private record Row(List<View> buttons, int width, int height) {}
        private final List<Row> rows = new ArrayList<>();

        ActionBar(Context context) { super(context); }

        @Override protected void onMeasure(int widthSpec, int heightSpec) {
            int width = MeasureSpec.getSize(widthSpec);
            rows.clear();
            List<View> buttons = new ArrayList<>();
            int rowWidth = 0, rowHeight = 0, totalHeight = 0;
            for (int index = 0; index < getChildCount(); index++) {
                View button = getChildAt(index);
                if (button.getVisibility() == View.GONE) continue;
                measureChild(button, widthSpec, heightSpec);
                int buttonWidth = button.getMeasuredWidth();
                if (!buttons.isEmpty() && rowWidth + buttonWidth > width) {
                    rows.add(new Row(buttons, rowWidth, rowHeight));
                    totalHeight += rowHeight;
                    buttons = new ArrayList<>();
                    rowWidth = rowHeight = 0;
                }
                buttons.add(button);
                rowWidth += buttonWidth;
                rowHeight = Math.max(rowHeight, button.getMeasuredHeight());
            }
            if (!buttons.isEmpty()) rows.add(new Row(buttons, rowWidth, rowHeight));
            setMeasuredDimension(width, resolveSize(totalHeight + rowHeight, heightSpec));
        }

        @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
            int width = right - left, y = 0;
            for (Row row : rows) {
                int x = (width - row.width()) / 2;
                for (View button : row.buttons()) {
                    int w = button.getMeasuredWidth(), h = button.getMeasuredHeight();
                    int childLeft = getLayoutDirection() == View.LAYOUT_DIRECTION_RTL ? width - x - w : x;
                    int childTop = y + (row.height() - h) / 2;
                    button.layout(childLeft, childTop, childLeft + w, childTop + h);
                    x += w;
                }
                y += row.height();
            }
        }
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private String timeLabel(long position) {
        long seconds = Math.max(0, position / 1000);
        return String.format(Locale.ROOT, "%02d:%02d", seconds / 60, seconds % 60);
    }

    private void restoreBoost() {
        if (!boosting) return;
        boosting = false;
        if (player != null) player.setPlaybackSpeed(boostRestoreRate);
    }

    private void setLocked(boolean enabled) {
        boolean unlocking = locked && !enabled;
        locked = enabled;
        if (locked) clearBufferingSuggestion();
        restoreBoost();
        lockButton.setText(enabled ? "解锁" : "锁定");
        video.setUseController(!enabled && !handoff);
        for (int index = 0; index < actionBar.getChildCount(); index++) {
            View child = actionBar.getChildAt(index);
            child.setEnabled(!enabled || child == lockButton || (child instanceof Button && "返回".contentEquals(((Button) child).getText())));
        }
        if (enabled) {
            video.hideController();
            actionBar.setVisibility(View.VISIBLE);
        } else if (unlocking && !handoff && !pictureInPicture) {
            video.showController();
        }
    }

    private Button panelButton(String label, Runnable action) {
        Button entry = new Button(this);
        entry.setText(label);
        entry.setAllCaps(false);
        entry.setTextColor(Color.rgb(8, 20, 40));
        entry.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(234, 242, 196)));
        transitionPanel.addView(entry, new LinearLayout.LayoutParams(-1, -2));
        entry.setOnClickListener(view -> {
            if (locked && !"返回".equals(label)) { toast("请先解锁"); return; }
            action.run();
        });
        return entry;
    }

    private void showTransition(String message, boolean waiting) {
        transitionPanel.removeViews(1, transitionPanel.getChildCount() - 1);
        transitionLabel.setText(message);
        transitionPanel.setVisibility(View.VISIBLE);
        panelButton(waiting ? "取消并返回" : "返回", () -> close("closed", null));
    }

    private boolean canAutoNext() {
        return request != null && player != null && Media3Tuning.autoNext(request.getBoolean("hasNext", false),
                request.getBoolean("autoNext", true), foreground || allowsBackgroundPlayback(), pictureInPicture,
                !player.getPlayWhenReady(), handoff);
    }

    private void cancelAutoNext() {
        main.removeCallbacks(autoNextTick);
        if (cancelAutoNextButton != null) {
            cancelAutoNextButton.setVisibility(View.GONE);
            cancelAutoNextButton = null;
        }
        if (endedPanel && transitionLabel != null) transitionLabel.setText("播放结束");
    }

    private void showEnded() {
        if (endedPanel || handoff || closing) return;
        endedPanel = true;
        clearBufferingSuggestion();
        transitionPanel.removeViews(1, transitionPanel.getChildCount() - 1);
        transitionLabel.setText("播放结束");
        transitionPanel.setVisibility(View.VISIBLE);
        panelButton("重播", () -> {
            cancelAutoNext(); endedPanel = false; transitionPanel.setVisibility(View.GONE);
            if (player != null) {
                watchdog = new Media3PlaybackWatchdog(SystemClock.elapsedRealtime(), request.getInt("firstFrameTimeoutMs", 30000));
                player.seekTo(0); player.play();
            }
        });
        if (request.getBoolean("hasNext", false)) panelButton("下一集", () -> close("action", "next"));
        boolean autoNext = canAutoNext();
        if (autoNext) cancelAutoNextButton = panelButton("取消自动连播", this::cancelAutoNext);
        panelButton("返回", () -> close("closed", null));
        if (autoNext) { autoNextRemaining = Media3Tuning.AUTO_NEXT_SECONDS; main.post(autoNextTick); }
    }

    private void resizeVideo() {
        if (video == null) return;
        LinearLayout.LayoutParams layout = (LinearLayout.LayoutParams) stage.getLayoutParams();
        boolean expanded = fullscreen || pictureInPicture;
        int availableWidth = root.getWidth() - root.getPaddingLeft() - root.getPaddingRight();
        int availableHeight = root.getHeight() - root.getPaddingTop() - root.getPaddingBottom() - heading.getHeight();
        int width = expanded ? -1 : Math.max(1, Math.min(availableWidth, availableHeight * 4 / 3));
        int height = expanded ? 0 : Math.max(1, width * 9 / 16);
        float weight = expanded ? 1f : 0f;
        if (layout.width != width || layout.height != height || layout.weight != weight || layout.gravity != Gravity.CENTER_HORIZONTAL) {
            layout.width = width;
            layout.height = height;
            layout.weight = weight;
            layout.gravity = Gravity.CENTER_HORIZONTAL;
            stage.setLayoutParams(layout);
        }
        FrameLayout.LayoutParams image = (FrameLayout.LayoutParams) video.getLayoutParams();
        if (image.width != -1 || image.height != -1 || image.gravity != Gravity.CENTER) {
            image.width = -1; image.height = -1; image.gravity = Gravity.CENTER; video.setLayoutParams(image);
        }
        FrameLayout.LayoutParams toolbar = (FrameLayout.LayoutParams) actionBar.getLayoutParams();
        int toolbarGravity = fullscreen ? Gravity.TOP : Gravity.BOTTOM;
        if (toolbar.gravity != toolbarGravity) { toolbar.gravity = toolbarGravity; actionBar.setLayoutParams(toolbar); }
        updateControllerInsets();
    }

    private void updateControllerInsets() {
        int height = pictureInPicture ? 0 : actionBar.getHeight();
        int top = fullscreen ? height : 0;
        int bottom = fullscreen ? 0 : height;
        if (controls.getPaddingTop() != top || controls.getPaddingBottom() != bottom) {
            controls.setPadding(0, top, 0, bottom);
        }
        FrameLayout.LayoutParams noticesLayout = (FrameLayout.LayoutParams) playbackNotices.getLayoutParams();
        int margin = top + dp(12);
        if (noticesLayout.topMargin != margin) {
            noticesLayout.topMargin = margin;
            playbackNotices.setLayoutParams(noticesLayout);
        }
    }


    private void updateStatusVisibility() {
        boolean visible = !pictureInPicture && !handoff && status.getText().length() > 0;
        status.setVisibility(visible ? View.VISIBLE : View.GONE);
    }

    private void setFullscreen(boolean enabled) {
        fullscreen = enabled;
        heading.setVisibility(enabled ? View.GONE : View.VISIBLE);
        updateStatusVisibility();
        fullScreenButton.setText(enabled ? "退出全屏" : "放大");
        setRequestedOrientation(enabled ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        if (enabled) WindowCompat.getInsetsController(getWindow(), root).hide(WindowInsetsCompat.Type.systemBars());
        else WindowCompat.getInsetsController(getWindow(), root).show(WindowInsetsCompat.Type.systemBars());
        resizeVideo();
    }

    private void enterSmallWindow() {
        if (player == null || closing || !firstFrame) { toast("画面就绪后可以进入小窗"); return; }
        pictureInPictureRequested = true;
        clearBufferingSuggestion();
        try {
            if (!enterPictureInPictureMode(new PictureInPictureParams.Builder().setAspectRatio(new Rational(16, 9)).build())) {
                pictureInPictureRequested = false;
                toast("系统暂时无法打开小窗");
            }
        } catch (RuntimeException failure) {
            pictureInPictureRequested = false;
            toast("系统暂时无法打开小窗");
        }
        // 某些系统接受请求后仍可能取消进入，不能一直把后台当作小窗播放。
        main.postDelayed(() -> {
            if (!pictureInPictureRequested || pictureInPicture || closing) return;
            pictureInPictureRequested = false;
            if (!foreground && !allowsBackgroundPlayback() && player != null) player.pause();
        }, 1500);
    }

    @Override public void onPictureInPictureModeChanged(boolean enabled, @NonNull Configuration configuration) {
        super.onPictureInPictureModeChanged(enabled, configuration);
        pictureInPictureRequested = false;
        pictureInPicture = enabled;
        if (enabled) clearBufferingSuggestion();
        cancelAutoNext();
        restoreBoost();
        wasPictureInPicture |= enabled;
        heading.setVisibility(enabled || fullscreen ? View.GONE : View.VISIBLE);
        controls.setVisibility(enabled ? View.GONE : View.VISIBLE);
        actionBar.setVisibility(enabled ? View.GONE : View.VISIBLE);
        updateStatusVisibility();
        resizeVideo();
        if (player != null && !enabled && !foreground && !allowsBackgroundPlayback()) player.pause();
        emit(enabled ? "pip" : "foreground", null, false);
        if (!enabled) main.postDelayed(this::closeDismissedSmallWindow, 500);
    }

    private void closeDismissedSmallWindow() {
        if (wasPictureInPicture && stopped && !pictureInPicture && !pictureInPictureRequested && !foreground && !isChangingConfigurations()) close("closed", null);
    }

    @Override protected void onStart() {
        super.onStart();
        stopped = false;
    }

    @Override protected void onStop() {
        super.onStop();
        stopped = true;
        closeDismissedSmallWindow();
    }

    @Override public void onConfigurationChanged(@NonNull Configuration configuration) {
        super.onConfigurationChanged(configuration);
        resizeVideo();
    }

    void replace(Bundle incoming) {
        if (closing || SanyeMedia3Plugin.owner(incoming) == null) return;
        clearBufferingSuggestion();
        subtitlePlayback.cancel();
        subtitleRequestToken = "";
        restoreBoost();
        if (!handoff) emit("replaced", null, true);
        generation++;
        main.removeCallbacks(handoffTimeout);
        cancelAutoNext();
        main.removeCallbacks(sleep);
        userSeeking = false;
        renderedPositionUs = new AtomicLong(C.TIME_UNSET);
        if (player != null) {
            if (playbackListener != null) player.removeListener(playbackListener);
            if (analyticsListener != null) player.removeAnalyticsListener(analyticsListener);
            cancelMediaLoads();
            player.stop();
            player.clearMediaItems();
            player.setTrackSelectionParameters(resetTrackSelection(player.getTrackSelectionParameters()));
        }
        if (subtitleFile != null && !subtitleFile.delete()) subtitleFile.deleteOnExit();
        subtitleFile = null; subtitleSource = null; subtitleOffset = 0;
        handoff = false; endedPanel = false;
        transitionPanel.setVisibility(View.GONE);
        setLocked(false);
        request = new Bundle(incoming);
        ArrayList<Bundle> choices = request.getParcelableArrayList("choices");
        episodesButton.setVisibility(choices != null && choices.size() > 1 ? View.VISIBLE : View.GONE);
        episodesButton.setText(choices != null && !choices.isEmpty() && "线路".equals(choices.get(0).getString("group")) ? "线路" : "选集");
        nextButton.setVisibility(request.getBoolean("hasNext", false) ? View.VISIBLE : View.GONE);
        enhancementMode = Media3EnhancementPolicy.normalize(
                request.getString("enhancementMode", Media3EnhancementPolicy.OFF));
        loadTrackPreferences(request.getString("title", ""));
        firstFrame = false;
        error = "";
        errorCode = "";
        metrics = new Media3PlaybackMetrics(SystemClock.elapsedRealtime());
        videoMetrics = new Media3VideoMetrics();
        watchdog = new Media3PlaybackWatchdog(SystemClock.elapsedRealtime(), request.getInt("firstFrameTimeoutMs", 30000));
        userSeeking = false;
        String title = request.getString("title", "正在播放").trim();
        String episode = request.getString("episode", "").trim();
        android.text.SpannableStringBuilder headingCopy = new android.text.SpannableStringBuilder(title);
        headingCopy.setSpan(new android.text.style.StyleSpan(android.graphics.Typeface.BOLD), 0, title.length(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        if (!episode.isEmpty() && !episode.equals(title)) {
            headingCopy.append("\n");
            int episodeStart = headingCopy.length();
            headingCopy.append(episode);
            headingCopy.setSpan(new android.text.style.RelativeSizeSpan(.8f), episodeStart, headingCopy.length(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        heading.setText(headingCopy);
        boolean light = request.getBoolean("lightTheme", false);
        root.setBackgroundColor(light ? Color.rgb(248, 243, 231) : Color.rgb(8, 20, 40));
        var systemBars = WindowCompat.getInsetsController(getWindow(), root);
        systemBars.setAppearanceLightStatusBars(light);
        systemBars.setAppearanceLightNavigationBars(light);
        heading.setTextColor(light ? Color.rgb(38, 56, 69) : Color.rgb(248, 243, 231));
        prepare((long) (request.getDouble("position", 0) * 1000), request.getBoolean("autoPlay", true));
        main.removeCallbacks(progress);
        main.post(progress);
    }

    private TrackSelectionParameters resetTrackSelection(TrackSelectionParameters parameters) {
        return parameters.buildUpon().clearOverrides()
                .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO, false)
                .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false)
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .setMaxVideoSize(memoryBudget.maxVideoWidth(), memoryBudget.maxVideoHeight()).build();
    }

    private void loadTrackPreferences(String title) {
        trackPreferenceScope = Media3TrackPreference.scope(title);
        if (trackPreferenceScope.isEmpty()) {
            audioTrackPreference = "";
            subtitleTrackPreference = "";
            audioTrackPreferenceApplied = true;
            subtitleTrackPreferenceApplied = true;
            return;
        }
        android.content.SharedPreferences preferences = getSharedPreferences(TRACK_PREFERENCES, MODE_PRIVATE);
        audioTrackPreference = preferences.getString(trackPreferenceKey(C.TRACK_TYPE_AUDIO), "");
        subtitleTrackPreference = preferences.getString(trackPreferenceKey(C.TRACK_TYPE_TEXT), "");
        audioTrackPreferenceApplied = audioTrackPreference.isEmpty();
        subtitleTrackPreferenceApplied = subtitleTrackPreference.isEmpty();
    }

    private String trackPreferenceKey(int type) {
        return (type == C.TRACK_TYPE_TEXT ? "text:" : "audio:") + trackPreferenceScope;
    }

    private void saveTrackPreference(int type, String key) {
        if (type != C.TRACK_TYPE_AUDIO && type != C.TRACK_TYPE_TEXT) return;
        if (type == C.TRACK_TYPE_AUDIO) {
            audioTrackPreference = key == null ? "" : key;
            audioTrackPreferenceApplied = true;
        } else {
            subtitleTrackPreference = key == null ? "" : key;
            subtitleTrackPreferenceApplied = true;
        }
        if (!trackPreferenceScope.isEmpty() && !Media3TrackPreference.LOCAL_SUBTITLE.equals(key)) {
            getSharedPreferences(TRACK_PREFERENCES, MODE_PRIVATE).edit()
                    .putString(trackPreferenceKey(type), key == null ? "" : key).apply();
        }
    }

    /** Returns false until the preferred track appears, so dynamic HLS tracks can arrive later. */
    private boolean restoreTrackPreference(int type) {
        String preference = type == C.TRACK_TYPE_TEXT ? subtitleTrackPreference : audioTrackPreference;
        if (preference.isEmpty()) return true;
        List<String> keys = new ArrayList<>();
        List<TrackSelectionOverride> overrides = new ArrayList<>();
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            if (group.getType() != type) continue;
            for (int index = 0; index < group.length; index++) {
                if (!group.isTrackSupported(index)) continue;
                Format format = group.getTrackFormat(index);
                keys.add(Media3TrackPreference.uniqueKey(keys,
                        Media3TrackPreference.key(format.language, format.label, format.id)));
                overrides.add(new TrackSelectionOverride(group.getMediaTrackGroup(), index));
            }
        }
        TrackSelectionParameters.Builder selection = player.getTrackSelectionParameters().buildUpon().clearOverridesOfType(type);
        if (type == C.TRACK_TYPE_TEXT && Media3TrackPreference.OFF.equals(preference)) {
            player.setTrackSelectionParameters(selection.setTrackTypeDisabled(type, true).build());
            return true;
        }
        int choice = Media3TrackPreference.choose(keys, preference);
        if (choice < 0) return false;
        player.setTrackSelectionParameters(selection.setTrackTypeDisabled(type, false)
                .setOverrideForType(overrides.get(choice)).build());
        return true;
    }

    private void restoreTrackPreferences() {
        if (player == null) return;
        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true).build());
        if (!audioTrackPreferenceApplied && restoreTrackPreference(C.TRACK_TYPE_AUDIO)) audioTrackPreferenceApplied = true;
    }

    private void prepare(long position, boolean autoplay) {
        clearBufferingSuggestion();
        seekBufferStartedAt = C.TIME_UNSET;
        int sessionGeneration = ++generation;
        if (player == null) {
            refreshMemoryBudget();
            audioTrackPreferenceApplied = audioTrackPreference.isEmpty();
            subtitleTrackPreferenceApplied = subtitleTrackPreference.isEmpty();
            DefaultTrackSelector trackSelector = new DefaultTrackSelector(this);
            trackSelector.setParameters(trackSelector.buildUponParameters()
                    .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                    .setMaxVideoSize(memoryBudget.maxVideoWidth(), memoryBudget.maxVideoHeight())
                    .setExceedVideoConstraintsIfNecessary(true));
            player = new ExoPlayer.Builder(this)
                    .setRenderersFactory(new DefaultRenderersFactory(this).setEnableDecoderFallback(true))
                    .setTrackSelector(trackSelector)
                    .setLoadControl(new DefaultLoadControl.Builder().setBufferDurationsMs(memoryBudget.minBufferMs(),
                            memoryBudget.maxBufferMs(), memoryBudget.startBufferMs(), memoryBudget.rebufferMs())
                            .setTargetBufferBytes(memoryBudget.targetBufferBytes())
                            .setBackBuffer(memoryBudget.backBufferMs(), true)
                            .setPrioritizeTimeOverSizeThresholds(false).build()).build();
            player.setVideoChangeFrameRateStrategy(C.VIDEO_CHANGE_FRAME_RATE_STRATEGY_ONLY_IF_SEAMLESS);
        }
        ExoPlayer current = player;
        applyEnhancement(enhancementMode, false);
        AtomicLong frames = new AtomicLong(C.TIME_UNSET);
        renderedPositionUs = frames;
        Media3VideoMetrics observations = videoMetrics;
        current.setVideoFrameMetadataListener((presentationTimeUs, releaseTimeNs, format, mediaFormat) -> {
            if (generation != sessionGeneration || handoff || closing) return;
            frames.set(presentationTimeUs);
            if (observations != null) observations.rendered(SystemClock.elapsedRealtime());
        });
        if (watchdog != null) watchdog.discontinuity(SystemClock.elapsedRealtime(), frames.get());
        current.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true);
        current.setHandleAudioBecomingNoisy(true);
        current.setPlaybackSpeed(request.getFloat("rate", 1));
        current.setVolume(request.getFloat("volume", 1));
        playbackListener = new Player.Listener() {
            private boolean valid() { return !closing && !handoff && player == current && generation == sessionGeneration; }
            @Override public void onEvents(@NonNull Player changed, @NonNull Player.Events events) {
                if (!valid()) return;
                video.setKeepScreenOn(current.isPlaying());
                if (checkBudget()) return;
                emit(null, null, false);
                if (current.getPlaybackState() == Player.STATE_ENDED) showEnded();
                if (!current.getPlayWhenReady()) cancelAutoNext();
            }
            @Override public void onRenderedFirstFrame() {
                if (!valid()) return;
                firstFrame = true;
                checkBudget();
                emit(null, null, false);
            }
            @Override public void onTracksChanged(@NonNull Tracks tracks) {
                if (valid()) restoreTrackPreferences();
            }
            @Override public void onPlayerError(@NonNull PlaybackException failure) {
                if (!valid()) return;
                if (Media3PlaybackPolicy.shouldFallbackVideoEffect(
                        failure.getErrorCodeName(), enhancementMode, enhancementRuntimeFallbacksRemaining)) {
                    enhancementRuntimeFallbacksRemaining--;
                    String previous = enhancementMode;
                    String next = Media3EnhancementBudget.downgrade(previous);
                    restartAfterEnhancementFailure(next);
                    toast("画质处理未通过，已从" + Media3EnhancementPolicy.label(previous)
                            + "降到" + Media3EnhancementPolicy.label(next));
                    return;
                }
                error = "播放失败（" + failure.getErrorCodeName() + "）";
                errorCode = failure.getErrorCodeName();
                close("error", null);
            }
            @Override public void onPositionDiscontinuity(@NonNull Player.PositionInfo before, @NonNull Player.PositionInfo after, int reason) {
                if (!valid()) return;
                long now = SystemClock.elapsedRealtime();
                if (metrics != null) metrics.discontinuity(now, after.positionMs);
                if (watchdog != null) watchdog.discontinuity(now, renderedPositionUs.get());
                if (reason == Player.DISCONTINUITY_REASON_SEEK) {
                    if (videoMetrics != null) videoMetrics.seeking(now);
                    seekBufferStartedAt = now;
                    clearBufferingSuggestion();
                }
            }
            @Override public void onPlaybackParametersChanged(@NonNull androidx.media3.common.PlaybackParameters parameters) {
                if (!valid()) return;
                float allowed = Media3PlaybackPolicy.rate(parameters.speed);
                if (!boosting) request.putFloat("rate", allowed);
                if (Math.abs(allowed - parameters.speed) > 0.0001) current.setPlaybackSpeed(allowed);
            }
        };
        current.addListener(playbackListener);
        analyticsListener = new AnalyticsListener() {
            private boolean valid() { return !closing && !handoff && generation == sessionGeneration && observations != null; }
            @Override public void onVideoInputFormatChanged(EventTime time, Format format, androidx.media3.exoplayer.DecoderReuseEvaluation reuse) {
                if (valid()) observations.format(format.width, format.height, format.frameRate, format.bitrate);
            }
            @Override public void onDroppedVideoFrames(EventTime time, int count, long elapsedMs) {
                if (valid()) observations.dropped(count,
                        current.getPlaybackState() == Player.STATE_READY && current.isPlaying());
            }
            @Override public void onVideoDecoderInitialized(EventTime time, String name, long initializedMs, long durationMs) { if (valid()) observations.decoder = name; }
        };
        current.addAnalyticsListener(analyticsListener);
        MediaItem.Builder media = new MediaItem.Builder().setMediaId(request.getString("id", ""))
                .setUri(request.getString("url", "")).setMimeType(request.getString("mimeType"))
                .setMediaMetadata(new MediaMetadata.Builder().setTitle(request.getString("title", "正在播放"))
                        .setSubtitle(request.getString("episode", "")).build());
        video.setPlayer(current);
        controls.setPlayer(current);
        java.util.Map<String, String> headers = new java.util.LinkedHashMap<>();
        for (String name : new String[]{"Referer", "User-Agent"}) {
            String value = request.getString("header:" + name);
            if (value != null) headers.put(name, value);
        }
        // 每次播放构造当前会话的媒体源，避免换线复用旧请求头或旧字幕文件。
        String offlineId = request.getString("offlineId", "");
        androidx.media3.datasource.DataSource.Factory cache = null;
        if (!offlineId.isEmpty()) {
            try {
                cache = DownloadRuntime.get(this).playbackDataSourceFactory();
            } catch (java.io.IOException failure) {
                error = "离线缓存不可用，请重新下载";
                errorCode = "E_OFFLINE_CACHE";
                main.post(() -> close("error", null));
                return;
            }
        }
        mediaLoads = new Media3SafeDataSource.NetworkLoads(Media3SafeDataSource.networkClient());
        current.setMediaSource(new DefaultMediaSourceFactory(Media3SafeDataSource.factory(this, subtitleFile, headers, cache, mediaLoads))
                .createMediaSource(media.build()), Math.max(0, position));
        current.prepare();
        ForwardingPlayer systemPlayer = new ForwardingPlayer(current) {
            private void navigate(String action) {
                if (!closing && !handoff && player == current
                        && request.getBoolean(action.equals("next") ? "hasNext" : "hasPrevious", action.equals("next"))) close("action", action);
            }
            @Override public Player.Commands getAvailableCommands() {
                Player.Commands.Builder commands = super.getAvailableCommands().buildUpon();
                if (request.getBoolean("hasNext", true)) commands.add(Player.COMMAND_SEEK_TO_NEXT).add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM);
                if (request.getBoolean("hasPrevious", false)) commands.add(Player.COMMAND_SEEK_TO_PREVIOUS).add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM);
                return commands.build();
            }
            @Override public boolean isCommandAvailable(int command) { return getAvailableCommands().contains(command); }
            @Override public void play() { if (!handoff && (foreground || pictureInPicture || allowsBackgroundPlayback())) super.play(); }
            @Override public void setPlayWhenReady(boolean ready) { super.setPlayWhenReady(ready && !handoff && (foreground || pictureInPicture || allowsBackgroundPlayback())); }
            @Override public void seekToNext() { navigate("next"); }
            @Override public void seekToNextMediaItem() { navigate("next"); }
            @Override public void seekToPrevious() { navigate("previous"); }
            @Override public void seekToPreviousMediaItem() { navigate("previous"); }
        };
        if (mediaSession == null) mediaSession = new MediaSession.Builder(this, systemPlayer).setId("sanye_" + request.getString("token", ""))
                .setSessionActivity(android.app.PendingIntent.getActivity(this, 0,
                        new Intent(this, SanyeMediaPlayerActivity.class).putExtra("request", new Bundle(request))
                                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE))
                .build();
        else mediaSession.setPlayer(systemPlayer);
        mediaSession.setSessionActivity(android.app.PendingIntent.getActivity(this, 0,
                new Intent(this, SanyeMediaPlayerActivity.class).putExtra("request", new Bundle(request))
                        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE));
        current.setPlayWhenReady(autoplay && foreground);
    }

    private void refreshMemoryBudget() {
        try {
            ActivityManager activityManager = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
            activityManager.getMemoryInfo(info);
            memoryBudget = Media3MemoryPolicy.select(info.totalMem, activityManager.isLowRamDevice(), thermalStatus);
        } catch (Throwable unavailable) {
            memoryBudget = Media3MemoryPolicy.STANDARD;
        }
    }

    private void emit(String reason, String action, boolean closed) {
        SanyeMedia3Plugin plugin = owner.get();
        if (plugin == null || request == null || player == null || (handoff && !closed && !"transition".equals(reason))) return;
        JSObject state = new JSObject();
        state.put("id", request.getString("id"));
        state.put("position", Math.max(0, player.getCurrentPosition()) / 1000.0);
        state.put("duration", player.getDuration() == C.TIME_UNSET ? 0 : Math.max(0, player.getDuration()) / 1000.0);
        state.put("playing", !closed && player.isPlaying());
        state.put("rate", player.getPlaybackParameters().speed);
        state.put("volume", player.getVolume());
        state.put("bufferedMs", Math.max(0, player.getBufferedPosition() - player.getCurrentPosition()));
        if (metrics != null) {
            metrics.sample(SystemClock.elapsedRealtime(), player.getCurrentPosition(), player.isPlaying(),
                    player.getPlaybackState() == Player.STATE_BUFFERING, player.getPlayWhenReady(), player.getPlaybackParameters().speed, firstFrame);
            if (metrics.firstFrameMillis() >= 0) state.put("firstFrameMs", metrics.firstFrameMillis());
            state.put("watchedSeconds", metrics.watchedSeconds());
            state.put("stallSeconds", metrics.stallSeconds());
        }
        state.put("buffering", !closed && player.getPlaybackState() == Player.STATE_BUFFERING);
        state.put("firstFrame", firstFrame);
        state.put("ended", player.getPlaybackState() == Player.STATE_ENDED);
        state.put("closed", closed);
        if (reason != null) state.put("reason", reason);
        if (action != null) state.put("action", action);
        if (!error.isEmpty() && (!closed || "error".equals(reason))) state.put("error", error);
        if (!errorCode.isEmpty()) state.put("errorCode", errorCode);
        state.put("pictureInPicture", pictureInPicture);
        if ("transition".equals(reason)) state.put("handoff", true);
        if (videoMetrics != null) {
            if (videoMetrics.width > 0) state.put("videoWidth", videoMetrics.width);
            if (videoMetrics.height > 0) state.put("videoHeight", videoMetrics.height);
            if (videoMetrics.fps > 0) state.put("videoFps", videoMetrics.fps);
            if (videoMetrics.bitrate > 0) state.put("videoBitrate", videoMetrics.bitrate);
            state.put("droppedFrames", videoMetrics.droppedFrames);
            if (!videoMetrics.decoder.isEmpty()) state.put("decoder", videoMetrics.decoder);
            if (videoMetrics.seekLatencyMs >= 0) state.put("seekLatencyMs", videoMetrics.seekLatencyMs);
        }
        state.put("enhancementMode", enhancementMode);
        if (videoMetrics != null && !videoMetrics.enhancementBackend.isEmpty()) {
            state.put("enhancementBackend", videoMetrics.enhancementBackend);
        }
        state.put("thermalStatus", thermalStatus);
        state.put("memoryTier", memoryBudget.tier().name().toLowerCase(Locale.ROOT));
        state.put("bufferTargetBytes", memoryBudget.targetBufferBytes());
        state.put("decodeMaxWidth", memoryBudget.maxVideoWidth());
        state.put("decodeMaxHeight", memoryBudget.maxVideoHeight());
        state.put("memoryPolicyReason", memoryBudget.reason());
        if (enhancementChanged) {
            state.put("enhancementChanged", true);
            enhancementChanged = false;
        }
        plugin.emit(state);
    }

    void close(String reason, String action) {
        if (closing) return;
        subtitlePlayback.cancel();
        if ("choice".equals(reason) || "action".equals(reason) || "error".equals(reason)) {
            if (handoff) return;
            restoreBoost();
            cancelAutoNext();
            handoff = true;
            clearBufferingSuggestion();
            updateStatusVisibility();
            main.removeCallbacks(progress);
            watchdog = null;
            if (player != null) player.pause();
            emit("transition", action == null && "error".equals(reason) ? "switch" : action, false);
            video.setUseController(false);
            video.setKeepScreenOn(false);
            showTransition("error".equals(reason) && !error.isEmpty() ? error : "正在切换，请稍候…", true);
            main.postDelayed(handoffTimeout, Media3Tuning.HANDOFF_TIMEOUT_MS);
            return;
        }
        closing = true;
        release(reason, true, action);
        SanyeMedia3Plugin plugin = owner.get();
        if (plugin != null) plugin.detach(this, request == null ? "" : request.getString("token", ""));
        finish();
    }

    void transitionFailed() {
        toast("这条线路暂不可用，请重试或选择其他线路");
        close("closed", null);
    }

    private void release(String reason, boolean closed, String action) {
        clearBufferingSuggestion();
        restoreBoost();
        main.removeCallbacks(progress);
        main.removeCallbacks(sleep);
        main.removeCallbacks(handoffTimeout);
        cancelAutoNext();
        if (player != null) {
            if (!handoff) emit(reason, action, closed);
            generation++;
            cancelMediaLoads();
            if (mediaSession != null) { mediaSession.release(); mediaSession = null; }
            video.setPlayer(null);
            controls.setPlayer(null);
            player.release();
            player = null;
            video.setKeepScreenOn(false);
        }
        if (subtitleFile != null) {
            if (!subtitleFile.delete()) subtitleFile.deleteOnExit();
            subtitleFile = null;
        }
        subtitleSource = null;
        subtitleOffset = 0;
        appliedEnhancementMode = "";
        watchdog = null;
        userSeeking = false;
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        checkBudget();
        if (!resumedOnce && player != null && request != null && request.getBoolean("autoPlay", true)) player.play();
        resumedOnce = true;
        resumeAfterSubtitlePicker();
    }

    private void resumeAfterSubtitlePicker() {
        if (player != null && !closing && !handoff && subtitlePlayback.resume(foreground)) player.play();
    }

    @Override protected void onPause() {
        foreground = false;
        cancelAutoNext();
        restoreBoost();
        checkBudget();
        if (player != null && !closing && !pictureInPicture && !pictureInPictureRequested && !allowsBackgroundPlayback()) {
            player.pause();
            emit("background", null, false);
        }
        super.onPause();
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) clearBufferingSuggestion();
    }

    @Override protected void onDestroy() {
        if (!closing) {
            closing = true;
            release("closed", true, null);
            SanyeMedia3Plugin plugin = owner.get();
            if (plugin != null) plugin.detach(this, request == null ? "" : request.getString("token", ""));
        }
        main.removeCallbacksAndMessages(null);
        if (powerManager != null && thermalListener != null) {
            powerManager.removeThermalStatusListener(thermalListener);
        }
        thermalListener = null;
        powerManager = null;
        subtitleIo.shutdownNow();
        owner.clear();
        super.onDestroy();
    }

    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }

    private void clearBufferingSuggestion() {
        bufferingSuggestion.reset();
        seekRetryVisible = false;
        if (switchLineButton != null) switchLineButton.setVisibility(View.GONE);
        if (status != null) {
            status.setText("");
            updateStatusVisibility();
        }
    }

    private void retryMedia(boolean seeking) {
        if (player == null) return;
        long target = Math.max(0, player.getCurrentPosition());
        boolean autoplay = player.getPlayWhenReady();
        long now = SystemClock.elapsedRealtime();
        clearBufferingSuggestion();
        if (playbackListener != null) player.removeListener(playbackListener);
        if (analyticsListener != null) player.removeAnalyticsListener(analyticsListener);
        cancelMediaLoads();
        player.stop();
        prepare(target, autoplay);
        if (seeking) seekBufferStartedAt = now;
        emit(seeking ? "seekRetry" : "bufferRetry", null, false);
    }

    private void cancelMediaLoads() {
        if (mediaLoads != null) mediaLoads.cancel();
        mediaLoads = null;
    }

    private void updateBufferingSuggestion(long now) {
        if (switchLineButton == null || player == null || request == null) return;
        int state = player.getPlaybackState();
        if (state == Player.STATE_READY || state == Player.STATE_ENDED) seekBufferStartedAt = C.TIME_UNSET;
        boolean interactive = foreground && hasWindowFocus() && !locked && !userSeeking
                && !pictureInPicture && !pictureInPictureRequested && !endedPanel && !closing && !handoff;
        seekRetryVisible = seekBufferStartedAt != C.TIME_UNSET
                && Media3PlaybackWatchdog.offerSeekRetry(now - seekBufferStartedAt, firstFrame && interactive, state == Player.STATE_BUFFERING);
        boolean playingRequested = player.getPlayWhenReady() && player.getPlaybackSuppressionReason() == Player.PLAYBACK_SUPPRESSION_REASON_NONE;
        boolean showBuffering = bufferingSuggestion.showBufferingNotice(now, interactive && playingRequested, state == Player.STATE_BUFFERING);
        String message = showBuffering && !seekRetryVisible ? (firstFrame ? "正在缓冲…" : "正在连接画面…") : "";
        if (!android.text.TextUtils.equals(status.getText(), message)) status.setText(message);
        updateStatusVisibility();
        boolean eligible = firstFrame && interactive && seekBufferStartedAt == C.TIME_UNSET && playingRequested
                && (state == Player.STATE_READY || state == Player.STATE_BUFFERING);
        boolean hasAlternateLine = request.getBoolean("hasAlternateLine", false);
        boolean offerSwitch = bufferingSuggestion.observe(now, eligible, state == Player.STATE_BUFFERING) && hasAlternateLine;
        MediaItem media = player.getCurrentMediaItem();
        String scheme = media != null && media.localConfiguration != null ? media.localConfiguration.uri.getScheme() : null;
        boolean offerRetry = !hasAlternateLine && ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                && bufferingSuggestion.offerPlaybackRetry(now);
        String action = seekRetryVisible ? "重试定位" : offerRetry ? "重试播放" : "切换线路";
        if (!action.contentEquals(switchLineButton.getText())) switchLineButton.setText(action);
        switchLineButton.setVisibility(offerSwitch || offerRetry || seekRetryVisible ? View.VISIBLE : View.GONE);
    }

    private boolean checkBudget() {
        long now = SystemClock.elapsedRealtime();
        updateBufferingSuggestion(now);
        if (watchdog == null || player == null || closing) return false;
        if (player.getPlaybackState() == Player.STATE_ENDED) { watchdog = null; return false; }
        Media3PlaybackWatchdog.Failure failure = watchdog.observe(now, renderedPositionUs.get(),
                foreground || pictureInPicture || allowsBackgroundPlayback(),
                player.getPlayWhenReady() && player.getPlaybackSuppressionReason() == Player.PLAYBACK_SUPPRESSION_REASON_NONE,
                player.getPlaybackState() == Player.STATE_BUFFERING, firstFrame, userSeeking);
        if (failure == Media3PlaybackWatchdog.Failure.NONE) return false;
        if (failure == Media3PlaybackWatchdog.Failure.STALLED && seekBufferStartedAt != C.TIME_UNSET
                && Media3PlaybackWatchdog.allowSeekRecoveryWindow(now - seekBufferStartedAt,
                        seekRetryVisible, player.getPlaybackState() == Player.STATE_BUFFERING)) return false;
        error = failure == Media3PlaybackWatchdog.Failure.FIRST_FRAME_TIMEOUT ? "等待超时，视频尚未开始播放。"
                : "播放已连续停滞 12 秒。";
        errorCode = failure == Media3PlaybackWatchdog.Failure.FIRST_FRAME_TIMEOUT ? "E_FIRST_FRAME_TIMEOUT" : "E_FRAME_STALLED";
        close("error", null);
        return true;
    }

    private AlertDialog.Builder dialog() {
        return new AlertDialog.Builder(this, request != null && request.getBoolean("lightTheme", false)
                ? android.R.style.Theme_Material_Light_Dialog_Alert : android.R.style.Theme_Material_Dialog_Alert);
    }

    private boolean allowsBackgroundPlayback() {
        return request != null && request.getBoolean("allowBackgroundPlayback", false);
    }

    private void tools() {
        if (player == null || closing) return;
        List<String> choices = new ArrayList<>(List.of("播放速度", "音轨", "睡眠定时", "重试播放"));
        if (request.getBoolean("hasAlternateLine", false)) choices.add("切换到备用线路");
        choices.addAll(List.of("清晰度", "画质增强", "上一集", "下一集", "小窗播放"));
        dialog().setTitle("播放工具").setItems(choices.toArray(new String[0]), (dialog, selected) -> {
            if (player == null || closing) return;
            switch (choices.get(selected)) {
                case "播放速度" -> speeds();
                case "音轨" -> tracks(C.TRACK_TYPE_AUDIO);
                case "睡眠定时" -> sleepTimer();
                case "重试播放" -> close("action", "retry");
                case "切换到备用线路" -> close("action", "switch");
                case "清晰度" -> tracks(C.TRACK_TYPE_VIDEO);
                case "画质增强" -> enhancement();
                case "上一集" -> {
                    if (request.getBoolean("hasPrevious", false)) close("action", "previous");
                    else toast("已是第一集");
                }
                case "下一集" -> {
                    if (request.getBoolean("hasNext", false)) close("action", "next");
                    else toast("已是最后一集");
                }
                case "小窗播放" -> {
                    if (getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) enterSmallWindow();
                    else toast("当前设备不支持小窗");
                }
            }
        }).show();
    }

    /**
     * 原生画质档只替换播放器 effect list，不在切换时重建窗口或重新挂载 Surface。
     * 相同档位重复选择也是空操作，避免连续编译着色器造成短暂掉帧。
     */
    private void enhancement() {
        String[] modes = {
                Media3EnhancementPolicy.OFF,
                Media3EnhancementPolicy.PERFORMANCE,
                Media3EnhancementPolicy.QUALITY,
        };
        String[] labels = {"关闭", "性能：轻量锐化", "质量：较强锐化"};
        int selected = Media3EnhancementPolicy.PERFORMANCE.equals(enhancementMode) ? 1
                : Media3EnhancementPolicy.QUALITY.equals(enhancementMode) ? 2 : 0;
        dialog().setTitle("原生画质增强（保持片源帧率）")
                .setSingleChoiceItems(labels, selected, (dialog, index) -> {
                    applyEnhancement(modes[index], true);
                    dialog.dismiss();
                }).setNegativeButton("取消", null).show();
    }

    private void applyEnhancement(String requestedMode, boolean userSelection) {
        String requested = Media3EnhancementPolicy.normalize(requestedMode);
        String next = Media3ThermalPolicy.constrain(requested, thermalStatus);
        if (userSelection) enhancementRuntimeFallbacksRemaining = 2;
        if (player != null && !next.equals(appliedEnhancementMode)) {
            try {
                player.setVideoEffects(Media3SharpenEffect.effects(next, backend -> {
                    if (videoMetrics != null) videoMetrics.enhancementBackend = backend;
                }));
                appliedEnhancementMode = next;
            } catch (RuntimeException failure) {
                // 设备或解码后端不接受 effect graph 时恢复原画，不能把播放一起拖垮。
                try {
                    player.setVideoEffects(Collections.emptyList());
                } catch (RuntimeException ignored) {
                    // 保留当前播放；错误仍会由 Player.Listener 上报。
                }
                next = Media3EnhancementPolicy.OFF;
                appliedEnhancementMode = next;
                toast("当前设备无法启用原生画质增强，已保持原画");
            }
        }
        boolean changed = !next.equals(enhancementMode);
        enhancementMode = next;
        enhancementBudget.reset();
        lastEnhancementDroppedFrames = videoMetrics == null ? 0 : videoMetrics.renderingDroppedFrames;
        lastEnhancementSampleAt = 0;
        if (request != null) request.putString("enhancementMode", next);
        if (userSelection && !requested.equals(next)) {
            toast(Media3ThermalPolicy.description(thermalStatus) + "，已限制画质增强");
        }
        if (userSelection || changed) {
            enhancementChanged = true;
            gestureHint("画质增强：" + Media3EnhancementPolicy.label(next));
            emit(null, null, false);
        }
    }

    /** effect graph 运行期失败时只重建播放器，不关闭窗口、不丢弃当前位置。 */
    private void restartAfterEnhancementFailure(String fallbackMode) {
        if (player == null) return;
        long position = Math.max(0, player.getCurrentPosition());
        boolean autoplay = player.getPlayWhenReady();
        request.putString("enhancementMode", fallbackMode);
        enhancementMode = Media3EnhancementPolicy.normalize(fallbackMode);
        appliedEnhancementMode = "";
        generation++;
        cancelMediaLoads();
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        video.setPlayer(null);
        controls.setPlayer(null);
        player.release();
        player = null;
        error = "";
        errorCode = "";
        firstFrame = false;
        metrics = new Media3PlaybackMetrics(SystemClock.elapsedRealtime());
        videoMetrics = new Media3VideoMetrics();
        watchdog = new Media3PlaybackWatchdog(SystemClock.elapsedRealtime(),
                request.getInt("firstFrameTimeoutMs", 30000));
        prepare(position, autoplay);
        main.removeCallbacks(progress);
        main.post(progress);
    }

    private void applyThermalStatus(int status) {
        int previousStatus = thermalStatus;
        thermalStatus = Math.max(PowerManager.THERMAL_STATUS_NONE, status);
        if (thermalStatus == previousStatus || player == null || closing || handoff) return;
        String previousMode = enhancementMode;
        String next = Media3ThermalPolicy.constrain(previousMode, thermalStatus);
        if (next.equals(previousMode)) return;
        applyEnhancement(next, true);
        toast(Media3ThermalPolicy.description(thermalStatus)
                + "，画质已从" + Media3EnhancementPolicy.label(previousMode)
                + "降到" + Media3EnhancementPolicy.label(next));
    }

    /** 每秒用累计丢帧的增量判定持续预算，不依赖 Analytics 回调是否持续到达。 */
    private void checkEnhancementBudget() {
        if (player == null || videoMetrics == null || closing || handoff
                || !Media3EnhancementPolicy.enabled(enhancementMode) || !player.isPlaying()) return;
        long now = SystemClock.elapsedRealtime();
        // 只把 READY 播放期的渲染丢帧计入 shader 成本；网络缓冲期间的累计丢帧不能误触发画质降档。
        long dropped = videoMetrics.renderingDroppedFrames;
        if (lastEnhancementSampleAt == 0) {
            lastEnhancementDroppedFrames = dropped;
            lastEnhancementSampleAt = now;
            return;
        }
        int delta = (int) Math.max(0, Math.min(Integer.MAX_VALUE, dropped - lastEnhancementDroppedFrames));
        lastEnhancementDroppedFrames = dropped;
        lastEnhancementSampleAt = now;
        String previous = enhancementMode;
        String next = enhancementBudget.observe(enhancementMode, now, delta, videoMetrics.fps);
        if (!next.equals(previous)) {
            applyEnhancement(next, true);
            toast("检测到持续掉帧，画质已从" + Media3EnhancementPolicy.label(previous)
                    + "降到" + Media3EnhancementPolicy.label(next));
        }
    }

    private void episodes() {
        java.util.ArrayList<Bundle> entries = request.getParcelableArrayList("choices");
        if (entries == null || entries.isEmpty()) { close("action", "episodes"); return; }
        java.util.LinkedHashSet<String> groups = new java.util.LinkedHashSet<>();
        for (Bundle entry : entries) groups.add(entry.getString("group", "选集"));
        if (groups.size() > 1) {
            String[] names = groups.toArray(new String[0]);
            dialog().setTitle("选择线路").setItems(names, (dialog, index) -> {
                java.util.ArrayList<Bundle> line = new java.util.ArrayList<>();
                for (Bundle entry : entries) if (names[index].equals(entry.getString("group", "选集"))) line.add(entry);
                showEpisodes(line, names[index]);
            }).setNegativeButton("取消", null).show();
            return;
        }
        showEpisodes(entries, "线路".equals(entries.get(0).getString("group")) ? "选择线路" : "选集");
    }

    private void showEpisodes(java.util.ArrayList<Bundle> entries, String title) {
        if (player == null || closing) return;
        String[] names = new String[entries.size()];
        int checked = -1;
        for (int i = 0; i < entries.size(); i++) {
            names[i] = entries.get(i).getString("label", "选集");
            if (entries.get(i).getBoolean("selected", false)) checked = i;
        }
        dialog().setTitle(title).setSingleChoiceItems(names, checked, (dialog, index) -> {
            dialog.dismiss();
            if (player != null && !closing && !entries.get(index).getBoolean("selected", false)) close("choice", entries.get(index).getString("id"));
        }).setNegativeButton("取消", null).show();
    }

    private void speeds() {
        float[] values = {0.75f, 1, 1.25f, 1.5f, 2};
        String[] labels = new String[values.length];
        int selected = 1;
        for (int index = 0; index < values.length; index++) {
            labels[index] = String.format(Locale.getDefault(), "%s 倍", values[index]);
            if (Math.abs(player.getPlaybackParameters().speed - values[index]) < 0.01) selected = index;
        }
        dialog().setTitle("播放速度").setSingleChoiceItems(labels, selected, (dialog, index) -> {
            if (player != null) { player.setPlaybackSpeed(values[index]); request.putFloat("rate", values[index]); }
            dialog.dismiss();
        }).show();
    }

    private void tracks(int type) {
        List<String> labels = new ArrayList<>();
        List<TrackSelectionOverride> overrides = new ArrayList<>();
        List<String> keys = new ArrayList<>();
        labels.add(type == C.TRACK_TYPE_TEXT ? "关闭字幕" : "自动选择");
        overrides.add(null);
        keys.add(type == C.TRACK_TYPE_TEXT ? Media3TrackPreference.OFF : "");
        int selected = 0;
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            if (group.getType() != type) continue;
            for (int index = 0; index < group.length; index++) {
                if (!group.isTrackSupported(index)) continue;
                Format format = group.getTrackFormat(index);
                String key = Media3TrackPreference.uniqueKey(keys,
                        Media3TrackPreference.key(format.language, format.label, format.id));
                String label = type == C.TRACK_TYPE_VIDEO
                        ? Media3PlaybackPolicy.videoTrackLabel(format.width, format.height, format.bitrate)
                        : Media3TrackPreference.displayLabel(format.language,
                                format.label != null ? format.label : format.id, Collections.frequency(keys, key) + 1);
                if (label == null || label.isEmpty()) continue;
                labels.add(label);
                overrides.add(new TrackSelectionOverride(group.getMediaTrackGroup(), index));
                keys.add(key);
                if (group.isTrackSelected(index) && (type != C.TRACK_TYPE_VIDEO
                        || player.getTrackSelectionParameters().overrides.containsKey(group.getMediaTrackGroup()))) selected = labels.size() - 1;
            }
        }
        if (labels.size() == 1 && type == C.TRACK_TYPE_AUDIO) { toast("当前媒体没有可切换的音轨"); return; }
        dialog().setTitle(type == C.TRACK_TYPE_VIDEO ? "清晰度" : type == C.TRACK_TYPE_AUDIO ? "音轨" : "字幕轨")
                .setSingleChoiceItems(labels.toArray(new String[0]), selected, (dialog, index) -> {
                    if (player != null) {
                        androidx.media3.common.TrackSelectionParameters.Builder selection = player.getTrackSelectionParameters().buildUpon()
                                .clearOverridesOfType(type).setTrackTypeDisabled(type, type == C.TRACK_TYPE_TEXT && index == 0);
                        if (overrides.get(index) != null) selection.setOverrideForType(overrides.get(index));
                        player.setTrackSelectionParameters(selection.build());
                        saveTrackPreference(type, keys.get(index));
                    }
                    dialog.dismiss();
                }).show();
    }

    private void sleepTimer() {
        String[] labels = {"关闭定时", "15 分钟后暂停", "30 分钟后暂停", "60 分钟后暂停"};
        int[] minutes = {0, 15, 30, 60};
        dialog().setTitle("睡眠定时").setItems(labels, (dialog, index) -> {
            main.removeCallbacks(sleep);
            if (minutes[index] > 0) main.postDelayed(sleep, minutes[index] * 60_000L);
            toast(labels[index]);
        }).show();
    }

    private void subtitleTiming() {
        if (subtitleSource == null) { toast("请先导入本地字幕，偏移仅作用于导入字幕"); return; }
        EditText input = new EditText(this);
        input.setInputType(android.text.InputType.TYPE_CLASS_NUMBER | android.text.InputType.TYPE_NUMBER_FLAG_SIGNED);
        input.setText(String.format(Locale.ROOT, "%d", subtitleOffset));
        dialog().setTitle("字幕偏移（毫秒，正数延后）").setView(input)
                .setNegativeButton("取消", null).setPositiveButton("应用", (dialog, selected) -> {
                    try {
                        long value = Long.parseLong(input.getText().toString());
                        if (value < -600_000 || value > 600_000) throw new IllegalArgumentException();
                        installSubtitle(subtitleSource, value, false);
                    } catch (Exception failure) { toast("请输入 -600000 至 600000 毫秒"); }
                }).show();
    }

    private void importSubtitle(Uri uri) {
        if (!"content".equals(uri.getScheme())) { toast("请通过系统文件选择器选择字幕"); return; }
        int expected = generation;
        String sessionToken = request.getString("token", "");
        subtitleIo.execute(() -> {
            try (InputStream stream = getContentResolver().openInputStream(uri)) {
                if (stream == null) throw new java.io.IOException("字幕文件无法读取");
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                for (int read; (read = stream.read(buffer)) != -1;) {
                    if (Thread.currentThread().isInterrupted()) return;
                    if (bytes.size() + read > Media3Subtitle.MAX_BYTES) throw new java.io.IOException("字幕不得超过 2 MB");
                    bytes.write(buffer, 0, read);
                }
                String source = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                        .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes.toByteArray())).toString();
                Media3Subtitle.webVtt(source, 0);
                main.post(() -> {
                    if (closing || handoff || expected != generation || request == null || !sessionToken.equals(request.getString("token"))) return;
                    try { installSubtitle(source, 0, true); toast("字幕已导入，可在工具中调整偏移"); }
                    catch (Exception failure) { toast("字幕导入失败，请检查文件格式"); }
                });
            } catch (Exception failure) {
                main.post(() -> { if (!closing && expected == generation) toast("字幕读取失败，请选择 2 MB 内的 UTF-8 SRT、VTT、ASS 或 SSA 文件"); });
            }
        });
    }

    private void installSubtitle(String source, long offset, boolean selectImported) throws java.io.IOException {
        if (player == null || closing || handoff) return;
        File imported = File.createTempFile("sanye_subtitle_", ".vtt", getCacheDir());
        try { Files.write(imported.toPath(), Media3Subtitle.webVtt(source, offset).getBytes(StandardCharsets.UTF_8)); }
        catch (java.io.IOException invalid) { if (!imported.delete()) imported.deleteOnExit(); throw invalid; }
        long position = player.getCurrentPosition();
        boolean autoplay = player.getPlayWhenReady();
        request.putFloat("rate", player.getPlaybackParameters().speed);
        request.putFloat("volume", player.getVolume());
        generation++;
        if (mediaSession != null) { mediaSession.release(); mediaSession = null; }
        video.setPlayer(null);
        controls.setPlayer(null);
        player.release();
        player = null;
        if (subtitleFile != null && !subtitleFile.delete()) subtitleFile.deleteOnExit();
        subtitleFile = imported;
        subtitleSource = source;
        subtitleOffset = offset;
        subtitleTrackPreference = Media3TrackPreference.subtitleAfterInstall(subtitleTrackPreference, selectImported);
        prepare(position, autoplay);
    }
}
