package com.sanye.anime.sanye_auth;

import com.sanye.anime.sanye_core.exception.BusinessException;
import com.sanye.anime.sanye_core.exception.ErrorCode;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.ResultSet;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.when;

class CasServiceTest {

    @Test
    void refreshRejectsASecondRotationAfterReadingTheSameOldToken() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        CasService service = new CasService(jdbc, "http://localhost:8095", "sanye_auth", "test-secret", 1800);
        Class<?> rowType = Class.forName(CasService.class.getName() + "$AuthRow");
        var constructor = rowType.getDeclaredConstructor(long.class, long.class, String.class);
        constructor.setAccessible(true);
        Object row = constructor.newInstance(1L, 42L, "user");
        String previousDigest = digest("old-token");
        when(jdbc.query(anyString(), org.mockito.ArgumentMatchers.<RowMapper<Object>>any(), eq(previousDigest)))
                .thenReturn(List.of(row));
        when(jdbc.update(anyString(), anyString(), eq(1L), eq(previousDigest))).thenReturn(1, 0);

        String rotated = (String) service.refresh("old-token").get("refreshToken");
        assertNotNull(rotated);
        assertThrows(BusinessException.class, () -> service.refresh("old-token"));
        var stored = ArgumentCaptor.forClass(String.class);
        var update = ArgumentCaptor.forClass(String.class);
        verify(jdbc, times(2)).update(update.capture(), stored.capture(), eq(1L), eq(previousDigest));
        assertEquals(digest(rotated), stored.getAllValues().getFirst());
        assertTrue(update.getValue().contains("u.status = 'ACTIVE' and u.deleted_at is null"));
        assertTrue(update.getValue().contains("a.refresh_token_expires_at > clock_timestamp()"));
    }

    @Test
    void validationEncodesBothParametersAndDoesNotFollowRedirects() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AtomicReference<String> query = new AtomicReference<>();
        HttpServer cas = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        cas.createContext("/cas/serviceValidate", exchange -> {
            query.set(exchange.getRequestURI().getRawQuery());
            exchange.getResponseHeaders().set("Location", "/redirect");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        cas.createContext("/redirect", exchange -> {
            query.set("redirected");
            exchange.sendResponseHeaders(500, -1);
            exchange.close();
        });
        cas.start();
        try {
            var service = new CasService(jdbc, "http://127.0.0.1:" + cas.getAddress().getPort(),
                    "sanye_auth", "test-secret", 1800);
            BusinessException error = assertThrows(BusinessException.class,
                    () -> service.handleCallback("t+&=", "https://example.test/?a=one&b=two"));
            assertEquals(ErrorCode.UNAUTHORIZED, error.errorCode());
            assertEquals("ticket=t%2B%26%3D&service=https%3A%2F%2Fexample.test%2F%3Fa%3Done%26b%3Dtwo", query.get());
            verifyNoInteractions(jdbc);
        } finally {
            cas.stop(0);
        }
    }

    @Test
    void callbackDoesNotIssueSessionForInactiveAccount() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        ResultSet account = mock(ResultSet.class);
        when(account.getLong(1)).thenReturn(42L);
        when(jdbc.query(contains("u.deleted_at is null"), org.mockito.ArgumentMatchers.<RowMapper<Object>>any(), eq("user")))
                .thenAnswer(call -> List.of(call.<RowMapper<Object>>getArgument(1).mapRow(account, 0)));

        HttpServer cas = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        cas.createContext("/cas/serviceValidate", exchange -> {
            byte[] response = """
                    <cas:serviceResponse xmlns:cas="http://www.yale.edu/tp/cas">
                      <cas:authenticationSuccess><cas:user>user</cas:user></cas:authenticationSuccess>
                    </cas:serviceResponse>
                    """.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/xml");
            exchange.sendResponseHeaders(200, response.length);
            try (var output = exchange.getResponseBody()) {
                output.write(response);
            }
        });
        cas.start();
        try {
            var service = new CasService(jdbc, "http://127.0.0.1:" + cas.getAddress().getPort(),
                    "sanye_auth", "test-secret", 1800);
            assertEquals("账户不可用",
                    assertThrows(BusinessException.class, () -> service.handleCallback("ticket", "")).getMessage());
            verify(jdbc, never()).update(anyString(), anyString(), anyString());
        } finally {
            cas.stop(0);
        }
    }

    private String digest(String token) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(token.getBytes(StandardCharsets.UTF_8)));
    }
}
