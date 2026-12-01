-- Stage 4a (home): practice sheets, status-only assignment updates for the
-- student, and manual items through RPCs.

-- practice_sheets ---------------------------------------------------------------
create table public.practice_sheets (
  id uuid primary key default gen_random_uuid(),
  -- The insert grant leaves user_id out, so the owner always comes from the JWT.
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null,
  label text not null check (length(btrim(label)) between 1 and 120),
  sort int not null default 0,
  done_at timestamptz,
  available_from date not null default (now() at time zone 'Asia/Jerusalem')::date,
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, client_request_id),
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade
);
create index practice_sheets_user_course_idx on public.practice_sheets (user_id, course_id);

create trigger practice_sheets_set_updated_at before update on public.practice_sheets
  for each row execute function public.set_updated_at();

alter table public.practice_sheets enable row level security;

create policy practice_sheets_select_own on public.practice_sheets for select to authenticated
  using (user_id = (select auth.uid()));
create policy practice_sheets_insert_own on public.practice_sheets for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy practice_sheets_update_own on public.practice_sheets for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy practice_sheets_delete_own on public.practice_sheets for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.practice_sheets from anon, authenticated;
grant select, delete on public.practice_sheets to authenticated;
grant insert (course_id, label, sort, available_from, client_request_id) on public.practice_sheets to authenticated;
grant update (label, sort, done_at) on public.practice_sheets to authenticated;

-- assignments: the student writes status only ------------------------------------
-- Title, due date, source and the sync bookkeeping belong to the Moodle sync
-- (service_role, untouched here) or, for manual items, to the RPCs below.
revoke insert, update, delete, truncate, references, trigger on public.assignments from authenticated;
grant update (status) on public.assignments to authenticated;

-- done_at follows status. Only a status change moves it, so a sync update of
-- other columns never touches it. done -> not_relevant keeps the first stamp.
create function public.assignments_status_done_at() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.done_at = case
    when new.status in ('done', 'not_relevant') then coalesce(old.done_at, now())
    else null
  end;
  return new;
end;
$$;
create trigger assignments_status_done_at before update of status on public.assignments
  for each row when (old.status is distinct from new.status)
  execute function public.assignments_status_done_at();

-- On insert, done_at agrees with the status the row is born with (an explicit
-- done_at on a closed status is kept).
create function public.assignments_insert_done_at() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.done_at = case
    when new.status in ('done', 'not_relevant') then coalesce(new.done_at, now())
    else null
  end;
  return new;
end;
$$;
create trigger assignments_insert_done_at before insert on public.assignments
  for each row execute function public.assignments_insert_done_at();

revoke execute on function public.assignments_status_done_at() from public, anon, authenticated;
revoke execute on function public.assignments_insert_done_at() from public, anon, authenticated;

-- Manual items ------------------------------------------------------------------
create function public.create_manual_item(
  p_course_id uuid, p_kind text, p_title text, p_due_at timestamptz, p_client_request_id uuid
) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := btrim(p_title);
  v_id uuid;
begin
  if v_uid is null or not exists (
    select 1 from public.courses where id = p_course_id and user_id = v_uid
  ) then
    raise exception 'course not found' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('assignment', 'quiz_close') then
    raise exception 'invalid kind' using errcode = '22023';
  end if;
  if v_title is null or length(v_title) not between 1 and 200 then
    raise exception 'invalid title' using errcode = '22023';
  end if;
  if p_due_at is null then
    raise exception 'invalid due date' using errcode = '22023';
  end if;

  -- A repeated save (double click, retried request) returns the first row.
  if p_client_request_id is not null then
    select a.id into v_id from public.assignments a
    where a.user_id = v_uid and a.client_request_id = p_client_request_id;
    if found then
      return v_id;
    end if;
  end if;

  insert into public.assignments
    (user_id, course_id, source, source_uid, kind, title, due_at, is_manual_date, client_request_id)
  values
    (v_uid, p_course_id, 'manual', null, p_kind, v_title, p_due_at, true, p_client_request_id)
  on conflict (user_id, client_request_id) do nothing
  returning id into v_id;

  -- Lost a race with a concurrent call carrying the same client_request_id.
  if v_id is null then
    select a.id into v_id from public.assignments a
    where a.user_id = v_uid and a.client_request_id = p_client_request_id;
  end if;
  return v_id;
