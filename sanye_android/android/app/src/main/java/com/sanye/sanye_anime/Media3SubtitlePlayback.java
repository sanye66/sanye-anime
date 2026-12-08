package com.sanye.sanye_anime;

final class Media3SubtitlePlayback {
    private boolean waitingForResult;
    private boolean resumePending;

    void begin(boolean playWhenReady) {
        waitingForResult = true;
        resumePending = playWhenReady;
    }

    void returned() {
        waitingForResult = false;
    }

    boolean resume(boolean foreground) {
        if (!foreground || waitingForResult) return false;
        boolean ready = resumePending;
        cancel();
        return ready;
    }

    void cancel() {
        waitingForResult = false;
        resumePending = false;
    }
}
