-- Stage 3: per-kind host cap in claim_source_sync, and the two course-match RPCs.

-- claim_source_sync: the host cap now counts sources of the claimed source's own
-- kind (moodle syncs protect the Moodle host, yedion syncs the Yedion host).
-- A row takes a slot only when the system itself claimed it: a user cannot write
-- locked_until, so a junk row someone inserted never holds a slot.
create or replace function public.claim_source_sync(
  p_source_id uuid,
  p_min_interval interval default interval '0',
  p_host_cap int default 2
)
returns table (result text, user_id uuid, consecutive_failures int)
  language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  v_host text;
  v_kind text;
  v_src record;
  v_busy int;
begin
  select s.url_host, s.kind into v_host, v_kind from public.calendar_sources s where s.id = p_source_id;
  if v_host is null then
    return;
  end if;

  -- Serialise claims per host so two callers cannot both take the last slot.
  perform pg_advisory_xact_lock(hashtext(v_host));

  select s.user_id, s.status, s.locked_until, s.last_attempt_at, s.consecutive_failures
  into v_src
  from public.calendar_sources s
  where s.id = p_source_id
  for update;

  if v_src.status = 'disabled' then
    return query select 'disabled'::text, v_src.user_id, v_src.consecutive_failures;
    return;
  end if;
  if v_src.locked_until is not null
     and v_src.locked_until >= now()
     and v_src.locked_until <= now() + interval '5 minutes' then
    return query select 'locked'::text, v_src.user_id, v_src.consecutive_failures;
    return;
  end if;
  if p_min_interval > interval '0'
     and v_src.last_attempt_at is not null
     and v_src.last_attempt_at >= now() - p_min_interval then
    return query select 'cooldown'::text, v_src.user_id, v_src.consecutive_failures;
    return;
  end if;

  select count(*) into v_busy
  from public.calendar_sources s
  where s.url_host = v_host
    and s.kind = v_kind
    and s.id <> p_source_id
    and s.locked_until > now()
    and s.locked_until <= now() + interval '5 minutes';
  if v_busy >= p_host_cap then
    return query select 'host_busy'::text, v_src.user_id, v_src.consecutive_failures;
    return;
  end if;

  update public.calendar_sources s
  set locked_until = now() + interval '2 minutes'
  where s.id = p_source_id;
  return query select 'claimed'::text, v_src.user_id, v_src.consecutive_failures;
end;
$$;
-- create or replace keeps the existing grants; restated so this file stands alone.
revoke execute on function public.claim_source_sync(uuid, interval, int) from public, anon, authenticated;
grant execute on function public.claim_source_sync(uuid, interval, int) to service_role;

-- merge_courses: the student says p_from and p_into are the same course.
-- Everything that hangs off p_from moves to p_into, then p_from is deleted.
-- EVERY future table that references courses (practice sheets, allocations,
-- notes, activity, ...) must be moved here too, or the delete below cascades it
-- away. See ADR-0006.
create function public.merge_courses(p_from uuid, p_into uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_from record;
begin
  if p_from is null or p_into is null or p_from = p_into then
    raise exception 'invalid merge' using errcode = '42501';
  end if;

  -- Lock both rows so a concurrent merge or sync cannot interleave.
  select c.code, c.raw_code, c.moodle_url into v_from
  from public.courses c
  where c.id = p_from and c.user_id = v_uid
  for update;
  if not found then
    raise exception 'course not found' using errcode = '42501';
  end if;
  perform 1 from public.courses c where c.id = p_into and c.user_id = v_uid for update;
  if not found then
    raise exception 'course not found' using errcode = '42501';
  end if;

  update public.assignments set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.exams set course_id = p_into where user_id = v_uid and course_id = p_from;
  update public.class_sessions set course_id = p_into where user_id = v_uid and course_id = p_from;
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
revoke execute on function public.merge_courses(uuid, uuid) from public, anon;
grant execute on function public.merge_courses(uuid, uuid) to authenticated;

-- confirm_course_separate: the student says this course has no twin; its names
-- stop asking for a match.
create function public.confirm_course_separate(p_course_id uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not exists (
    select 1 from public.courses c where c.id = p_course_id and c.user_id = v_uid
  ) then
    raise exception 'course not found' using errcode = '42501';
  end if;

  update public.course_aliases set confirmed = true
  where user_id = v_uid and course_id = p_course_id and not confirmed;
end;
$$;
revoke execute on function public.confirm_course_separate(uuid) from public, anon;
grant execute on function public.confirm_course_separate(uuid) to authenticated;
