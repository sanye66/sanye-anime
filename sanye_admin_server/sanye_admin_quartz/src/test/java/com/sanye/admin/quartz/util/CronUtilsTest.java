package com.sanye.admin.quartz.util;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CronUtilsTest {

    @Test
    void validCronProducesNextExecutionAndNoError() {
        assertTrue(CronUtils.isValid("0 0/5 * * * ?"));
        assertNull(CronUtils.getInvalidMessage("0 0/5 * * * ?"));
        assertNotNull(CronUtils.getNextExecution("0 0/5 * * * ?"));
    }

    @Test
    void malformedCronIsRejectedWithMessage() {
        assertFalse(CronUtils.isValid("not-a-cron"));
        assertNotNull(CronUtils.getInvalidMessage("not-a-cron"));
    }
}
