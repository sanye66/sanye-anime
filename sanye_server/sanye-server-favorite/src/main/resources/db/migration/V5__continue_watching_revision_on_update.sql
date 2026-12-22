create function bump_continue_watching_revision() returns trigger
language plpgsql as $$
begin
    new.revision := old.revision + 1;
    return new;
end;
$$;

create trigger bump_continue_watching_revision
    before update on sanye_user_continue_watching
    for each row execute function bump_continue_watching_revision();
