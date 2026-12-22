alter table sanye_user_auth rename column refresh_token_id to refresh_token_digest;
alter table sanye_user_auth add column refresh_token_expires_at timestamptz;

-- 旧格式没有签发时间。迁移后保留一次 168 小时的换发窗口。
update sanye_user_auth
set refresh_token_digest = encode(sha256(convert_to(refresh_token_digest, 'UTF8')), 'hex'),
    refresh_token_expires_at = current_timestamp + interval '168 hours'
where refresh_token_digest is not null;

create index sanye_user_auth_refresh_token_digest_idx
    on sanye_user_auth (refresh_token_digest)
    where refresh_token_digest is not null and auth_type = 'CAS';
