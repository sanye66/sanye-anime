package com.sanye.anime.sanye_anime;

import com.sanye.anime.sanye_core.exception.GlobalExceptionHandler;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AnimeHttpContractTest {

    private HomeAggregationService homeService;
    private AnimeCatalogService catalogService;
    private AnimeUrlImportService importService;
    private MockMvc mockMvc;

    @BeforeEach
    void configure() {
        homeService = mock(HomeAggregationService.class);
        catalogService = mock(AnimeCatalogService.class);
        importService = mock(AnimeUrlImportService.class);
        AnimeController controller = new AnimeController(
                new MockHttpServletRequest(),
                homeService,
                catalogService,
                importService);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void legacyPublicImportAlwaysReturnsForbiddenWithoutCallingImporter() throws Exception {
        mockMvc.perform(post("/api/v1/anime/import-url")
                        .contentType("application/json").content("{\"sourceUrl\":\"https://example.com/work\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(2002));
        verifyNoInteractions(importService);
    }

    @Test
    void invalidNumericQueryAndPathReturnParameterError() throws Exception {
        mockMvc.perform(get("/api/v1/anime").param("page", "abc"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(1001));
        mockMvc.perform(get("/api/v1/anime/not-a-number"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(1001));
    }

    @Test
    void invalidHomeTabIsRejectedBeforeCacheOrCatalogAccess() throws Exception {
        mockMvc.perform(get("/api/v1/home").param("tab", "INVALID"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(1001));

        verifyNoInteractions(homeService, catalogService);
    }
}