end;
$$;

create function public.update_manual_item(
  p_id uuid, p_course_id uuid, p_kind text, p_title text, p_due_at timestamptz
) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := btrim(p_title);
begin
  -- A Moodle item belongs to the sync: its title and date are not the student's.
  perform 1 from public.assignments
  where id = p_id and user_id = v_uid and source = 'manual'
  for update;
  if v_uid is null or not found then
    raise exception 'item not found' using errcode = '42501';
  end if;
  if not exists (select 1 from public.courses where id = p_course_id and user_id = v_uid) then
    raise exception 'course not found' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('assignment', 'quiz_close') then
    raise exception 'invalid kind' using errcode = '22023';
  end if;
  if v_title is null or length(v_title) not between 1 and 200 then
    raise exception 'invalid title' using errcode = '22023';
  end if;
  if p_due_at is null then
    raise exception 'invalid due date' using errcode = '22023';
  end if;

  update public.assignments set
    course_id = p_course_id,
    kind = p_kind,
    title = v_title,
    due_at = p_due_at
  where id = p_id and user_id = v_uid and source = 'manual';
end;
$$;

create function public.delete_manual_item(p_id uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  delete from public.assignments
  where id = p_id and user_id = v_uid and source = 'manual';
  if v_uid is null or not found then
    raise exception 'item not found' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.create_manual_item(uuid, text, text, timestamptz, uuid) from public, anon;
grant execute on function public.create_manual_item(uuid, text, text, timestamptz, uuid) to authenticated;
revoke execute on function public.update_manual_item(uuid, uuid, text, text, timestamptz) from public, anon;
grant execute on function public.update_manual_item(uuid, uuid, text, text, timestamptz) to authenticated;
revoke execute on function public.delete_manual_item(uuid) from public, anon;
grant execute on function public.delete_manual_item(uuid) to authenticated;

-- merge_courses: as in 20261203000400, and it moves practice sheets too ------------
create or replace function public.merge_courses(p_from uuid, p_into uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_from record;
  v_into_code text;
begin
  if p_from is null or p_into is null or p_from = p_into then
    raise exception 'invalid merge' using errcode = '42501';
  end if;

  -- The same per-user lock apply_moodle_sync and apply_yedion_sync take for course
  -- matching, before any row lock, so a merge never interleaves with a sync that is
  -- matching or adopting the same courses (and the lock order is always the same).
  perform pg_advisory_xact_lock(hashtext('course_match:' || v_uid::text));

  -- Lock both rows so a concurrent merge or sync cannot interleave.
  select c.code, c.raw_code, c.moodle_url into v_from
  from public.courses c
  where c.id = p_from and c.user_id = v_uid
  for update;
  if not found then
    raise exception 'course not found' using errcode = '42501';
  end if;
  select c.code into v_into_code from public.courses c where c.id = p_into and c.user_id = v_uid for update;
  if not found then
    raise exception 'course not found' using errcode = '42501';
  end if;
  if v_from.code is not null and v_into_code is not null then
    raise exception 'both courses have a code' using errcode = '22023';
  end if;

  update public.assignments set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.exams set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.class_sessions set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.practice_sheets set course_id = p_into where user_id = v_uid and course_id = p_from;
  -- The merge is the student's confirmation, for the moved names and the target's own.
  update public.course_aliases set course_id = p_into, confirmed = true
  where user_id = v_uid and course_id in (p_from, p_into);

  -- Delete first: unique (user_id, code) would refuse a second row with the code.
  delete from public.courses where id = p_from and user_id = v_uid;

  update public.courses c set
    code = case when c.code is null and v_from.code is not null then v_from.code else c.code end,
    raw_code = case when c.code is null and v_from.code is not null then v_from.raw_code else c.raw_code end,
    moodle_url = coalesce(c.moodle_url, v_from.moodle_url)
  where c.id = p_into and c.user_id = v_uid;
end;
$$;
-- create or replace keeps the existing grants; restated so this file stands alone.
revoke execute on function public.merge_courses(uuid, uuid) from public, anon;
grant execute on function public.merge_courses(uuid, uuid) to authenticated;
