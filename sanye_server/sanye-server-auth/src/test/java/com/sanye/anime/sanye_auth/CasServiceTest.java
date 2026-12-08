package com.sanye.anime.sanye_auth;

import com.sanye.anime.sanye_core.exception.BusinessException;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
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
        when(jdbc.query(anyString(), org.mockito.ArgumentMatchers.<RowMapper<Object>>any(), eq("old-token")))
                .thenReturn(List.of(row));
        when(jdbc.update(anyString(), anyString(), eq(1L), eq("old-token"))).thenReturn(1, 0);

        assertNotNull(service.refresh("old-token").get("refreshToken"));
        assertThrows(BusinessException.class, () -> service.refresh("old-token"));
    }
}
