-- Fresh, empty, isolated PostgreSQL with Supabase-compatible auth only.
begin;
create schema if not exists private;
revoke all on schema private from public;

create table public.teacher_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) >= 2),
  role text not null default 'TEACHER' check (role in ('ADMIN', 'TEACHER')),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key,
  source_key text unique,
  name text not null check (length(trim(name)) >= 2),
  student_group text not null check (student_group in ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS')),
  birth_year integer,
  started_at date,
  last_graduated_at date,
  belt_color text check (
    belt_color is null or belt_color in (
      'WHITE', 'GREY', 'YELLOW', 'ORANGE', 'GREEN',
      'BLUE', 'PURPLE', 'BROWN', 'BLACK'
    )
  ),
  belt_degrees smallint not null default 0 check (belt_degrees between 0 and 4),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ARCHIVED')),
  archived_at timestamptz,
  archive_reason text,
  notes text,
  deleted_at timestamptz,
  created_by uuid references public.teacher_profiles(id) on delete set null,
  updated_by uuid references public.teacher_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index students_group_status_name_idx
  on public.students(student_group, status, name);

create table public.class_sessions (
  id uuid primary key,
  student_group text not null check (student_group in ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS')),
  starts_at timestamptz not null,
  title text not null check (length(trim(title)) >= 2),
  status text not null default 'OPEN'
    check (status in ('OPEN', 'COMPLETED', 'CANCELLED')),
  completed_at timestamptz,
  created_by uuid references public.teacher_profiles(id) on delete set null,
  updated_by uuid references public.teacher_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index class_sessions_starts_at_idx
  on public.class_sessions(starts_at desc);

create table public.extra_classes (
  id uuid primary key,
  student_group text not null check (student_group in ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS')),
  starts_at timestamptz not null,
  title text not null check (length(trim(title)) >= 2),
  created_by uuid references public.teacher_profiles(id) on delete set null,
  updated_by uuid references public.teacher_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index extra_classes_starts_at_idx
  on public.extra_classes(starts_at);

create table public.attendance (
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  status text not null default 'UNMARKED'
    check (status in ('UNMARKED', 'PRESENT', 'ABSENT', 'EXCUSED')),
  marked_at timestamptz,
  created_by uuid references public.teacher_profiles(id) on delete set null,
  updated_by uuid references public.teacher_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (session_id, student_id)
);

create index attendance_student_idx
  on public.attendance(student_id, session_id);

create table public.assessments (
  session_id uuid not null,
  student_id uuid not null,
  behaviour_score smallint check (behaviour_score between 1 and 5),
  technical_score smallint check (technical_score between 1 and 5),
  notes text,
  created_by uuid references public.teacher_profiles(id) on delete set null,
  updated_by uuid references public.teacher_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (session_id, student_id),
  foreign key (session_id, student_id)
    references public.attendance(session_id, student_id) on delete cascade,
  check (
    behaviour_score is not null
    or technical_score is not null
    or notes is not null
  )
);

-- Cursor global para os dispositivos descarregarem apenas alterações novas.
create table public.sync_changes (
  change_id bigint generated always as identity primary key,
  table_name text not null,
  record_key jsonb not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  record_data jsonb,
  actor_id uuid references public.teacher_profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);

create index sync_changes_changed_at_idx
  on public.sync_changes(changed_at, change_id);

-- Regista operações recebidas do mobile para permitir repetição segura.
create table public.sync_operations (
  operation_id uuid primary key,
  device_id uuid not null,
  actor_id uuid not null default auth.uid()
    references public.teacher_profiles(id) on delete restrict,
  applied_at timestamptz not null default now()
);

create index sync_operations_device_idx
  on public.sync_operations(device_id, applied_at desc);

create or replace function private.is_active_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.teacher_profiles
    where id = auth.uid() and is_active
  );
$$;

create or replace function private.create_teacher_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.teacher_profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 'Professor')
  );
  return new;
end;
$$;

create trigger create_teacher_profile_after_signup
after insert on auth.users
for each row execute function private.create_teacher_profile();

create or replace function private.set_row_audit_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := coalesce(new.created_at, now());
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.set_profile_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger teacher_profiles_set_updated_at
before update on public.teacher_profiles
for each row execute function private.set_profile_updated_at();

create trigger students_set_audit_fields
before insert or update on public.students
for each row execute function private.set_row_audit_fields();

create trigger class_sessions_set_audit_fields
before insert or update on public.class_sessions
for each row execute function private.set_row_audit_fields();

create trigger extra_classes_set_audit_fields
before insert or update on public.extra_classes
for each row execute function private.set_row_audit_fields();

create trigger attendance_set_audit_fields
before insert or update on public.attendance
for each row execute function private.set_row_audit_fields();

create trigger assessments_set_audit_fields
before insert or update on public.assessments
for each row execute function private.set_row_audit_fields();

create or replace function private.capture_sync_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  changed_record jsonb;
  changed_key jsonb;
begin
  changed_record := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;

  if tg_table_name = 'students' then
    changed_record := changed_record - 'name';
  end if;

  if tg_table_name in ('attendance', 'assessments') then
    changed_key := jsonb_build_object(
      'session_id', changed_record ->> 'session_id',
      'student_id', changed_record ->> 'student_id'
    );
  else
    changed_key := jsonb_build_object('id', changed_record ->> 'id');
  end if;

  insert into public.sync_changes (
    table_name,
    record_key,
    operation,
    record_data,
    actor_id
  ) values (
    tg_table_name,
    changed_key,
    tg_op,
    case when tg_op = 'DELETE' then null else changed_record end,
    auth.uid()
  );

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger students_capture_sync_change
after insert or update or delete on public.students
for each row execute function private.capture_sync_change();

create trigger class_sessions_capture_sync_change
after insert or update or delete on public.class_sessions
for each row execute function private.capture_sync_change();

create trigger extra_classes_capture_sync_change
after insert or update or delete on public.extra_classes
for each row execute function private.capture_sync_change();

create trigger attendance_capture_sync_change
after insert or update or delete on public.attendance
for each row execute function private.capture_sync_change();

create trigger assessments_capture_sync_change
after insert or update or delete on public.assessments
for each row execute function private.capture_sync_change();

alter table public.teacher_profiles enable row level security;
alter table public.students enable row level security;
alter table public.class_sessions enable row level security;
alter table public.extra_classes enable row level security;
alter table public.attendance enable row level security;
alter table public.assessments enable row level security;
alter table public.sync_changes enable row level security;
alter table public.sync_operations enable row level security;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

grant usage on schema public to authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_active_teacher() to authenticated;

grant select on public.teacher_profiles to authenticated;
grant select, insert, update on public.students to authenticated;
grant select, insert, update on public.class_sessions to authenticated;
grant select, insert, update on public.extra_classes to authenticated;
grant select, insert, update, delete on public.attendance to authenticated;
grant select, insert, update, delete on public.assessments to authenticated;
grant select on public.sync_changes to authenticated;
grant select, insert on public.sync_operations to authenticated;
grant usage, select on sequence public.sync_changes_change_id_seq to authenticated;

create policy teacher_profiles_read_by_teachers
on public.teacher_profiles for select to authenticated
using (private.is_active_teacher());

create policy students_managed_by_teachers
on public.students for all to authenticated
using (private.is_active_teacher())
with check (private.is_active_teacher());

create policy class_sessions_managed_by_teachers
on public.class_sessions for all to authenticated
using (private.is_active_teacher())
with check (private.is_active_teacher());

create policy extra_classes_managed_by_teachers
on public.extra_classes for all to authenticated
using (private.is_active_teacher())
with check (private.is_active_teacher());

create policy attendance_managed_by_teachers
on public.attendance for all to authenticated
using (private.is_active_teacher())
with check (private.is_active_teacher());

create policy assessments_managed_by_teachers
on public.assessments for all to authenticated
using (private.is_active_teacher())
with check (private.is_active_teacher());

create policy sync_changes_read_by_teachers
on public.sync_changes for select to authenticated
using (private.is_active_teacher());

create policy sync_operations_owned_by_teacher
on public.sync_operations for all to authenticated
using (private.is_active_teacher() and actor_id = auth.uid())
with check (private.is_active_teacher() and actor_id = auth.uid());

comment on table public.students is
  'Perfis desportivos sem contactos ou moradas; eliminações são lógicas.';
comment on table public.sync_changes is
  'Log técnico usado para sincronização incremental dos dispositivos.';

-- Consultas agregadas para calendário e dashboards web.
-- As funções usam as políticas RLS do utilizador autenticado.

create or replace function public.get_calendar_sessions(
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  id uuid,
  student_group text,
  starts_at timestamptz,
  title text,
  status text,
  completed_at timestamptz,
  total_students bigint,
  unmarked_count bigint,
  present_count bigint,
  absent_count bigint,
  excused_count bigint,
  behaviour_average numeric,
  technical_average numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    cs.id,
    cs.student_group,
    cs.starts_at,
    cs.title,
    cs.status,
    cs.completed_at,
    count(a.student_id) as total_students,
    count(*) filter (where a.status = 'UNMARKED') as unmarked_count,
    count(*) filter (where a.status = 'PRESENT') as present_count,
    count(*) filter (where a.status = 'ABSENT') as absent_count,
    count(*) filter (where a.status = 'EXCUSED') as excused_count,
    round(avg(ass.behaviour_score)::numeric, 2) as behaviour_average,
    round(avg(ass.technical_score)::numeric, 2) as technical_average
  from public.class_sessions cs
  left join public.attendance a on a.session_id = cs.id
  left join public.assessments ass
    on ass.session_id = a.session_id and ass.student_id = a.student_id
  where cs.starts_at >= p_from and cs.starts_at < p_to
  group by cs.id
  order by cs.starts_at;
$$;

create or replace function public.get_student_metrics(
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  student_id uuid,
  recorded_classes bigint,
  present_classes bigint,
  attendance_rate numeric,
  behaviour_average numeric,
  technical_average numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    s.id as student_id,
    count(a.session_id) filter (
      where cs.status = 'COMPLETED'
        and a.status in ('PRESENT', 'ABSENT', 'EXCUSED')
    ) as recorded_classes,
    count(a.session_id) filter (
      where cs.status = 'COMPLETED' and a.status = 'PRESENT'
    ) as present_classes,
    round(
      100.0 * count(a.session_id) filter (
        where cs.status = 'COMPLETED' and a.status = 'PRESENT'
      ) / nullif(count(a.session_id) filter (
        where cs.status = 'COMPLETED'
          and a.status in ('PRESENT', 'ABSENT', 'EXCUSED')
      ), 0),
      1
    ) as attendance_rate,
    round(avg(ass.behaviour_score) filter (
      where cs.status = 'COMPLETED' and a.status = 'PRESENT'
    )::numeric, 2) as behaviour_average,
    round(avg(ass.technical_score) filter (
      where cs.status = 'COMPLETED' and a.status = 'PRESENT'
    )::numeric, 2) as technical_average
  from public.students s
  left join public.attendance a on a.student_id = s.id
  left join public.class_sessions cs
    on cs.id = a.session_id and cs.starts_at >= p_from and cs.starts_at < p_to
  left join public.assessments ass
    on ass.session_id = a.session_id and ass.student_id = a.student_id
  where s.deleted_at is null
  group by s.id;
$$;

revoke all on function public.get_calendar_sessions(timestamptz, timestamptz) from public;
revoke all on function public.get_student_metrics(timestamptz, timestamptz) from public;
grant execute on function public.get_calendar_sessions(timestamptz, timestamptz) to authenticated;
grant execute on function public.get_student_metrics(timestamptz, timestamptz) to authenticated;

comment on function public.get_calendar_sessions(timestamptz, timestamptz) is
  'Resumo de aulas e chamadas num intervalo, para o calendário web.';
comment on function public.get_student_metrics(timestamptz, timestamptz) is
  'Assiduidade e médias de avaliação por aluno num intervalo.';

-- Sincronização operacional bidirecional, edição web e registo de segurança.

create table public.sync_devices (
  device_id uuid primary key,
  device_label text not null check (length(trim(device_label)) >= 2),
  platform text not null default 'ANDROID',
  app_version text,
  last_seen_at timestamptz not null default now(),
  last_sync_completed_at timestamptz,
  pending_count integer not null default 0 check (pending_count >= 0),
  created_by uuid references public.teacher_profiles(id) on delete set null,
  updated_by uuid references public.teacher_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.backup_events (
  id uuid primary key,
  backup_format text not null check (backup_format in ('CSV', 'JSON')),
  row_count integer not null check (row_count >= 0),
  created_by uuid references public.teacher_profiles(id) on delete set null,
  updated_by uuid references public.teacher_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.sync_devices enable row level security;
alter table public.backup_events enable row level security;

revoke all on public.sync_devices from anon;
revoke all on public.backup_events from anon;
grant select, insert, update on public.sync_devices to authenticated;
grant select, insert on public.backup_events to authenticated;

create policy sync_devices_managed_by_teachers
on public.sync_devices for all to authenticated
using (private.is_active_teacher())
with check (private.is_active_teacher());

create policy backup_events_managed_by_teachers
on public.backup_events for all to authenticated
using (private.is_active_teacher())
with check (private.is_active_teacher());

create trigger sync_devices_set_audit_fields
before insert or update on public.sync_devices
for each row execute function private.set_row_audit_fields();

create trigger backup_events_set_audit_fields
before insert or update on public.backup_events
for each row execute function private.set_row_audit_fields();

create or replace function public.manage_class_session(
  p_session_id uuid,
  p_student_group text,
  p_starts_at timestamptz,
  p_title text,
  p_status text
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_session_id uuid;
  v_present_count bigint;
  v_unmarked_count bigint;
  v_class_date date;
begin
  if p_student_group not in ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS') then
    raise exception 'Turma inválida.';
  end if;
  if p_status not in ('OPEN', 'COMPLETED', 'CANCELLED') then
    raise exception 'Estado de aula inválido.';
  end if;
  if length(trim(p_title)) < 2 then
    raise exception 'O título deve ter pelo menos dois caracteres.';
  end if;

  v_class_date := (p_starts_at at time zone 'Europe/Lisbon')::date;
  if p_student_group = 'KIDS' and v_class_date >= date '2026-10-07' then
    raise exception 'A partir de 7 de outubro escolhe Kids 1 ou Kids 2.';
  end if;
  if p_student_group in ('KIDS_1', 'KIDS_2') and v_class_date < date '2026-10-07' then
    raise exception 'Antes de 7 de outubro utiliza a turma Kids.';
  end if;

  v_session_id := p_session_id;
  if v_session_id is null then
    select id into v_session_id
    from public.class_sessions
    where student_group = p_student_group and starts_at = p_starts_at
    order by created_at
    limit 1;
  end if;

  if v_session_id is not null then
    if not exists (select 1 from public.class_sessions where id = v_session_id) then
      raise exception 'A aula indicada não existe.';
    end if;

    select count(*) into v_present_count
    from public.attendance
    where session_id = v_session_id and status = 'PRESENT';
    if p_status = 'CANCELLED' and v_present_count > 0 then
      raise exception 'Não é possível cancelar uma aula com alunos presentes.';
    end if;

    select count(*) into v_unmarked_count
    from public.attendance
    where session_id = v_session_id and status = 'UNMARKED';
    if p_status = 'COMPLETED' and v_unmarked_count > 0 then
      raise exception 'Marca todos os alunos antes de concluir a aula.';
    end if;

    update public.class_sessions
    set student_group = p_student_group,
        starts_at = p_starts_at,
        title = trim(p_title),
        status = p_status,
        completed_at = case when p_status = 'COMPLETED' then coalesce(completed_at, now()) else null end
    where id = v_session_id;
  else
    v_session_id := gen_random_uuid();
    insert into public.class_sessions (
      id, student_group, starts_at, title, status, completed_at
    ) values (
      v_session_id,
      p_student_group,
      p_starts_at,
      trim(p_title),
      p_status,
      case when p_status = 'COMPLETED' then now() else null end
    );
  end if;

  if p_status = 'OPEN' then
    insert into public.attendance (session_id, student_id, status)
    select v_session_id, s.id, 'UNMARKED'
    from public.students s
    where (
        s.student_group = p_student_group
        or (
          p_student_group = 'KIDS'
          and s.student_group in ('KIDS_1', 'KIDS_2')
        )
      )
      and s.status = 'ACTIVE'
      and s.deleted_at is null
    on conflict (session_id, student_id) do nothing;
  end if;

  return v_session_id;
end;
$$;

create or replace function public.save_session_roster_entry(
  p_session_id uuid,
  p_student_id uuid,
  p_status text,
  p_behaviour_score smallint,
  p_technical_score smallint,
  p_notes text
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_status not in ('UNMARKED', 'PRESENT', 'ABSENT', 'EXCUSED') then
    raise exception 'Estado de presença inválido.';
  end if;
  if p_behaviour_score is not null and p_behaviour_score not between 1 and 5 then
    raise exception 'A avaliação de comportamento deve estar entre 1 e 5.';
  end if;
  if p_technical_score is not null and p_technical_score not between 1 and 5 then
    raise exception 'A avaliação técnica deve estar entre 1 e 5.';
  end if;
  if exists (
    select 1 from public.class_sessions
    where id = p_session_id and status = 'CANCELLED'
  ) then
    raise exception 'Reativa a aula antes de editar a chamada.';
  end if;

  insert into public.attendance (session_id, student_id, status, marked_at)
  values (
    p_session_id,
    p_student_id,
    p_status,
    case when p_status = 'UNMARKED' then null else now() end
  )
  on conflict (session_id, student_id) do update set
    status = excluded.status,
    marked_at = excluded.marked_at;

  if p_status = 'PRESENT'
     and (p_behaviour_score is not null
       or p_technical_score is not null
       or nullif(trim(coalesce(p_notes, '')), '') is not null) then
    insert into public.assessments (
      session_id, student_id, behaviour_score, technical_score, notes
    ) values (
      p_session_id,
      p_student_id,
      p_behaviour_score,
      p_technical_score,
      nullif(trim(coalesce(p_notes, '')), '')
    )
    on conflict (session_id, student_id) do update set
      behaviour_score = excluded.behaviour_score,
      technical_score = excluded.technical_score,
      notes = excluded.notes;
  else
    delete from public.assessments
    where session_id = p_session_id and student_id = p_student_id;
  end if;
end;
$$;

create or replace function public.save_session_roster(
  p_session_id uuid,
  p_entries jsonb
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_entry jsonb;
  v_count integer := 0;
begin
  if jsonb_typeof(p_entries) <> 'array' then
    raise exception 'A chamada deve ser uma lista de alunos.';
  end if;
  for v_entry in select value from jsonb_array_elements(p_entries)
  loop
    perform public.save_session_roster_entry(
      p_session_id,
      (v_entry ->> 'student_id')::uuid,
      v_entry ->> 'status',
      nullif(v_entry ->> 'behaviour_score', '')::smallint,
      nullif(v_entry ->> 'technical_score', '')::smallint,
      v_entry ->> 'notes'
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.manage_class_session(uuid, text, timestamptz, text, text) from public;
revoke all on function public.save_session_roster_entry(uuid, uuid, text, smallint, smallint, text) from public;
revoke all on function public.save_session_roster(uuid, jsonb) from public;
grant execute on function public.manage_class_session(uuid, text, timestamptz, text, text) to authenticated;
grant execute on function public.save_session_roster_entry(uuid, uuid, text, smallint, smallint, text) to authenticated;
grant execute on function public.save_session_roster(uuid, jsonb) to authenticated;

comment on table public.sync_devices is
  'Último estado conhecido de cada instalação mobile autenticada.';
comment on table public.backup_events is
  'Histórico de exportações iniciadas pelo professor; os ficheiros permanecem no dispositivo.';



comment on constraint students_student_group_check on public.students is
  'Turmas atuais Kids 1, Kids 2 e Adultos; KIDS é reservado a histórico legado.';



comment on function public.manage_class_session(uuid, text, timestamptz, text, text) is
  'Gere aulas; mantém uma turma Kids antes de 2026-10-07 e Kids 1/Kids 2 a partir dessa data.';

alter table public.students add column if not exists
  birth_year_review_required boolean not null default false;

alter table public.students
  drop constraint if exists students_birth_year_range_check;
alter table public.students
  add constraint students_birth_year_range_check
  check (birth_year is null or birth_year between 1901 and 2100);

create or replace function private.validate_student_birth_year()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.birth_year is not null
     and new.birth_year > extract(year from current_date)::integer then
    raise exception 'O ano de nascimento não pode ser futuro.';
  end if;
  return new;
end;
$$;

drop trigger if exists students_validate_birth_year on public.students;
create trigger students_validate_birth_year
before insert or update of birth_year on public.students
for each row execute function private.validate_student_birth_year();

revoke execute on function private.validate_student_birth_year()
from public, anon, authenticated;

-- As novas entradas do diário de sincronização deixam de duplicar a data exata.
-- As entradas antigas não são apagadas nesta fase reversível.


revoke execute on function private.capture_sync_change()
from public, anon, authenticated;


revoke truncate, references, trigger on
  public.students, public.teacher_profiles, public.class_sessions,
  public.extra_classes, public.attendance, public.assessments,
  public.sync_changes, public.sync_operations, public.sync_devices,
  public.backup_events
from anon, authenticated;


revoke insert, update on public.students from public, anon, authenticated;
-- Additive profile information. Existing clients omit this field and preserve it.
alter table public.students add column has_team_kimono boolean not null default false;

create or replace function private.save_student_profile_v2(
  p_id uuid, p_expected_updated_at timestamptz, p_changes jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  previous public.students;
  next_row public.students;
begin
  if not private.is_active_teacher() then
    raise insufficient_privilege using message = 'Professor não autorizado.';
  end if;
  if p_id is null or jsonb_typeof(p_changes) is distinct from 'object'
     or p_changes = '{}'::jsonb
     or (p_changes - array[
       'source_key', 'name', 'student_group', 'birth_year', 'has_team_kimono',
       'started_at', 'last_graduated_at', 'belt_color', 'belt_degrees',
       'status', 'archived_at', 'archive_reason', 'notes', 'deleted_at'
     ]) <> '{}'::jsonb then
    raise invalid_parameter_value using message = 'Campos de perfil inválidos.';
  end if;

  select * into previous from public.students where id = p_id for update;
  if found then
    if previous.deleted_at is not null then
      raise sqlstate 'PT409' using message = 'Este perfil já foi removido.';
    end if;
    next_row := jsonb_populate_record(previous, p_changes);
    if next_row.source_key is distinct from previous.source_key then
      raise invalid_parameter_value using message = 'A origem do perfil é imutável.';
    end if;
    next_row.birth_year_review_required := next_row.birth_year is null;
    if to_jsonb(next_row) = to_jsonb(previous) then
      return to_jsonb(previous);
    end if;
    if previous.updated_at is distinct from p_expected_updated_at then
      raise sqlstate 'PT409' using message = 'O perfil mudou. Atualiza e revê as alterações.';
    end if;
    update public.students set
      name = next_row.name, student_group = next_row.student_group,
      birth_year = next_row.birth_year,
      birth_year_review_required = next_row.birth_year_review_required,
      has_team_kimono = next_row.has_team_kimono,
      started_at = next_row.started_at, last_graduated_at = next_row.last_graduated_at,
      belt_color = next_row.belt_color, belt_degrees = next_row.belt_degrees,
      status = next_row.status, archived_at = next_row.archived_at,
      archive_reason = next_row.archive_reason, notes = next_row.notes,
      deleted_at = next_row.deleted_at
    where id = p_id returning * into next_row;
  else
    if p_expected_updated_at is not null then
      raise sqlstate 'PT409' using message = 'O perfil já não está disponível.';
    end if;
    next_row := jsonb_populate_record(null::public.students, p_changes);
    insert into public.students (
      id, source_key, name, student_group, birth_year, birth_year_review_required,
      has_team_kimono, started_at, last_graduated_at, belt_color, belt_degrees, status,
      archived_at, archive_reason, notes, deleted_at
    ) values (
      p_id, next_row.source_key, next_row.name, next_row.student_group,
      next_row.birth_year, next_row.birth_year is null, coalesce(next_row.has_team_kimono, false),
      next_row.started_at, next_row.last_graduated_at, next_row.belt_color, coalesce(next_row.belt_degrees, 0),
      coalesce(next_row.status, 'ACTIVE'), next_row.archived_at,
      next_row.archive_reason, next_row.notes, next_row.deleted_at
    ) returning * into next_row;
  end if;
  return to_jsonb(next_row);
end;
$$;


create or replace function public.save_student_profile_v2(
  p_id uuid, p_expected_updated_at timestamptz, p_changes jsonb
) returns jsonb
language sql security invoker set search_path = ''
as $$
  select private.save_student_profile_v2(p_id, p_expected_updated_at, p_changes);
$$;

revoke execute on function private.save_student_profile_v2(uuid, timestamptz, jsonb) from public, anon;
revoke execute on function public.save_student_profile_v2(uuid, timestamptz, jsonb) from public, anon;
grant execute on function private.save_student_profile_v2(uuid, timestamptz, jsonb) to authenticated;
grant execute on function public.save_student_profile_v2(uuid, timestamptz, jsonb) to authenticated;

commit;