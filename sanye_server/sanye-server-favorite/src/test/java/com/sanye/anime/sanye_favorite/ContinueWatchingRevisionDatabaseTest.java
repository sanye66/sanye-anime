package com.sanye.anime.sanye_favorite;

import com.sanye.anime.sanye_core.web.ApiResponse;
import com.sanye.anime.sanye_favorite.client.AnimeBrief;
import com.sanye.anime.sanye_favorite.client.AnimeClient;
import com.sanye.anime.sanye_favorite.model.ContinueWatchingItem;
import com.sanye.anime.sanye_favorite.model.ContinueWatchingRequest;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named = "SANYE_FAVORITE_TEST_DB_URL", matches = ".+")
class ContinueWatchingRevisionDatabaseTest {
    private static JdbcTemplate jdbc;
    private FavoriteService service;

    @BeforeAll
    static void migrate() {
        var source = new DriverManagerDataSource(System.getenv("SANYE_FAVORITE_TEST_DB_URL"), "postgres",
                System.getenv().getOrDefault("SANYE_FAVORITE_TEST_DB_PASSWORD", ""));
        jdbc = new JdbcTemplate(source);
        Flyway.configure().dataSource(source).schemas("sanye_favorite").target("3").load().migrate();
        jdbc.update("insert into sanye_favorite.sanye_user_continue_watching "
                + "(owner_key, anime_id, episode_id) values ('migration-check', 1, 2)");
        Flyway.configure().dataSource(source).schemas("sanye_favorite").load().migrate();
        assertEquals(1L, jdbc.queryForObject("select revision from sanye_favorite.sanye_user_continue_watching "
                + "where owner_key = 'migration-check'", Long.class));
    }

    @BeforeEach
    void setUp() {
        jdbc.update("delete from sanye_favorite.sanye_user_continue_watching");
        AnimeClient anime = mock(AnimeClient.class);
        when(anime.getAnime(1L)).thenReturn(ApiResponse.ok(new AnimeBrief(1, "测试作品", "", "原创", 2026,
                9.0, "已发布", "", List.of(), ""), "test"));
        service = new FavoriteService(jdbc, anime, "sanye_favorite");
    }

    private ContinueWatchingRequest request(long position, Long revision) {
        return new ContinueWatchingRequest(1L, 2L, "第二集", position, 1000L, false, revision);
    }

    @Test
    void createsReadsRewindsAndRejectsStaleOrLegacyWrites() {
        assertNull(service.continueWatchingEpisode("user:1", 1, 2));
        ContinueWatchingItem created = service.saveContinueWatching("user:1", request(120, null));
        assertEquals(1L, created.revision());
        assertEquals(created, service.continueWatchingEpisode("user:1", 1, 2));
        ContinueWatchingItem advanced = service.saveContinueWatching("user:1", request(180, 1L));
        assertEquals(2L, advanced.revision());
        ContinueWatchingItem rewound = service.saveContinueWatching("user:1", request(30, 2L));
        assertEquals(30L, rewound.positionSeconds());
        ContinueWatchingItem zero = service.saveContinueWatching("user:1", request(0, 3L));
        assertEquals(4L, zero.revision());
        assertEquals(0L, zero.positionSeconds());
        assertThrows(ProgressConflictException.class, () -> service.saveContinueWatching("user:1", request(300, 2L)));
        assertThrows(ProgressConflictException.class, () -> service.saveContinueWatching("user:1", request(300, null)));
        assertThrows(ProgressConflictException.class, () -> service.saveContinueWatching("user:1", request(300, 0L)));
        assertEquals(zero, service.continueWatching("user:1", 20).getFirst());
        assertNull(service.continueWatchingEpisode("user:2", 1, 2));
        assertEquals(1L, service.saveContinueWatching("user:2", request(12, 0L)).revision());
        assertThrows(ProgressConflictException.class, () -> service.saveContinueWatching("user:3", request(300, 4L)));
        assertNull(service.continueWatchingEpisode("user:3", 1, 2));
    }

    @Test
    void concurrentCreatorsAndUpdatesHaveExactlyOneWinner() throws Exception {
        race(0L);
        assertEquals(1L, service.continueWatchingEpisode("user:1", 1, 2).revision());
        race(1L);
        assertEquals(2L, service.continueWatchingEpisode("user:1", 1, 2).revision());
    }

    @Test
    void olderServiceUpdateDuringRollbackInvalidatesThePreviouslyReadRevision() {
        service.saveContinueWatching("user:1", request(120, 0L));
        // 模拟旧服务回滚后仍执行不认识 revision 列的 UPSERT。
        jdbc.update("""
                insert into sanye_favorite.sanye_user_continue_watching
                    (owner_key, anime_id, episode_id, position_seconds, duration_seconds, updated_at)
                    values ('user:1', 1, 2, 270, 1000, now())
                on conflict (owner_key, anime_id, episode_id) do update set
                    position_seconds = excluded.position_seconds, duration_seconds = excluded.duration_seconds,
                    updated_at = now()
                """);
        assertThrows(ProgressConflictException.class, () -> service.saveContinueWatching("user:1", request(130, 1L)));
        ContinueWatchingItem current = service.continueWatchingEpisode("user:1", 1, 2);
        assertEquals(270L, current.positionSeconds());
        assertEquals(2L, current.revision());
        assertEquals(3L, service.saveContinueWatching("user:1", request(0, 2L)).revision());
    }

    private void race(long revision) throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch start = new CountDownLatch(1);
            List<Future<Boolean>> writes = List.of(10L, 0L).stream().map(position -> pool.submit(() -> {
                ready.countDown();
                start.await();
                try {
                    service.saveContinueWatching("user:1", request(position, revision));
                    return true;
                } catch (ProgressConflictException exception) {
                    return false;
                }
            })).toList();
            assertTrue(ready.await(5, java.util.concurrent.TimeUnit.SECONDS));
            start.countDown();
            int accepted = 0;
            for (Future<Boolean> write : writes) if (write.get(10, java.util.concurrent.TimeUnit.SECONDS)) accepted++;
            assertEquals(1, accepted);
        }
    }
}
