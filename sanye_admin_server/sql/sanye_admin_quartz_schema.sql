-- sanye_anime Quartz PostgreSQL 初始化脚本。
-- 来源：RuoYi-Vue Quartz 表结构，已完成 PostgreSQL 方言和 sanye_ 前缀适配。

-- 仅初始化尚未建表的组件。非空残缺结构需单独修复，避免覆盖已有数据。
do $bootstrap$
declare
    expected_tables text[] := array[
        'sanye_qrtz_fired_triggers', 'sanye_qrtz_paused_trigger_grps', 'sanye_qrtz_scheduler_state',
        'sanye_qrtz_locks', 'sanye_qrtz_simple_triggers', 'sanye_qrtz_simprop_triggers',
        'sanye_qrtz_cron_triggers', 'sanye_qrtz_blob_triggers', 'sanye_qrtz_triggers',
        'sanye_qrtz_job_details', 'sanye_qrtz_calendars'
    ];
    missing_tables text[];
begin
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('sanye_admin_bootstrap'));
    perform pg_catalog.set_config('search_path', 'pg_catalog,public', true);
    if exists (
        select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = any(expected_tables) and c.relkind not in ('r', 'p')
    ) then
        raise exception 'Quartz 初始化遇到同名非表对象，请检查 public schema';
    end if;
    select array(select name from unnest(expected_tables) as name
                 where to_regclass('public.' || name) is null) into missing_tables;
    if cardinality(missing_tables) = 0 then
        return;
    end if;
    if cardinality(missing_tables) <> cardinality(expected_tables) then
        raise exception 'Quartz 表结构不完整，缺少 %，请按缺表情况进行恢复', array_to_string(missing_tables, ', ');
    end if;
    perform pg_catalog.set_config('search_path', 'public', true);

-- ----------------------------
-- 1、存储每一个已配置的 jobDetail 的详细信息
-- ----------------------------
create table sanye_qrtz_job_details (
    sched_name           varchar(120)    not null,
    job_name             varchar(200)    not null,
    job_group            varchar(200)    not null,
    description          varchar(250)    null,
    job_class_name       varchar(250)    not null,
    is_durable           boolean         not null,
    is_nonconcurrent     boolean         not null,
    is_update_data       boolean         not null,
    requests_recovery    boolean         not null,
    job_data             bytea            null,
    primary key (sched_name, job_name, job_group)
);

-- ----------------------------
-- 2、 存储已配置的 Trigger 的信息
-- ----------------------------
create table sanye_qrtz_triggers (
    sched_name           varchar(120)    not null,
    trigger_name         varchar(200)    not null,
    trigger_group        varchar(200)    not null,
    job_name             varchar(200)    not null,
    job_group            varchar(200)    not null,
    description          varchar(250)    null,
    next_fire_time       bigint      null,
    prev_fire_time       bigint      null,
    priority             integer         null,
    trigger_state        varchar(16)     not null,
    trigger_type         varchar(8)      not null,
    start_time           bigint      not null,
    end_time             bigint      null,
    calendar_name        varchar(200)    null,
    misfire_instr        smallint     null,
    job_data             bytea            null,
    primary key (sched_name, trigger_name, trigger_group),
    foreign key (sched_name, job_name, job_group) references sanye_qrtz_job_details(sched_name, job_name, job_group)
);

-- ----------------------------
-- 3、 存储简单的 Trigger，包括重复次数，间隔，以及已触发的次数
-- ----------------------------
create table sanye_qrtz_simple_triggers (
    sched_name           varchar(120)    not null,
    trigger_name         varchar(200)    not null,
    trigger_group        varchar(200)    not null,
    repeat_count         bigint       not null,
    repeat_interval      bigint      not null,
    times_triggered      bigint      not null,
    primary key (sched_name, trigger_name, trigger_group),
    foreign key (sched_name, trigger_name, trigger_group) references sanye_qrtz_triggers(sched_name, trigger_name, trigger_group)
);

