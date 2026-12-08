package com.sanye.sanye_anime;

import com.google.gson.JsonParser;
import org.junit.Test;
import static org.junit.Assert.*;

public class SensitiveDataPolicyTest {
    @Test public void recordUrlsRejectCredentialLikeQueryFragmentAndUserInfo() {
        assertTrue(SensitiveDataPolicy.safeRecordUrl("https://source.example/p/1?from=search"));
        for (String value : new String[]{
            "https://source.example/p/1?token=private",
            "https://source.example/p/1?%74oken=private",
            "https://source.example/p/1?api_key=private",
            "https://source.example/p/1#session",
            "https://user:password@source.example/p/1",
        }) {
            assertFalse(value, SensitiveDataPolicy.safeRecordUrl(value));
        }
    }

    @Test public void sourceRulesRejectCredentialKeysHeadersAndUnsafeUrls() {
        for (String value : new String[]{
            "{\"arguments\":{\"headers\":{\"Authorization\":\"Bearer private\"}}}",
            "{\"arguments\":{\"access_token\":\"private\"}}",
            "{\"arguments\":{\"headers\":{\"X-Trace\":\"Cookie: sid=private\"}}}",
            "{\"searchUrl\":\"https://user:password@source.example/search\"}",
            "{\"searchUrl\":\"https://source.example/search?signature=private\"}",
        }) {
            assertTrue(value, SensitiveDataPolicy.containsSensitiveData(JsonParser.parseString(value)));
        }
        assertFalse(SensitiveDataPolicy.containsSensitiveData(JsonParser.parseString(
            "{\"arguments\":{\"name\":\"公开来源\",\"searchConfig\":{\"searchUrl\":\"https://source.example/search?q={keyword}\"}}}")));
    }

    @Test public void personalBackupRejectsSensitiveRecordUrlsAndSourceContexts() {
        String base = "{\"format\":\"sanye-personal-data\",\"version\":2,\"exportedAt\":10,\"savedMedia\":["
            + "{\"id\":1,\"title\":\"作品\",\"url\":\"https://source.example/p/1?from=search\","
            + "\"coverUrl\":\"\",\"summary\":\"\",\"favorite\":true,\"updatedAt\":10}],"
            + "\"watchHistory\":[],\"settings\":{}}";
        assertEquals(1, PersonalDataBackup.parse(base).savedMedia.size());
        assertThrows(IllegalArgumentException.class, () -> PersonalDataBackup.parse(
            base.replace("/p/1?from=search", "/p/1?token=private")));
        String context = base.replace("\"updatedAt\":10}],", "\"updatedAt\":10,\"sourceContext\":{"
            + "\"content\":\"{\\\"exportedMediaSourceDataList\\\":{\\\"mediaSources\\\":["
            + "{\\\"factoryId\\\":\\\"web-json-api\\\",\\\"version\\\":1,"
            + "\\\"arguments\\\":{\\\"name\\\":\\\"来源\\\",\\\"apiKey\\\":\\\"private\\\"}}]}}\","
            + "\"sourceIndex\":0}}],");
        assertThrows(IllegalArgumentException.class, () -> PersonalDataBackup.parse(context));
    }
}
