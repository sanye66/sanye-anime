package com.sanye.sanye_anime;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.Socket;
import java.util.concurrent.TimeUnit;
import androidx.media3.common.util.UnstableApi;

@androidx.annotation.OptIn(markerClass = UnstableApi.class)
final class DownloadRuntime {
    private static DownloadRuntime instance;
    final DownloadStore store;
    private final StreamDownloadBridge streams;
    private String activeId;
    private Socket socket;
    private boolean stopping;
    private volatile String queueError = "";
    private DownloadRuntime(Context context) throws IOException {
        store = new DownloadStore(new File(context.getFilesDir(), "sanye_downloads"));
        streams = new StreamDownloadBridge(context, store);
    }
    static synchronized DownloadRuntime get(Context context) throws IOException {
        if (instance == null) instance = new DownloadRuntime(context.getApplicationContext());
        return instance;
    }
    synchronized void cancel(String id) throws IOException {
        DownloadStore.Item item = store.get(id);
        store.cancel(id);
        if (!item.kind.equals("file")) streams.cancel(id);
        if (id.equals(activeId) && socket != null) socket.close();
    }
    synchronized void retry(String id) throws IOException {
        if (id.equals(activeId)) throw new IOException("正在结束下载，请稍后重试");
        store.retry(id);
        DownloadStore.Item item = store.get(id);
        if (!item.kind.equals("file")) streams.enqueue(item);
    }
    synchronized void remove(String id, boolean confirmed) throws IOException {
        if (id.equals(activeId)) throw new IOException("正在结束下载，请稍后删除");
        DownloadStore.Item item = store.get(id);
        if (!item.kind.equals("file")) streams.remove(id);
        store.delete(id, confirmed);
    }
    synchronized void start() { stopping = false; streams.resume(); }
    String error() { return queueError; }
    void unavailable() { queueError = "后台下载服务暂不可用，请稍后在应用前台重新打开下载列表"; }
    synchronized void stop() {
        stopping = true;
        streams.pause();
        if (socket != null) try { socket.close(); } catch (IOException ignored) {}
    }
    synchronized DownloadStore.Item addStream(String url, String title, String mimeType) throws IOException {
        return store.addStream(url, title, mimeType);
    }
    DownloadStore.Item playable(String id) throws IOException {
        DownloadStore.Item item = store.get(id);
        return item.kind.equals("file") ? store.playableItemView(id) : streams.playable(id);
    }
    long cacheBytes() { return streams.cacheBytes(); }
    synchronized void reconcile() throws IOException { streams.synchronize(); }
    StreamDownloadBridge.Reconciliation reconciliation() { return streams.reconciliation(); }
    androidx.media3.datasource.DataSource.Factory playbackDataSourceFactory() {
        return streams.playbackDataSourceFactory();
    }
    void drain(Runnable changed) throws IOException {
        queueError = "";
        try {
        while (!Thread.currentThread().isInterrupted()) {
            DownloadStore.Item item;
            synchronized (this) {
                if (stopping) return;
                item = store.next();
                if (item == null) {
                    streams.synchronize();
                    changed.run();
                    if (!streams.hasActive()) return;
                    item = null;
                } else {
                activeId = item.id;
                }
            }
            if (item == null) {
                try { TimeUnit.MILLISECONDS.sleep(750); }
                catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return;
                }
                continue;
            }
            final DownloadStore.Item fileItem = item;
            try {
                try (FileOutputStream output = new FileOutputStream(store.file(fileItem, true), true)) {
                    if (fileItem.bytes < fileItem.total || fileItem.total == 0) {
                    DownloadFetchPolicy.download(fileItem.url, output, new DownloadFetchPolicy.Transfer() {
                        private long lastSaved;
                        public void connected(Socket connection) throws IOException {
                            synchronized (DownloadRuntime.this) {
                                store.checkActive(fileItem);
                                if (stopping) throw new IOException("下载服务已停止，请重试");
                                socket = connection;
                            }
                        }
                        public void check(long bytes) throws IOException { store.checkSpace(fileItem, bytes); }
                        public void metadata(String etag, long total) throws IOException { store.metadata(fileItem, etag, total); }
                        public void restart() throws IOException {
                            output.getChannel().truncate(0); output.getChannel().position(0); store.restarted(fileItem);
                        }
                        public void progress(long bytes, long total) throws IOException {
                            long now = System.nanoTime();
                            boolean persist = now - lastSaved > 1_000_000_000L || bytes == total;
                            if (persist) { output.flush(); output.getFD().sync(); }
                            store.progress(fileItem, bytes, total, persist);
                            if (persist) { lastSaved = now; changed.run(); }
                        }
                    }, fileItem.bytes, fileItem.etag, fileItem.total);
                    }
                    output.flush(); output.getFD().sync();
                }
                store.complete(fileItem);
            } catch (Exception failure) {
                String detail = failure.getMessage();
                String message = failure instanceof IOException && detail != null && detail.matches(".*[一-龥].*")
                        ? detail : "网络连接失败或超时，请检查网络后重试";
                store.fail(fileItem, message == null ? "下载失败，请重试" : message);
            } finally {
                synchronized (this) { activeId = null; socket = null; }
                changed.run();
            }
        }
        } catch (RuntimeException failure) {
            queueError = "离线缓存引擎异常，请重启应用后重试";
            throw new IOException(queueError, failure);
        } catch (IOException failure) {
            queueError = "下载队列无法保存，请检查设备储存空间后重新打开应用";
            throw failure;
        }
    }
}
