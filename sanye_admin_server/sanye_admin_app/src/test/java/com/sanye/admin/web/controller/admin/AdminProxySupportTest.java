package com.sanye.admin.web.controller.admin;

import com.sanye.admin.common.core.domain.AjaxResult;
import com.sanye.admin.common.constant.HttpStatus;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;

class AdminProxySupportTest {

    @Test
    void downstreamMapsKeepStringKeysAndRejectNonObjects() {
        AdminDashboardController controller = new AdminDashboardController(
                "http://anime", "http://feedback", "http://ai", "token", mock(JdbcTemplate.class));
        Map<Object, Object> source = new LinkedHashMap<>();
        source.put("status", "已发布");
        source.put(1, "ignored");

        Map<String, Object> copied = ReflectionTestUtils.invokeMethod(controller, "objectMap", source);

        assertEquals(Map.of("status", "已发布"), copied);
        assertThrows(IllegalStateException.class,
                () -> ReflectionTestUtils.invokeMethod(controller, "objectMap", "invalid"));
    }

    @Test
    void adminProxiesExposeSuccessDataAndHideDownstreamErrors() {
        AdminFeedbackController feedback = new AdminFeedbackController("http://feedback", "token");
        AdminLegalController legal = new AdminLegalController("http://anime", "token");

        assertEquals(HttpStatus.SUCCESS, unwrap(feedback).get("code"));
        AjaxResult downstreamError = unwrap(feedback, Map.of("code", 5001, "message", "secret"));
        assertEquals(HttpStatus.ERROR, downstreamError.get("code"));
        assertFalse(String.valueOf(downstreamError.get("msg")).contains("secret"));
        assertEquals(HttpStatus.SUCCESS, unwrap(legal).get("code"));
        AjaxResult missingBodyData = unwrap(legal, Map.of());
        assertEquals(HttpStatus.ERROR, missingBodyData.get("code"));
        assertFalse(missingBodyData.containsKey("data"));
    }

    private AjaxResult unwrap(Object controller, Map<String, Object> body) {
        return ReflectionTestUtils.invokeMethod(controller, "unwrap", body);
    }

    private AjaxResult unwrap(Object controller) {
        return unwrap(controller, Map.of("code", 0, "data", Map.of("ok", true)));
    }
}
