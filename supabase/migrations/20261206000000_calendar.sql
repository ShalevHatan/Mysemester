-- Stage 5: weekly planning and availability.
--   study_allocations       the student plans time for one target (a course, an assignment or a
--                           practice sheet) on a Jerusalem day: a duration, and optionally a start.
--   unavailable_blocks      personal busy time ("עבודה"), once or weekly until a chosen date.
--   unavailable_exceptions  one occurrence of a weekly block moved or cancelled.
-- Local days and wall-clock times are stored as date/time (design §5): "the same local time
-- across a DST change" is then the stored value itself.

-- study_allocations ---------------------------------------------------------------
create table public.study_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid,
  assignment_id uuid,
  practice_sheet_id uuid,
  day date not null,
  duration_minutes int not null check (duration_minutes > 0 and duration_minutes <= 24 * 60),
  start_time time,
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, client_request_id),
  -- Exactly one target.
  check (num_nonnulls(course_id, assignment_id, practice_sheet_id) = 1),
  -- A timed session stays within its day (no session crosses midnight in v1).
  check (start_time is null or start_time + make_interval(mins => duration_minutes) > start_time
         or start_time + make_interval(mins => duration_minutes) = time '00:00'),
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade,
  foreign key (user_id, assignment_id) references public.assignments (user_id, id) on delete cascade,
  foreign key (user_id, practice_sheet_id) references public.practice_sheets (user_id, id) on delete cascade
);
create index study_allocations_user_day_idx on public.study_allocations (user_id, day);

create trigger study_allocations_set_updated_at before update on public.study_allocations
  for each row execute function public.set_updated_at();

alter table public.study_allocations enable row level security;
create policy study_allocations_select_own on public.study_allocations for select to authenticated
  using (user_id = (select auth.uid()));
create policy study_allocations_insert_own on public.study_allocations for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy study_allocations_update_own on public.study_allocations for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy study_allocations_delete_own on public.study_allocations for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.study_allocations from anon, authenticated;
grant select, delete on public.study_allocations to authenticated;
grant insert (course_id, assignment_id, practice_sheet_id, day, duration_minutes, start_time, client_request_id)
  on public.study_allocations to authenticated;
-- Moving or resizing a session; the target is fixed once chosen.
grant update (day, duration_minutes, start_time) on public.study_allocations to authenticated;

-- unavailable_blocks ----------------------------------------------------------------
create table public.unavailable_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null default 'תפוס' check (length(btrim(title)) between 1 and 80),
  start_date date not null,
  start_time time not null,
  end_time time not null,
  repeats_weekly boolean not null default false,
  repeat_until date,
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, client_request_id),
  -- v1: a block never crosses midnight.
  check (end_time > start_time),
  check (repeat_until is null or (repeats_weekly and repeat_until >= start_date))
);
create index unavailable_blocks_user_idx on public.unavailable_blocks (user_id, start_date);

create trigger unavailable_blocks_set_updated_at before update on public.unavailable_blocks
  for each row execute function public.set_updated_at();

alter table public.unavailable_blocks enable row level security;
create policy unavailable_blocks_select_own on public.unavailable_blocks for select to authenticated
  using (user_id = (select auth.uid()));
create policy unavailable_blocks_insert_own on public.unavailable_blocks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy unavailable_blocks_update_own on public.unavailable_blocks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy unavailable_blocks_delete_own on public.unavailable_blocks for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.unavailable_blocks from anon, authenticated;
grant select, delete on public.unavailable_blocks to authenticated;
grant insert (title, start_date, start_time, end_time, repeats_weekly, repeat_until, client_request_id)
  on public.unavailable_blocks to authenticated;
grant update (title, start_date, start_time, end_time, repeats_weekly, repeat_until)
  on public.unavailable_blocks to authenticated;

-- unavailable_exceptions --------------------------------------------------------------
create table public.unavailable_exceptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  block_id uuid not null,
  original_date date not null,
  cancelled boolean not null default false,
  new_date date,
  new_start_time time,
  new_end_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (block_id, original_date),
  -- Cancelled, or moved to a full new slot.
  check (cancelled or (new_date is not null and new_start_time is not null and new_end_time is not null
                       and new_end_time > new_start_time)),
  foreign key (user_id, block_id) references public.unavailable_blocks (user_id, id) on delete cascade
);

create trigger unavailable_exceptions_set_updated_at before update on public.unavailable_exceptions
  for each row execute function public.set_updated_at();

alter table public.unavailable_exceptions enable row level security;
create policy unavailable_exceptions_select_own on public.unavailable_exceptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy unavailable_exceptions_insert_own on public.unavailable_exceptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy unavailable_exceptions_update_own on public.unavailable_exceptions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy unavailable_exceptions_delete_own on public.unavailable_exceptions for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.unavailable_exceptions from anon, authenticated;
grant select, delete on public.unavailable_exceptions to authenticated;
grant insert (block_id, original_date, cancelled, new_date, new_start_time, new_end_time)
  on public.unavailable_exceptions to authenticated;
grant update (cancelled, new_date, new_start_time, new_end_time) on public.unavailable_exceptions to authenticated;

-- merge_courses also moves planned time ------------------------------------------------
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
  update public.study_allocations set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.course_aliases set course_id = p_into, confirmed = true
  where user_id = v_uid and course_id in (p_from, p_into);

  delete from public.courses where id = p_from and user_id = v_uid;

  update public.courses c set
    code = case when c.code is null and v_from.code is not null then v_from.code else c.code end,
    raw_code = case when c.code is null and v_from.code is not null then v_from.raw_code else c.raw_code end,
    moodle_url = coalesce(c.moodle_url, v_from.moodle_url)
  where c.id = p_into and c.user_id = v_uid;
end;
$$;
