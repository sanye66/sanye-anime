alter table sanye_user_continue_watching
    add column revision bigint not null default 1 check (revision > 0);
