package com.sanye.anime.sanye_favorite;

import com.sanye.anime.sanye_core.auth.AuthContext;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ContinueWatchingConflictControllerTest {
    @Test
    void returnsHttp409WithExplicitConflictCode() throws Exception {
        FavoriteService service = mock(FavoriteService.class);
        when(service.saveContinueWatching(eq("user:7"), any())).thenThrow(new ProgressConflictException());
        var mvc = MockMvcBuilders.standaloneSetup(new FavoriteController(service, new MockHttpServletRequest())).build();
        AuthContext.set(new AuthContext.Context(7L, "device", false));
        try {
            mvc.perform(put("/api/v1/users/me/continue-watching/1/2").contentType("application/json")
                            .content("{\"animeId\":1,\"episodeId\":2,\"positionSeconds\":0,\"durationSeconds\":100,\"revision\":1}"))
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value(409))
                    .andExpect(jsonPath("$.message").value("观看进度已被其他会话更新，请重新读取后继续"));
            mvc.perform(post("/api/v1/users/me/continue-watching").contentType("application/json")
                            .content("{\"animeId\":1,\"episodeId\":2,\"positionSeconds\":0,\"durationSeconds\":100}"))
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value(409));
        } finally {
            AuthContext.clear();
        }
    }
}
