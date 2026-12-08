package com.sanye.anime.sanye_core.web;

import com.sanye.anime.sanye_core.exception.BusinessException;
import com.sanye.anime.sanye_core.exception.ErrorCode;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class TestErrorController {

    @GetMapping("/test/business")
    public void business() {
        throw new BusinessException(ErrorCode.BAD_STATE);
    }

    @GetMapping("/test/unknown")
    public void unknown() {
        throw new IllegalStateException("boom");
    }

    @GetMapping("/test/binding")
    public void binding(@RequestParam int page) {
    }

    @GetMapping("/test/binding/{id}")
    public void pathBinding(@PathVariable long id) {
    }

    @GetMapping("/test/model")
    public void modelBinding(@ModelAttribute BindingFilter filter) {
    }

    @GetMapping("/test/required")
    public void required(@RequestParam String keyword) {
    }

    @PostMapping("/test/body")
    public void body(@RequestBody Map<String, Integer> body) {
    }

    public static final class BindingFilter {
        private int page;

        public int getPage() {
            return page;
        }

        public void setPage(int page) {
            this.page = page;
        }
    }
}
