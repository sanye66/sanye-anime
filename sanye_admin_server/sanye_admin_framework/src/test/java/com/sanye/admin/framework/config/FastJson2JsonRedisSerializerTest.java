package com.sanye.admin.framework.config;

import org.junit.jupiter.api.Test;
import org.springframework.data.redis.serializer.SerializationException;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class FastJson2JsonRedisSerializerTest {

    @Test
    void wrapsMalformedJsonAsSerializationException() {
        FastJson2JsonRedisSerializer<Object> serializer = new FastJson2JsonRedisSerializer<>(Object.class);

        SerializationException exception = assertThrows(
                SerializationException.class,
                () -> serializer.deserialize("{".getBytes(StandardCharsets.UTF_8)));

        assertEquals("无法反序列化 Redis JSON", exception.getMessage());
        assertNotNull(exception.getCause());
    }
}