-- ----------------------------
-- 4、 存储 Cron Trigger，包括 Cron 表达式和时区信息
-- ---------------------------- 
create table sanye_qrtz_cron_triggers (
    sched_name           varchar(120)    not null,
    trigger_name         varchar(200)    not null,
    trigger_group        varchar(200)    not null,
    cron_expression      varchar(200)    not null,
    time_zone_id         varchar(80),
    primary key (sched_name, trigger_name, trigger_group),
    foreign key (sched_name, trigger_name, trigger_group) references sanye_qrtz_triggers(sched_name, trigger_name, trigger_group)
);

-- ----------------------------
-- 5、 Trigger 作为 Blob 类型存储(用于 Quartz 用户用 JDBC 创建他们自己定制的 Trigger 类型，JobStore 并不知道如何存储实例的时候)
-- ---------------------------- 
create table sanye_qrtz_blob_triggers (
    sched_name           varchar(120)    not null,
    trigger_name         varchar(200)    not null,
    trigger_group        varchar(200)    not null,
    blob_data            bytea            null,
    primary key (sched_name, trigger_name, trigger_group),
    foreign key (sched_name, trigger_name, trigger_group) references sanye_qrtz_triggers(sched_name, trigger_name, trigger_group)
);

-- ----------------------------
-- 6、 以 Blob 类型存储存放日历信息， quartz可配置一个日历来指定一个时间范围
-- ---------------------------- 
create table sanye_qrtz_calendars (
    sched_name           varchar(120)    not null,
    calendar_name        varchar(200)    not null,
    calendar             bytea            not null,
    primary key (sched_name, calendar_name)
);

-- ----------------------------
-- 7、 存储已暂停的 Trigger 组的信息
-- ---------------------------- 
create table sanye_qrtz_paused_trigger_grps (
    sched_name           varchar(120)    not null,
    trigger_group        varchar(200)    not null,
    primary key (sched_name, trigger_group)
);

-- ----------------------------
-- 8、 存储与已触发的 Trigger 相关的状态信息，以及相联 Job 的执行信息
-- ---------------------------- 
create table sanye_qrtz_fired_triggers (
    sched_name           varchar(120)    not null,
    entry_id             varchar(95)     not null,
    trigger_name         varchar(200)    not null,
    trigger_group        varchar(200)    not null,
    instance_name        varchar(200)    not null,
    fired_time           bigint      not null,
    sched_time           bigint      not null,
    priority             integer         not null,
    state                varchar(16)     not null,
    job_name             varchar(200)    null,
    job_group            varchar(200)    null,
    is_nonconcurrent     boolean         null,
    requests_recovery    boolean         null,
    primary key (sched_name, entry_id)
);

-- ----------------------------
-- 9、 存储少量的有关 Scheduler 的状态信息，假如是用于集群中，可以看到其他的 Scheduler 实例
-- ---------------------------- 
create table sanye_qrtz_scheduler_state (
    sched_name           varchar(120)    not null,
    instance_name        varchar(200)    not null,
    last_checkin_time    bigint      not null,
    checkin_interval     bigint      not null,
    primary key (sched_name, instance_name)
);

-- ----------------------------
-- 10、 存储程序的悲观锁的信息(假如使用了悲观锁)
-- ---------------------------- 
create table sanye_qrtz_locks (
    sched_name           varchar(120)    not null,
    lock_name            varchar(40)     not null,
    primary key (sched_name, lock_name)
);

-- ----------------------------
-- 11、 Quartz集群实现同步机制的行锁表
-- ---------------------------- 
create table sanye_qrtz_simprop_triggers (
    sched_name           varchar(120)    not null,
    trigger_name         varchar(200)    not null,
    trigger_group        varchar(200)    not null,
    str_prop_1           varchar(512)    null,
    str_prop_2           varchar(512)    null,
    str_prop_3           varchar(512)    null,
    int_prop_1           int             null,
    int_prop_2           int             null,
    long_prop_1          bigint          null,
    long_prop_2          bigint          null,
    dec_prop_1           numeric(13,4)   null,
    dec_prop_2           numeric(13,4)   null,
    bool_prop_1          varchar(8)      null,
    bool_prop_2          varchar(8)      null,
    primary key (sched_name, trigger_name, trigger_group),
    foreign key (sched_name, trigger_name, trigger_group) references sanye_qrtz_triggers(sched_name, trigger_name, trigger_group)
);
end;
$bootstrap$;
