package com.sanye.anime.sanye_core.web;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(classes = WebTestConfig.class)
@AutoConfigureMockMvc
class HttpContractTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void pingReturnsContractAndEchoesRequestId() throws Exception {
        mockMvc.perform(get("/api/v1/system/ping").header("X-Request-Id", "rid-contract"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.pong").value(true))
                .andExpect(jsonPath("$.requestId").value("rid-contract"))
                .andExpect(result -> org.assertj.core.api.Assertions.assertThat(
                        result.getResponse().getHeader("X-Request-Id")).isEqualTo("rid-contract"));
    }

    @Test
    void businessErrorMapsToErrorCode() throws Exception {
        mockMvc.perform(get("/test/business"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(3001));
    }

    @Test
    void unknownErrorMapsTo5001() throws Exception {
        mockMvc.perform(get("/test/unknown"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value(5001));
    }

    @Test
    void invalidQueryBindingMapsToParameterErrorWithoutEchoingValue() throws Exception {
        mockMvc.perform(get("/test/binding?page=private-value").header("X-Request-Id", "rid-binding"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(1001))
                .andExpect(jsonPath("$.message").value("参数校验失败"))
                .andExpect(jsonPath("$.data").doesNotExist())
                .andExpect(jsonPath("$.requestId").value("rid-binding"))
                .andExpect(result -> org.assertj.core.api.Assertions.assertThat(
                        result.getResponse().getContentAsString()).doesNotContain("private-value"));
    }

    @Test
    void invalidPathVariableMapsToParameterError() throws Exception {
        mockMvc.perform(get("/test/binding/not-a-number"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(1001));
    }

    @Test
    void modelBindingFailureMapsToParameterError() throws Exception {
        mockMvc.perform(get("/test/model?page=abc"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(1001));
    }

    @Test
    void missingRequiredParameterMapsToParameterError() throws Exception {
        mockMvc.perform(get("/test/required"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(1001));
    }

    @Test
    void malformedBodyMapsToParameterError() throws Exception {
        mockMvc.perform(post("/test/body")
                        .contentType("application/json")
                        .content("{\"page\":"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(1001));
    }
}
