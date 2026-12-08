package com.sanye.admin.framework.config;

import org.junit.jupiter.api.Test;
import org.springframework.cache.CacheManager;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.data.redis.connection.RedisConnectionFactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.Mockito.mock;

class RedisConfigTest {

    @Test
    void providesCacheManagerForEnableCaching() {
        RedisConfig config = new RedisConfig();

        assertNotNull(config.cacheManager(mock(RedisConnectionFactory.class)));
    }

    @Test
    void enableCachingContextResolvesSingleCacheManager() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.registerBean(RedisConnectionFactory.class, () -> mock(RedisConnectionFactory.class));
            context.register(RedisConfig.class);
            context.refresh();

            assertEquals(1, context.getBeansOfType(CacheManager.class).size());
        }
    }
}
