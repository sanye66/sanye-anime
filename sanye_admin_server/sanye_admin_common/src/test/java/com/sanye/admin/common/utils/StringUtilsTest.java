package com.sanye.admin.common.utils;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StringUtilsTest {

    @Test
    void preservesCaseSensitiveHttpPrefixCheck() {
        assertTrue(StringUtils.ishttp("https://example.com"));
        assertFalse(StringUtils.ishttp("HTTP://example.com"));
        assertFalse(StringUtils.ishttp("ftp://example.com"));
    }

    @Test
    void preservesCaseInsensitiveContainsAnyCheck() {
        assertTrue(StringUtils.containsAnyIgnoreCase("Hello World", "missing", "WORLD"));
        assertFalse(StringUtils.containsAnyIgnoreCase("Hello World", "missing"));
        assertFalse(StringUtils.containsAnyIgnoreCase("", "hello"));
    }
}
