package com.sanye.sanye_anime;

import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.FutureTask;
import java.util.concurrent.PriorityBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/** 两条搜索协调线程；交互任务优先，替换关键词时取消旧的运行中与排队任务。 */
final class SourceSearchScheduler {
    private final AtomicLong sequence = new AtomicLong();
    private final AtomicLong submitted = new AtomicLong();
    private final AtomicLong rejected = new AtomicLong();
    private final AtomicLong cancelled = new AtomicLong();
    private final AtomicLong completed = new AtomicLong();
    private final AtomicLong queueWaitTotalNanos = new AtomicLong();
    private final AtomicLong queueWaitMaxNanos = new AtomicLong();
    private final AtomicLong runTotalNanos = new AtomicLong();
    private final AtomicLong runMaxNanos = new AtomicLong();
    private final Set<Job> jobs = ConcurrentHashMap.newKeySet();
    final ThreadPoolExecutor pool = new ThreadPoolExecutor(2, 2, 0, TimeUnit.MILLISECONDS,
            new PriorityBlockingQueue<>(), SourceSearchScheduler::daemonThread) {
        @Override public void execute(Runnable command) {
            super.execute(command instanceof Job ? command : new Job(false, "", "", command, () -> {}));
        }
    };

    final class Job extends FutureTask<Void> implements Comparable<Job> {
        final boolean background;
        final String group;
        final String keyword;
        final long order;
        final Runnable onCancelled;
        private final long queuedAt = System.nanoTime();
        private final AtomicBoolean measured = new AtomicBoolean();
        private volatile long startedAt;

        Job(boolean background, String group, String keyword, Runnable task, Runnable onCancelled) {
            super(task, null);
            this.background = background;
            this.group = group;
            this.keyword = keyword;
            this.onCancelled = onCancelled;
            order = sequence.getAndIncrement();
        }

        @Override public int compareTo(Job other) {
            int priority = Boolean.compare(background, other.background);
            return priority != 0 ? priority : Long.compare(order, other.order);
        }

        @Override public void run() {
            startedAt = System.nanoTime();
            long wait = Math.max(0, startedAt - queuedAt);
            queueWaitTotalNanos.addAndGet(wait);
            queueWaitMaxNanos.accumulateAndGet(wait, Math::max);
            super.run();
        }

        @Override protected void done() {
            jobs.remove(this);
            pool.remove(this);
            if (isCancelled()) {
                cancelled.incrementAndGet();
                onCancelled.run();
            } else {
                completed.incrementAndGet();
            }
            if (measured.compareAndSet(false, true) && startedAt != 0) {
                long run = Math.max(0, System.nanoTime() - startedAt);
                runTotalNanos.addAndGet(run);
                runMaxNanos.accumulateAndGet(run, Math::max);
            }
        }
    }

    record Stats(int queued, int active, long submitted, long rejected, long cancelled, long completed,
                 long averageQueueMs, long maxQueueMs, long averageRunMs, long maxRunMs) {}

    synchronized void submit(boolean background, String group, String keyword, Runnable task, Runnable cancelled) {
        for (Job job : List.copyOf(jobs)) {
            if ((!background && job.background)
                    || (!group.isEmpty() && group.equals(job.group) && !keyword.equals(job.keyword))) job.cancel(true);
        }
        Job job = new Job(background, group, keyword, task, cancelled);
        jobs.add(job);
        submitted.incrementAndGet();
        try {
            pool.execute(job);
        } catch (RuntimeException failure) {
            rejected.incrementAndGet();
            jobs.remove(job);
            throw failure;
        }
    }

    synchronized void cancel(String group) {
        for (Job job : List.copyOf(jobs)) if (group.equals(job.group)) job.cancel(true);
    }

    synchronized void shutdown() {
        for (Job job : List.copyOf(jobs)) job.cancel(true);
        pool.shutdownNow();
    }

    synchronized Stats stats() {
        long done = cancelled.get() + completed.get();
        return new Stats(pool.getQueue().size(), pool.getActiveCount(), submitted.get(), rejected.get(),
                cancelled.get(), completed.get(), done == 0 ? 0 : queueWaitTotalNanos.get() / done / 1_000_000L,
                queueWaitMaxNanos.get() / 1_000_000L, done == 0 ? 0 : runTotalNanos.get() / done / 1_000_000L,
                runMaxNanos.get() / 1_000_000L);
    }

    private static Thread daemonThread(Runnable task) {
        Thread thread = new Thread(task, "sanye-source-search");
        thread.setDaemon(true);
        return thread;
    }
}
