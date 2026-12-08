package com.sanye.admin.config;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import com.sanye.admin.common.annotation.Sensitive;
import com.sanye.admin.common.enums.DesensitizedType;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class AdminSensitiveSerializationTest {
    static final class Payload {
        @Sensitive(desensitizedType = DesensitizedType.PHONE)
        public final String phone;

        Payload(String phone) { this.phone = phone; }
    }

    @Test
    void bootFourJacksonUsesMigratedSensitiveSerializer() {
        String json = JsonMapper.builder().build().writeValueAsString(new Payload("13812345678"));
        assertTrue(json.contains("138****5678"));
        assertFalse(json.contains("13812345678"));
    }
}
