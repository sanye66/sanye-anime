package com.sanye.admin.common.exception;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertSame;

class ServiceExceptionTest {

    @Test
    void preservesRootCauseForDiagnostics() {
        IllegalStateException cause = new IllegalStateException("root cause");

        ServiceException exception = new ServiceException("业务失败", cause);

        assertSame(cause, exception.getCause());
    }
}
