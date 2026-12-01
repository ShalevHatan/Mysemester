-- Stage 3 final review: merge_courses takes the per-user course-matching lock.
-- As in 20261203000200 otherwise.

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
