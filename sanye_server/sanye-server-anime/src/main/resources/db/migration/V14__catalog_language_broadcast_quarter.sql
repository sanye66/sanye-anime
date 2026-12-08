-- 为正式目录补充结构化原始语言和季度事实，避免继续从标题或页面文案推导。
alter table sanye_anime.sanye_anime
    add column if not exists language varchar(16) not null default '',
    add column if not exists broadcast_year smallint,
    add column if not exists broadcast_quarter smallint;

alter table sanye_anime.sanye_anime
    drop constraint if exists sanye_anime_broadcast_quarter_check;
alter table sanye_anime.sanye_anime
    add constraint sanye_anime_broadcast_quarter_check
    check (broadcast_quarter is null or broadcast_quarter between 1 and 4);

-- 六部正式作品按公开作品发布日期规范化；未确认的季度保留空值，不伪造为 0。
update sanye_anime.sanye_anime
set year = 2016, language = 'ja', broadcast_year = 2016, broadcast_quarter = 3
where id = 127;

update sanye_anime.sanye_anime
set year = 2021, language = 'ja', broadcast_year = 2021, broadcast_quarter = 1
where id = 133;

update sanye_anime.sanye_anime
set year = 2023, language = 'ja', broadcast_year = 2023, broadcast_quarter = 3
where id = 136;

update sanye_anime.sanye_anime
set year = 2024, language = 'ja', broadcast_year = 2024, broadcast_quarter = 2
where id = 135;

update sanye_anime.sanye_anime
set year = 2026, language = 'ja', broadcast_year = 2026, broadcast_quarter = null
where id = 128;

update sanye_anime.sanye_anime
set year = 2022, language = 'ja', broadcast_year = 2022, broadcast_quarter = 1
where id = 137;

create index if not exists idx_sanye_anime_language_broadcast
    on sanye_anime.sanye_anime (language, broadcast_year, broadcast_quarter);
