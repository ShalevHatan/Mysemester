-- The student removes Yedion class sessions from the calendar: one meeting, or a whole weekly
-- series (the same course, type, weekday and local start time).
--
-- class_sessions belongs to the sync: its rows are re-keyed, deleted and inserted again, and go
-- with their source. So a removal is a rule of the student's own, matched against the sessions
-- when the calendar is built (calendarWeek); it survives a re-sync, a UID rotation and a reconnect.

create table public.session_hides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null,
  session_type text not null check (session_type in ('lecture', 'tutorial', 'unknown')),
  -- Jerusalem weekday (0 = Sunday) and wall-clock start of the meetings.
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  -- null: every meeting of the series; a date: that meeting only.
  on_date date,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique nulls not distinct (user_id, course_id, session_type, weekday, start_time, on_date),
  check (on_date is null or extract(dow from on_date) = weekday),
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade
);
create index session_hides_user_course_idx on public.session_hides (user_id, course_id);

alter table public.session_hides enable row level security;
create policy session_hides_select_own on public.session_hides for select to authenticated
  using (user_id = (select auth.uid()));
create policy session_hides_insert_own on public.session_hides for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy session_hides_delete_own on public.session_hides for delete to authenticated
  using (user_id = (select auth.uid()));

-- A rule is added or taken back, never edited.
revoke all on public.session_hides from anon, authenticated;
grant select, delete on public.session_hides to authenticated;
grant insert (course_id, session_type, weekday, start_time, on_date) on public.session_hides to authenticated;

-- The same cap as the other calendar tables (20261211000000).
create trigger session_hides_row_cap before insert on public.session_hides
  for each row execute function public.enforce_row_cap('2000');

-- merge_courses also moves the removals --------------------------------------------------
-- As in 20261208000000, plus session_hides (a rule the target course already has is dropped).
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
  delete from public.session_hides h
  where h.user_id = v_uid and h.course_id = p_from and exists (
    select 1 from public.session_hides t
    where t.user_id = v_uid and t.course_id = p_into
      and (t.session_type, t.weekday, t.start_time) = (h.session_type, h.weekday, h.start_time)
      and t.on_date is not distinct from h.on_date
  );
  update public.session_hides set course_id = p_into where user_id = v_uid and course_id = p_from;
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
