-- Stage 8: notes per course, and an activity log written by triggers (design §6), so no code
-- path can forget to record an event. The actor is "user" when a signed-in student's request
-- caused it (auth.uid() is set, also inside the manual-item RPCs) and "sync" otherwise.

-- notes ----------------------------------------------------------------------------
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 5000),
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, client_request_id),
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade
);
create index notes_user_course_idx on public.notes (user_id, course_id, created_at desc);

create trigger notes_set_updated_at before update on public.notes
  for each row execute function public.set_updated_at();

alter table public.notes enable row level security;
create policy notes_select_own on public.notes for select to authenticated using (user_id = (select auth.uid()));
create policy notes_insert_own on public.notes for insert to authenticated with check (user_id = (select auth.uid()));
create policy notes_update_own on public.notes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notes_delete_own on public.notes for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.notes from anon, authenticated;
grant select, delete on public.notes to authenticated;
grant insert (course_id, body, client_request_id) on public.notes to authenticated;
grant update (body) on public.notes to authenticated;

-- activity_log -------------------------------------------------------------------------
create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_id uuid not null,
  kind text not null check (kind in (
    'item_added', 'due_changed', 'status_changed', 'item_removed',
    'sheet_added', 'sheet_closed', 'sheet_reopened', 'note_added', 'courses_merged'
  )),
  actor text not null check (actor in ('sync', 'user')),
  -- A snapshot of the subject's name, so the entry still reads after the row is gone.
  title text,
  -- Old and new values only (dates, statuses); never content beyond the title.
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade
);
create index activity_log_user_course_idx on public.activity_log (user_id, course_id, created_at desc);
create index activity_log_user_created_idx on public.activity_log (user_id, created_at desc);

alter table public.activity_log enable row level security;
create policy activity_log_select_own on public.activity_log for select to authenticated
  using (user_id = (select auth.uid()));
-- Read-only for the student: only the triggers below write it.
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;

-- log_activity: the one writer ---------------------------------------------------------
create function public.log_activity(
  p_user_id uuid, p_course_id uuid, p_kind text, p_title text, p_details jsonb
) returns void
  language sql security definer set search_path = '' as $$
  insert into public.activity_log (user_id, course_id, kind, actor, title, details)
  values (p_user_id, p_course_id, p_kind,
          case when (select auth.uid()) is null then 'sync' else 'user' end,
          p_title, coalesce(p_details, '{}'::jsonb));
$$;
revoke execute on function public.log_activity(uuid, uuid, text, text, jsonb) from public, anon, authenticated;

-- assignments -------------------------------------------------------------------------------
create function public.assignments_log_insert() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  -- Items due before connecting are the starting list, not news.
  if not new.pre_connection then
    perform public.log_activity(new.user_id, new.course_id, 'item_added', new.title,
      jsonb_build_object('due_at', new.due_at, 'source', new.source, 'kind', new.kind));
  end if;
  return null;
end;
$$;

create function public.assignments_log_update() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.due_at is distinct from old.due_at then
    perform public.log_activity(new.user_id, new.course_id, 'due_changed', new.title,
      jsonb_build_object('from', old.due_at, 'to', new.due_at));
  end if;
  if new.status is distinct from old.status then
    perform public.log_activity(new.user_id, new.course_id, 'status_changed', new.title,
      jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  if new.removed_at is not null and old.removed_at is null then
    perform public.log_activity(new.user_id, new.course_id, 'item_removed', new.title, '{}'::jsonb);
  end if;
  return null;
end;
$$;

create trigger assignments_log_insert after insert on public.assignments
  for each row execute function public.assignments_log_insert();
create trigger assignments_log_update after update of due_at, status, removed_at on public.assignments
  for each row execute function public.assignments_log_update();

-- practice_sheets ------------------------------------------------------------------------------
create function public.practice_sheets_log() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.user_id, new.course_id, 'sheet_added', new.label, '{}'::jsonb);
  elsif new.done_at is not null and old.done_at is null then
    perform public.log_activity(new.user_id, new.course_id, 'sheet_closed', new.label, '{}'::jsonb);
  elsif new.done_at is null and old.done_at is not null then
    perform public.log_activity(new.user_id, new.course_id, 'sheet_reopened', new.label, '{}'::jsonb);
  end if;
  return null;
end;
$$;
create trigger practice_sheets_log after insert or update of done_at on public.practice_sheets
  for each row execute function public.practice_sheets_log();

-- notes -------------------------------------------------------------------------------------------
create function public.notes_log() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  -- The title is the start of the note: enough to recognise it, nothing more.
  perform public.log_activity(new.user_id, new.course_id, 'note_added', left(btrim(new.body), 60), '{}'::jsonb);
  return null;
end;
$$;
create trigger notes_log after insert on public.notes
  for each row execute function public.notes_log();

revoke execute on function public.assignments_log_insert(), public.assignments_log_update(),
  public.practice_sheets_log(), public.notes_log() from public, anon, authenticated;

-- merge_courses: notes and the log follow the course, and the merge is logged -----------------------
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

  perform pg_advisory_xact_lock(hashtext('course_match:' || v_uid::text));

  select c.code, c.raw_code, c.moodle_url, c.name into v_from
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
  update public.study_allocations set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.notes set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.activity_log set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.course_aliases set course_id = p_into, confirmed = true
  where user_id = v_uid and course_id in (p_from, p_into);

  delete from public.courses where id = p_from and user_id = v_uid;

  update public.courses c set
    code = case when c.code is null and v_from.code is not null then v_from.code else c.code end,
    raw_code = case when c.code is null and v_from.code is not null then v_from.raw_code else c.raw_code end,
    moodle_url = coalesce(c.moodle_url, v_from.moodle_url)
  where c.id = p_into and c.user_id = v_uid;

  perform public.log_activity(v_uid, p_into, 'courses_merged', v_from.name, '{}'::jsonb);
end;
$$;
