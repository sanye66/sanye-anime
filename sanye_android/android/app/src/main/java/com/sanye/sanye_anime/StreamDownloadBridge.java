package com.sanye.sanye_anime;

import android.content.Context;
import android.net.Uri;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.cache.CacheDataSource;
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor;
import androidx.media3.datasource.cache.SimpleCache;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.offline.Download;
import androidx.media3.exoplayer.offline.DownloadCursor;
import androidx.media3.exoplayer.offline.DownloadIndex;
import androidx.media3.exoplayer.offline.DownloadManager;
import androidx.media3.exoplayer.offline.DownloadRequest;
import java.io.File;
import java.io.IOException;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** HLS/DASH 离线复用 Media3 清单、分片、密钥和轨道下载能力。 */
@UnstableApi
final class StreamDownloadBridge {
    private final DownloadStore store;
    private final SimpleCache cache;
    private final DownloadManager manager;
    private final CacheDataSource.Factory playback;
    private int indexEntries;
    private int missingIndexEntries;
    private int orphanIndexEntries;
    private final ExecutorService callbacks = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "sanye-stream-download");
        thread.setDaemon(true);
        return thread;
    });

    StreamDownloadBridge(Context context, DownloadStore store) {
        this.store = store;
        File cacheDirectory = new File(context.getFilesDir(), "sanye_stream_cache");
        StandaloneDatabaseProvider database = new StandaloneDatabaseProvider(context);
        cache = new SimpleCache(cacheDirectory,
                new LeastRecentlyUsedCacheEvictor(DownloadStore.MAX_STORAGE_BYTES), database);
        OkHttpDataSource.Factory network = new OkHttpDataSource.Factory(Media3SafeDataSource.networkClient())
                .setUserAgent("sanye_anime/Media3");
        CacheDataSource.Factory download = new CacheDataSource.Factory()
                .setCache(cache)
                .setUpstreamDataSourceFactory(network)
                .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);
        playback = new CacheDataSource.Factory()
                .setCache(cache)
                .setUpstreamDataSourceFactory(network)
                .setFlags(CacheDataSource.FLAG_BLOCK_ON_CACHE | CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);
        manager = new DownloadManager(context.getApplicationContext(), database, cache,
                download, callbacks);
        manager.resumeDownloads();
    }

    void enqueue(DownloadStore.Item item) throws IOException {
        manager.addDownload(new DownloadRequest.Builder(item.id, Uri.parse(item.url))
                .setMimeType(item.mimeType).build());
    }

    void cancel(String id) {
        manager.removeDownload(id);
    }

    void remove(String id) {
        manager.removeDownload(id);
    }

    void pause() { manager.pauseDownloads(); }
    void resume() { manager.resumeDownloads(); }
    long cacheBytes() { return cache.getCacheSpace(); }
    long cacheKeys() { return cache.getKeys().size(); }
    Reconciliation reconciliation() {
        return new Reconciliation(store.streams().size(), indexEntries, missingIndexEntries,
                orphanIndexEntries, cacheKeys(), cacheBytes(), store.streamBytes());
    }
    record Reconciliation(int queueStreams, int indexEntries, int missingIndexEntries,
                          int orphanIndexEntries, long cacheKeys, long cacheBytes, long queueBytes) {}
    DataSource.Factory playbackDataSourceFactory() { return playback; }

    /**
     * 将 Media3 持久索引同步回应用自己的任务列表。磁盘缓存、断点和服务重启后的状态
     * 都以 DownloadIndex 为准，避免 UI 显示完成但缓存已被清理。
     */
    void synchronize() throws IOException {
        if (!manager.isInitialized()) return;
        DownloadIndex index = manager.getDownloadIndex();
        Set<String> known = new HashSet<>();
        try (DownloadCursor cursor = index.getDownloads()) {
            indexEntries = cursor.getCount();
            while (cursor.moveToNext()) known.add(cursor.getDownload().request.id);
        }
        missingIndexEntries = 0;
        orphanIndexEntries = 0;
        Set<String> queued = new HashSet<>();
        for (DownloadStore.Item item : store.streams()) {
            queued.add(item.id);
            Download download = index.getDownload(item.id);
            if (download == null) {
                missingIndexEntries++;
                if (item.state.equals("queued") || item.state.equals("downloading")) {
                    item.state = "downloading";
                    enqueue(item);
                }
                continue;
            }
            long bytes = Math.max(0, download.getBytesDownloaded());
            long total = Math.max(0, download.contentLength);
            switch (download.state) {
                case Download.STATE_COMPLETED:
                    if (!item.state.equals("completed")) store.completeStream(item, bytes, total == 0 ? bytes : total);
                    break;
                case Download.STATE_FAILED:
                    if (!item.state.equals("failed")) store.fail(item, streamError(download.failureReason));
                    break;
                case Download.STATE_QUEUED:
                case Download.STATE_DOWNLOADING:
                case Download.STATE_RESTARTING:
                    store.streamDownloading(item, bytes, total, !item.state.equals("downloading"));
                    break;
                case Download.STATE_STOPPED:
                case Download.STATE_REMOVING:
                default:
                    if (item.state.equals("completed")) store.fail(item, "离线缓存已被系统清理，请重新下载");
                    break;
            }
        }
        for (String id : known) if (!queued.contains(id)) orphanIndexEntries++;
    }

    boolean hasActive() {
        return store.streams().stream().anyMatch(item -> item.state.equals("queued") || item.state.equals("downloading"));
    }

    DownloadStore.Item playable(String id) throws IOException {
        DownloadStore.Item item = store.playbackItem(id);
        if (item.kind.equals("file")) return item;
        Download download = manager.getDownloadIndex().getDownload(id);
        if (download == null || download.state != Download.STATE_COMPLETED) {
            throw new IOException("离线缓存不完整，请重新下载");
        }
        return item;
    }

    private static String streamError(int reason) {
        return switch (reason) {
            case Download.FAILURE_REASON_NONE -> "下载失败，请重试";
            case Download.FAILURE_REASON_UNKNOWN -> "下载失败，请稍后重试";
            default -> "下载失败，请检查网络和存储空间后重试";
        };
    }
}
