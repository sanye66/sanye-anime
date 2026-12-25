package com.sanye.sanye_anime;

import java.util.ArrayDeque;

final class Media3BufferingSuggestion {
    private static final long WINDOW_MS = 15_000;
    private static final long BUFFERING_THRESHOLD_MS = 4_000;
    private static final long HOLD_MS = 6_000;
    private static final long NOTICE_THRESHOLD_MS = 1_500;
    private static final long PLAYBACK_RETRY_THRESHOLD_MS = 6_000;

    private record BufferingInterval(long start, long end) {}

    private final ArrayDeque<BufferingInterval> intervals = new ArrayDeque<>();
    private long bufferingSince = -1;
    private long noticeBufferingSince = -1;
    private long visibleUntil;

    boolean observe(long now, boolean eligible, boolean buffering) {
        if (!eligible) {
            intervals.clear();
            bufferingSince = -1;
            visibleUntil = 0;
            return false;
        }

        long cutoff = now - WINDOW_MS;
        while (!intervals.isEmpty() && intervals.getFirst().end() <= cutoff) intervals.removeFirst();
        if (buffering && bufferingSince < 0) bufferingSince = now;
        if (bufferingSince >= 0) {
            long buffered = now - Math.max(cutoff, bufferingSince);
            for (BufferingInterval interval : intervals) {
                buffered += interval.end() - Math.max(cutoff, interval.start());
            }
            if (buffered >= BUFFERING_THRESHOLD_MS) visibleUntil = now + HOLD_MS;
            if (!buffering) {
                if (now > bufferingSince) intervals.addLast(new BufferingInterval(bufferingSince, now));
                bufferingSince = -1;
            }
        }
        return now < visibleUntil;
    }

    boolean offerPlaybackRetry(long now) {
        return bufferingSince >= 0 && now - bufferingSince >= PLAYBACK_RETRY_THRESHOLD_MS;
    }

    boolean showBufferingNotice(long now, boolean active, boolean buffering) {
        if (!active || !buffering) {
            noticeBufferingSince = -1;
            return false;
        }
        if (noticeBufferingSince < 0) noticeBufferingSince = now;
        return now - noticeBufferingSince >= NOTICE_THRESHOLD_MS;
    }

    void reset() {
        intervals.clear();
        bufferingSince = -1;
        noticeBufferingSince = -1;
        visibleUntil = 0;
    }
}
