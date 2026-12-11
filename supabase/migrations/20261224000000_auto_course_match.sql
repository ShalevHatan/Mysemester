-- Automatic course matching by words -------------------------------------------------------
-- A Yedion course whose name is not the same as its Moodle course's ("פיזיקה להנדסת תכנה ל'"
-- for "פיזיקה להנדסת תכנה") waited for the student. Now it is joined without asking when
-- every word of exactly one Moodle course's name is in it, and that Moodle course is the
-- match of no other waiting Yedion course and has no Yedion name yet. Anything less certain
-- still waits for the student.

-- The words of a course name, as course_name_key writes it: split on spaces, commas and
-- brackets. Mirrors courseWords in src/domain/course-name.ts.
create function public.course_words(p_name text) returns text[]
  language sql immutable strict parallel safe set search_path = '' as $$
  select coalesce(array_remove(regexp_split_to_array(public.course_name_key(p_name), '[\s,()]+'), ''), '{}')
$$;
revoke execute on function public.course_words(text) from public, anon;
grant execute on function public.course_words(text) to authenticated, service_role;

-- merge_courses for a given user, so the sync (no auth.uid()) can merge too ---------------
-- The body of merge_courses as in 20261220000000, with p_user in place of auth.uid().
create function public.merge_courses_for(p_user uuid, p_from uuid, p_into uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_from record;
  v_into_code text;
begin
  if p_user is null or p_from is null or p_into is null or p_from = p_into then
    raise exception 'invalid merge' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('course_match:' || p_user::text));

  select c.code, c.raw_code, c.moodle_url, c.name into v_from
  from public.courses c
  where c.id = p_from and c.user_id = p_user
  for update;
  if not found then
    raise exception 'course not found' using errcode = '42501';
  end if;
  select c.code into v_into_code from public.courses c where c.id = p_into and c.user_id = p_user for update;
  if not found then
    raise exception 'course not found' using errcode = '42501';
  end if;
  if v_from.code is not null and v_into_code is not null then
    raise exception 'both courses have a code' using errcode = '22023';
  end if;

  update public.assignments set course_id = p_into where user_id = p_user and course_id = p_from;
  update public.exams set course_id = p_into where user_id = p_user and course_id = p_from;
  update public.class_sessions set course_id = p_into where user_id = p_user and course_id = p_from;
  update public.practice_sheets set course_id = p_into where user_id = p_user and course_id = p_from;
  update public.study_allocations set course_id = p_into where user_id = p_user and course_id = p_from;
  update public.notes set course_id = p_into where user_id = p_user and course_id = p_from;
  update public.activity_log set course_id = p_into where user_id = p_user and course_id = p_from;
  delete from public.session_hides h
  where h.user_id = p_user and h.course_id = p_from and exists (
    select 1 from public.session_hides t
    where t.user_id = p_user and t.course_id = p_into
      and (t.session_type, t.weekday, t.start_time) = (h.session_type, h.weekday, h.start_time)
      and t.on_date is not distinct from h.on_date
  );
  update public.session_hides set course_id = p_into where user_id = p_user and course_id = p_from;
  update public.course_aliases set course_id = p_into, confirmed = true
  where user_id = p_user and course_id in (p_from, p_into);

  delete from public.courses where id = p_from and user_id = p_user;

  update public.courses c set
    code = case when c.code is null and v_from.code is not null then v_from.code else c.code end,
    raw_code = case when c.code is null and v_from.code is not null then v_from.raw_code else c.raw_code end,
    moodle_url = coalesce(c.moodle_url, v_from.moodle_url)
  where c.id = p_into and c.user_id = p_user;

  perform public.log_activity(p_user, p_into, 'courses_merged', v_from.name, '{}'::jsonb);
end;
$$;
revoke execute on function public.merge_courses_for(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_courses_for(uuid, uuid, uuid) to service_role;

-- The student's merge: the same checks and work, as the signed-in user.
create or replace function public.merge_courses(p_from uuid, p_into uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.merge_courses_for((select auth.uid()), p_from, p_into);
end;
$$;
revoke execute on function public.merge_courses(uuid, uuid) from public, anon;
grant execute on function public.merge_courses(uuid, uuid) to authenticated;

-- Join every waiting Yedion course that has one certain Moodle course ----------------------
-- Waiting: a code-less course with an unconfirmed Yedion alias. Its candidates: the user's
-- coded, unarchived courses with no Yedion alias whose name's words are all in the alias.
-- Joined only when it has one candidate and that candidate is no other waiting course's.
-- Returns how many were joined.
create function public.auto_match_user_courses(p_user uuid) returns int
  language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_joined int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('course_match:' || p_user::text));
  for r in
    with waiting as (
      select distinct a.course_id, a.raw_name
      from public.course_aliases a
      join public.courses c on c.id = a.course_id and c.user_id = a.user_id
      where a.user_id = p_user and a.source = 'yedion' and not a.confirmed and c.code is null
    ),
    pairs as (
      select distinct w.course_id as from_id, m.id as into_id
      from waiting w
      join public.courses m
        on m.user_id = p_user and m.code is not null and m.archived_at is null
       and cardinality(public.course_words(m.name)) > 0
       and public.course_words(m.name) <@ public.course_words(w.raw_name)
      where not exists (
        select 1 from public.course_aliases y
        where y.user_id = p_user and y.course_id = m.id and y.source = 'yedion'
      )
    )
    select p.from_id, p.into_id
    from pairs p
    where (select count(*) from pairs q where q.from_id = p.from_id) = 1
      and (select count(*) from pairs q where q.into_id = p.into_id) = 1
  loop
    perform public.merge_courses_for(p_user, r.from_id, r.into_id);
    v_joined := v_joined + 1;
  end loop;
  return v_joined;
end;
$$;
revoke execute on function public.auto_match_user_courses(uuid) from public, anon, authenticated;
grant execute on function public.auto_match_user_courses(uuid) to service_role;

-- After a sync: the same, for the source's owner.
create function public.auto_match_courses(p_source_id uuid) returns int
  language sql security definer set search_path = '' as $$
  select public.auto_match_user_courses(s.user_id) from public.calendar_sources s where s.id = p_source_id
$$;
revoke execute on function public.auto_match_courses(uuid) from public, anon, authenticated;
grant execute on function public.auto_match_courses(uuid) to service_role;

-- Students who have a waiting course now get the same, once.
select public.auto_match_user_courses(u.user_id)
from (select distinct user_id from public.course_aliases where source = 'yedion' and not confirmed) u;
