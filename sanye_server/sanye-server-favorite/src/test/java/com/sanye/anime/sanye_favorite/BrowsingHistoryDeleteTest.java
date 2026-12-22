package com.sanye.anime.sanye_favorite;

import com.sanye.anime.sanye_core.auth.AuthContext;
import com.sanye.anime.sanye_favorite.client.AnimeClient;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BrowsingHistoryDeleteTest {
    @Test
    void deletionUsesAuthenticatedOwnerOrAnonymousDeviceAndOnlyTouchesHistory() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AnimeClient anime = mock(AnimeClient.class);
        FavoriteService service = new FavoriteService(jdbc, anime, "sanye_favorite");
        var mvc = MockMvcBuilders.standaloneSetup(new FavoriteController(service, new MockHttpServletRequest())).build();

        try {
            AuthContext.set(new AuthContext.Context(7L, "device-owner", false));
            // 重复删除应继续成功，客户端提交的归属不能覆盖认证归属。
            for (int attempt = 0; attempt < 2; attempt++) {
                mvc.perform(delete("/api/v1/users/me/history/127").param("ownerKey", "user:8"))
                        .andExpect(status().isOk()).andExpect(jsonPath("$.code").value(0));
            }
            AuthContext.set(new AuthContext.Context(null, "device-owner", false));
            mvc.perform(delete("/api/v1/users/me/history").param("ownerKey", "user:8"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.code").value(0));
        } finally {
            AuthContext.clear();
        }

        verify(jdbc, times(2)).update(
                "delete from sanye_favorite.sanye_user_watch_history where owner_key = ? and anime_id = ?", "user:7", 127L);
        verify(jdbc).update("delete from sanye_favorite.sanye_user_watch_history where owner_key = ?", "device:device-owner");
        verifyNoMoreInteractions(jdbc);
        verifyNoInteractions(anime);
    }
}
