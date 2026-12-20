-- Run after test-auth.sql and 001_schema.sql in the same disposable cluster.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
update public.teacher_profiles set is_active=true where id='00000000-0000-4000-8000-000000000001';
set local role anon;
do $$ begin
  perform * from public.students;
  raise exception 'anonymous select allowed';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role authenticated;
set local demo.subject='00000000-0000-4000-8000-000000000001';
do $$
declare
  sid uuid := gen_random_uuid();
  first_row jsonb;
  changed jsonb;
begin
  first_row := public.save_student_profile_v2(sid,null,'{"name":"Demo 01","student_group":"ADULTS","has_team_kimono":true}');
  if (select count(*) from public.students)<>1 then raise exception 'read failed'; end if;
  begin
    update public.students set name='Direct';
    raise exception 'direct write allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_student_profile_v2(sid,null,'{"birth_date":"2000-01-01"}');
    raise exception 'legacy input accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.save_student_profile_v2(sid,'2000-01-01','{"name":"Stale"}');
    raise exception 'stale version accepted';
  exception when sqlstate 'PT409' then null;
  end;
  changed := public.save_student_profile_v2(sid,(first_row->>'updated_at')::timestamptz,'{"belt_degrees":2}');
  if changed->>'has_team_kimono' is distinct from 'true' then raise exception 'omitted field lost'; end if;
  if exists(select from public.sync_changes where record_data ? 'name') then raise exception 'name in journal'; end if;
end $$;
set local demo.subject='00000000-0000-4000-8000-000000000002';
do $$ begin
  if exists(select from public.students) then raise exception 'inactive read'; end if;
  begin
    perform public.save_student_profile_v2(gen_random_uuid(),null,'{"name":"Demo 02","student_group":"ADULTS"}');
    raise exception 'inactive write';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
update public.teacher_profiles set is_active=false;
set local role authenticated;
set local demo.subject='00000000-0000-4000-8000-000000000001';
do $$ begin
  if exists(select from public.students) then raise exception 'revoked read'; end if;
end $$;
rollback;
