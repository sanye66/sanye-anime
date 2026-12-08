package com.sanye.admin.quartz.service.impl;

import com.sanye.admin.common.constant.ScheduleConstants;
import com.sanye.admin.quartz.domain.SysJob;
import com.sanye.admin.quartz.mapper.SysJobMapper;
import com.sanye.admin.quartz.util.JobInvokeUtil;
import com.sanye.admin.quartz.util.ScheduleUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.quartz.JobKey;
import org.quartz.Scheduler;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SysJobServiceImplTest {

    private final Scheduler scheduler = mock(Scheduler.class);
    private final SysJobMapper mapper = mock(SysJobMapper.class);
    private final SysJobServiceImpl service = new SysJobServiceImpl();

    @BeforeEach
    void configure() {
        ReflectionTestUtils.setField(service, "scheduler", scheduler);
        ReflectionTestUtils.setField(service, "jobMapper", mapper);
    }

    @Test
    void pauseAndResumeOnlyTouchSchedulerAfterPersistentUpdate() throws Exception {
        SysJob paused = job(7L, "group");
        when(mapper.updateJob(paused)).thenReturn(1);

        assertEquals(1, service.pauseJob(paused));
        assertEquals(ScheduleConstants.Status.PAUSE.getValue(), paused.getStatus());
        verify(scheduler).pauseJob(new JobKey(ScheduleConstants.TASK_CLASS_NAME + 7L, "group"));

        SysJob resumed = job(7L, "group");
        when(mapper.updateJob(resumed)).thenReturn(1);
        assertEquals(1, service.resumeJob(resumed));
        assertEquals(ScheduleConstants.Status.NORMAL.getValue(), resumed.getStatus());
        verify(scheduler).resumeJob(new JobKey(ScheduleConstants.TASK_CLASS_NAME + 7L, "group"));
    }

    @Test
    void failedDatabaseUpdateDoesNotChangeSchedulerState() throws Exception {
        SysJob job = job(9L, "group");
        when(mapper.updateJob(job)).thenReturn(0);

        assertEquals(0, service.pauseJob(job));
        verify(scheduler, never()).pauseJob(new JobKey(ScheduleConstants.TASK_CLASS_NAME + 9L, "group"));
    }

    @Test
    void immediateRunUsesPersistedTaskAndNeverFabricatesMissingJob() throws Exception {
        SysJob requested = job(11L, "group");
        SysJob persisted = job(11L, "group");
        when(mapper.selectJobById(11L)).thenReturn(persisted);
        JobKey key = new JobKey(ScheduleConstants.TASK_CLASS_NAME + 11L, "group");
        when(scheduler.checkExists(key)).thenReturn(true);

        assertTrue(service.run(requested));
        verify(scheduler).triggerJob(eq(key), argThat(data ->
                data.get(ScheduleConstants.TASK_PROPERTIES) == persisted));

        when(scheduler.checkExists(new JobKey(ScheduleConstants.TASK_CLASS_NAME + 12L, "group"))).thenReturn(false);
        requested.setJobId(12L);
        when(mapper.selectJobById(12L)).thenReturn(job(12L, "group"));
        assertFalse(service.run(requested));
    }

    @Test
    void taskTargetWhitelistAndParameterParserRemainStrict() {
        assertTrue(ScheduleUtils.whiteList("com.sanye.admin.quartz.task.RyTask.run"));
        assertFalse(ScheduleUtils.whiteList("java.net.URL.openConnection"));
        assertFalse(ScheduleUtils.whiteList("org.springframework.context.ApplicationContext.getBean"));

        List<Object[]> parameters = JobInvokeUtil.getMethodParams(
                "task.run('文本', 3, 9L, 1.5D, true)");
        assertEquals(5, parameters.size());
        assertEquals("文本", parameters.get(0)[0]);
        assertEquals(3, parameters.get(1)[0]);
        assertEquals(9L, parameters.get(2)[0]);
        assertEquals(1.5D, parameters.get(3)[0]);
        assertEquals(true, parameters.get(4)[0]);
        assertNull(JobInvokeUtil.getMethodParams("task.run"));
    }

    private SysJob job(Long id, String group) {
        SysJob job = new SysJob();
        job.setJobId(id);
        job.setJobGroup(group);
        job.setStatus(ScheduleConstants.Status.NORMAL.getValue());
        return job;
    }
}
