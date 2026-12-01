-- Stage 3: apply one Yedion calendar to a source, in one transaction; Moodle
-- courses learn their names (aliases) and adopt a code-less Yedion twin; a merge
-- of two coded courses is refused.

-- apply_moodle_sync ------------------------------------------------------------
-- Same as stage 2, plus: each item may carry course.nameKey (normalized name).
--   * A code that is new for the user first looks for a code-less course with a
--     Yedion alias of the same name_key; that course adopts the code and raw_code
--     (an exact name match, so its Yedion alias becomes confirmed).
--   * Every item with a nameKey records a confirmed Moodle alias for its course.
-- Items without nameKey (the stage-2 shape) work as before, with no alias.
create or replace function public.apply_moodle_sync(p_source_id uuid, p_items jsonb, p_skipped int)
returns jsonb
  language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid;
  v_connected timestamptz;
  v_added int := 0;
  v_updated int := 0;
  v_due_changed int := 0;
  v_missing int := 0;
  r record;
  v_twin uuid;
begin
  -- The owner comes from the source row, never from the caller.
  select s.user_id, s.connected_at into v_user, v_connected
  from public.calendar_sources s
  where s.id = p_source_id and s.kind = 'moodle';
  if v_user is null then
    raise exception 'source not found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'p_items must be a json array' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where coalesce(i->>'sourceUid', '') = '' or coalesce(i->>'title', '') = ''
       or i->>'dueAt' is null or coalesce(i->'course'->>'code', '') = ''
       or coalesce(i->'course'->>'name', '') = ''
  ) then
    raise exception 'p_items has an item without sourceUid, title, dueAt or course' using errcode = '22023';
  end if;

  -- Course matching across sources is serialised per user (see apply_yedion_sync).
  perform pg_advisory_xact_lock(hashtext('course_match:' || v_user::text));

  -- A new code adopts the code-less Yedion course with the same name, if any.
  for r in
    select distinct on (i->'course'->>'code')
      i->'course'->>'code' as code, i->'course'->>'rawCode' as raw_code, i->'course'->>'nameKey' as name_key
    from jsonb_array_elements(p_items) i
    where coalesce(i->'course'->>'nameKey', '') <> ''
    order by i->'course'->>'code'
  loop
    continue when exists (select 1 from public.courses c where c.user_id = v_user and c.code = r.code);
    select c.id into v_twin
    from public.course_aliases a
    join public.courses c on c.user_id = a.user_id and c.id = a.course_id
    where a.user_id = v_user and a.source = 'yedion' and a.name_key = r.name_key and c.code is null
    for update of c;
    if found then
      update public.courses set code = r.code, raw_code = r.raw_code where id = v_twin;
      update public.course_aliases set confirmed = true
      where user_id = v_user and course_id = v_twin and source = 'yedion' and not confirmed;
    end if;
  end loop;

  -- Courses: upsert by (user_id, code). Only name and raw_code follow Moodle;
  -- color is chosen once, at creation.
  insert into public.courses (user_id, code, raw_code, name, color)
  select distinct on (i->'course'->>'code')
    v_user, i->'course'->>'code', i->'course'->>'rawCode', i->'course'->>'name', i->'course'->>'color'
  from jsonb_array_elements(p_items) i
  order by i->'course'->>'code'
  on conflict (user_id, code) do update set
    name = excluded.name,
    raw_code = excluded.raw_code
  where public.courses.name is distinct from excluded.name
     or public.courses.raw_code is distinct from excluded.raw_code;

  -- Every name Moodle uses for a course is a confirmed Moodle alias of it.
  insert into public.course_aliases (user_id, course_id, source, raw_name, name_key, confirmed)
  select distinct on (i->'course'->>'nameKey')
    v_user, c.id, 'moodle', i->'course'->>'name', i->'course'->>'nameKey', true
  from jsonb_array_elements(p_items) i
  join public.courses c on c.user_id = v_user and c.code = i->'course'->>'code'
  where coalesce(i->'course'->>'nameKey', '') <> ''
  order by i->'course'->>'nameKey', i->'course'->>'code'
  on conflict (user_id, source, name_key) do update set
    course_id = excluded.course_id,
    raw_name = excluded.raw_name,
    confirmed = true
  where (public.course_aliases.course_id, public.course_aliases.raw_name, public.course_aliases.confirmed)
     is distinct from (excluded.course_id, excluded.raw_name, true);

  -- New assignments.
  with input as (
    select distinct on (i->>'sourceUid')
      i->>'sourceUid' as uid, i->>'kind' as kind, i->>'title' as title,
      (i->>'dueAt')::timestamptz as due_at, c.id as course_id
    from jsonb_array_elements(p_items) i
    join public.courses c on c.user_id = v_user and c.code = i->'course'->>'code'
    order by i->>'sourceUid'
  ), ins as (
    insert into public.assignments
      (user_id, course_id, source, source_uid, kind, title, due_at, pre_connection)
    select v_user, i.course_id, 'moodle', i.uid, i.kind, i.title, i.due_at, i.due_at < v_connected
    from input i
    on conflict (user_id, source, source_uid) do nothing
    returning 1
  )
  select count(*) into v_added from ins;

  -- Existing assignments: only title, kind, due_at and course_id follow Moodle,
  -- plus the due-change trail and clearing missing_since. Rows inserted above
  -- already match and are filtered out by the WHERE.
  with input as (
    select distinct on (i->>'sourceUid')
      i->>'sourceUid' as uid, i->>'kind' as kind, i->>'title' as title,
      (i->>'dueAt')::timestamptz as due_at, c.id as course_id
    from jsonb_array_elements(p_items) i
    join public.courses c on c.user_id = v_user and c.code = i->'course'->>'code'
    order by i->>'sourceUid'
  ), cur as (
    select a.id, i.uid, i.kind, i.title, i.due_at, i.course_id,
      a.due_at as old_due_at,
      (a.title, a.kind, a.due_at, a.course_id) is distinct from (i.title, i.kind, i.due_at, i.course_id) as changed
    from input i
    join public.assignments a
      on a.user_id = v_user and a.source = 'moodle' and a.source_uid = i.uid
    where (a.title, a.kind, a.due_at, a.course_id) is distinct from (i.title, i.kind, i.due_at, i.course_id)
       or a.missing_since is not null
  ), upd as (
    update public.assignments a set
      title = cur.title,
      kind = cur.kind,
      due_at = cur.due_at,
      course_id = cur.course_id,
      previous_due_at = case when cur.old_due_at <> cur.due_at then cur.old_due_at else a.previous_due_at end,
      due_changed_at = case when cur.old_due_at <> cur.due_at then now() else a.due_changed_at end,
      missing_since = null
    from cur
    where a.id = cur.id
    returning cur.changed, cur.old_due_at <> cur.due_at as due_changed
  )
  select count(*) filter (where changed), count(*) filter (where due_changed)
  into v_updated, v_due_changed
  from upd;

  -- Gone from the export: flag future items, leave past ones, never delete.
  with flagged as (
    update public.assignments a set missing_since = now()
    where a.user_id = v_user
      and a.source = 'moodle'
      and a.due_at > now()
      and a.removed_at is null
      and a.missing_since is null
      and not exists (
        select 1 from jsonb_array_elements(p_items) i where i->>'sourceUid' = a.source_uid
      )
    returning 1
  )
  select count(*) into v_missing from flagged;

  return jsonb_build_object(
    'added', v_added,
    'updated', v_updated,
    'dueChanged', v_due_changed,
    'missingFlagged', v_missing,
    'skipped', coalesce(p_skipped, 0),
    'seen', jsonb_array_length(p_items)
  );
end;
$$;
-- create or replace keeps the existing grants; restated so this file stands alone.
revoke execute on function public.apply_moodle_sync(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public.apply_moodle_sync(uuid, jsonb, int) to service_role;

-- apply_yedion_sync --------------------------------------------------------------
-- p_payload: {
--   courses:  [{ nameKey, name, color }]          every nameKey used below, color from TS
--   sessions: [{ sourceUid, course: { nameKey }, startsAt, endsAt, sessionType, lecturer, room, cancelled }]
--   exams:    [{ sourceUid, course: { nameKey }, kind, moed, startsAt, endsAt, location, registered }]
--   markers:  [{ sourceUid, kind, title, startsAt, endsAt }]
--   terms:    [{ label, startsOn, endsOn }]
-- }
-- Returns { seen, sessions, exams, markers, terms, coursesCreated, coursesMatched,
-- examsMissingFlagged, sessionsDeleted, skipped }. seen = sessions + exams + markers in
-- the input; sessions, exams, markers and terms count rows added or changed, so an
-- identical second run returns 0 for everything but seen and skipped.
create function public.apply_yedion_sync(p_source_id uuid, p_payload jsonb, p_skipped int)
returns jsonb
  language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid;
  v_sessions int := 0;
  v_exams int := 0;
  v_markers int := 0;
  v_terms int := 0;
  v_created int := 0;
  v_matched int := 0;
  v_missing int := 0;
  v_deleted int := 0;
  r record;
  v_course uuid;
begin
  -- The owner comes from the source row, never from the caller.
  select s.user_id into v_user
  from public.calendar_sources s
  where s.id = p_source_id and s.kind = 'yedion';
  if v_user is null then
    raise exception 'source not found' using errcode = 'P0002';
  end if;

  -- Shape checks: nothing is written unless the whole payload is usable.
  if jsonb_typeof(p_payload) is distinct from 'object'
     or jsonb_typeof(p_payload->'courses') is distinct from 'array'
     or jsonb_typeof(p_payload->'sessions') is distinct from 'array'
     or jsonb_typeof(p_payload->'exams') is distinct from 'array'
     or jsonb_typeof(p_payload->'markers') is distinct from 'array'
     or jsonb_typeof(p_payload->'terms') is distinct from 'array' then
    raise exception 'p_payload must hold courses, sessions, exams, markers and terms arrays' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_payload->'courses') c
    where coalesce(c->>'nameKey', '') = '' or coalesce(c->>'name', '') = '' or coalesce(c->>'color', '') = ''
  ) then
    raise exception 'a course has no nameKey, name or color' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements((p_payload->'sessions') || (p_payload->'exams')) x
    where coalesce(x->>'sourceUid', '') = '' or x->>'startsAt' is null
       or not exists (
         select 1 from jsonb_array_elements(p_payload->'courses') c
         where c->>'nameKey' = x->'course'->>'nameKey'
       )
  ) then
    raise exception 'a session or exam has no sourceUid, startsAt or known course' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_payload->'markers') m
    where coalesce(m->>'sourceUid', '') = '' or m->>'startsAt' is null or m->>'endsAt' is null
       or coalesce(m->>'title', '') = ''
  ) or exists (
    select 1 from jsonb_array_elements(p_payload->'terms') t
    where coalesce(t->>'label', '') = '' or t->>'startsOn' is null or t->>'endsOn' is null
  ) then
    raise exception 'a marker or term is incomplete' using errcode = '22023';
  end if;

  -- Course matching across sources is serialised per user, so a Moodle sync that
  -- adopts a Yedion course and this one cannot both create the same course.
  perform pg_advisory_xact_lock(hashtext('course_match:' || v_user::text));

  -- 1. A course for every nameKey: own Yedion alias, else a Moodle alias with the
  --    same name (recorded as a confirmed Yedion alias), else a new code-less course
  --    whose Yedion alias waits for the student (confirmed = false).
  for r in
    select distinct on (c->>'nameKey') c->>'nameKey' as name_key, c->>'name' as name, c->>'color' as color
    from jsonb_array_elements(p_payload->'courses') c
    order by c->>'nameKey'
  loop
    perform 1 from public.course_aliases a
    where a.user_id = v_user and a.source = 'yedion' and a.name_key = r.name_key;
    continue when found;

    select a.course_id into v_course
    from public.course_aliases a
    where a.user_id = v_user and a.source = 'moodle' and a.name_key = r.name_key;
    if found then
      insert into public.course_aliases (user_id, course_id, source, raw_name, name_key, confirmed)
      values (v_user, v_course, 'yedion', r.name, r.name_key, true);
      v_matched := v_matched + 1;
      continue;
    end if;

    insert into public.courses (user_id, code, name, color)
    values (v_user, null, r.name, r.color)
    returning id into v_course;
    insert into public.course_aliases (user_id, course_id, source, raw_name, name_key, confirmed)
    values (v_user, v_course, 'yedion', r.name, r.name_key, false);
    v_created := v_created + 1;
  end loop;

  -- 2. Terms: upsert by (user_id, label, starts_on); ends_on follows the calendar.
  with ins as (
    insert into public.terms (user_id, label, starts_on, ends_on)
    select distinct on (t->>'label', (t->>'startsOn')::date)
      v_user, t->>'label', (t->>'startsOn')::date, (t->>'endsOn')::date
    from jsonb_array_elements(p_payload->'terms') t
    order by t->>'label', (t->>'startsOn')::date
    on conflict (user_id, label, starts_on) do update set ends_on = excluded.ends_on
    where public.terms.ends_on is distinct from excluded.ends_on
    returning 1
  )
  select count(*) into v_terms from ins;

  -- 3. Sessions: upsert by source_uid, linked to this source.
  with input as (
    select distinct on (s->>'sourceUid')
      s->>'sourceUid' as uid, a.course_id,
      (s->>'startsAt')::timestamptz as starts_at,
      coalesce((s->>'endsAt')::timestamptz, (s->>'startsAt')::timestamptz) as ends_at,
      coalesce(s->>'sessionType', 'unknown') as session_type,
      s->>'lecturer' as lecturer, s->>'room' as room,
      coalesce((s->>'cancelled')::boolean, false) as cancelled
    from jsonb_array_elements(p_payload->'sessions') s
    join public.course_aliases a
      on a.user_id = v_user and a.source = 'yedion' and a.name_key = s->'course'->>'nameKey'
    order by s->>'sourceUid'
  ), up as (
    insert into public.class_sessions as cs
      (user_id, source_id, source_uid, course_id, starts_at, ends_at, session_type, lecturer, room, cancelled)
    select v_user, p_source_id, i.uid, i.course_id, i.starts_at, i.ends_at, i.session_type, i.lecturer, i.room, i.cancelled
    from input i
    on conflict (user_id, source_uid) do update set
      source_id = excluded.source_id,
      course_id = excluded.course_id,
      starts_at = excluded.starts_at,
      ends_at = excluded.ends_at,
      session_type = excluded.session_type,
      lecturer = excluded.lecturer,
      room = excluded.room,
      cancelled = excluded.cancelled
    where (cs.source_id, cs.course_id, cs.starts_at, cs.ends_at, cs.session_type, cs.lecturer, cs.room, cs.cancelled)
      is distinct from
      (excluded.source_id, excluded.course_id, excluded.starts_at, excluded.ends_at,
       excluded.session_type, excluded.lecturer, excluded.room, excluded.cancelled)
    returning 1
  )
  select count(*) into v_sessions from up;

  -- A future session of this source that is gone is deleted; past ones stay.
  with del as (
    delete from public.class_sessions cs
    where cs.user_id = v_user
      and cs.source_id = p_source_id
      and cs.starts_at > now()
      and not exists (
        select 1 from jsonb_array_elements(p_payload->'sessions') s where s->>'sourceUid' = cs.source_uid
      )
    returning 1
  )
  select count(*) into v_deleted from del;

  -- 4. Exams: upsert by ('yedion', source_uid); a returning exam clears missing_since.
  with input as (
    select distinct on (e->>'sourceUid')
      e->>'sourceUid' as uid, a.course_id,
      coalesce(e->>'kind', 'other') as kind, (e->>'moed')::int as moed,
      (e->>'startsAt')::timestamptz as starts_at, (e->>'endsAt')::timestamptz as ends_at,
      e->>'location' as location, (e->>'registered')::boolean as registered
    from jsonb_array_elements(p_payload->'exams') e
    join public.course_aliases a
      on a.user_id = v_user and a.source = 'yedion' and a.name_key = e->'course'->>'nameKey'
    order by e->>'sourceUid'
  ), up as (
    insert into public.exams as ex
      (user_id, source, source_uid, course_id, kind, moed, starts_at, ends_at, location, registered)
    select v_user, 'yedion', i.uid, i.course_id, i.kind, i.moed, i.starts_at, i.ends_at, i.location, i.registered
    from input i
    on conflict (user_id, source, source_uid) do update set
      course_id = excluded.course_id,
      kind = excluded.kind,
      moed = excluded.moed,
      starts_at = excluded.starts_at,
      ends_at = excluded.ends_at,
      location = excluded.location,
      registered = excluded.registered,
      missing_since = null
    where (ex.course_id, ex.kind, ex.moed, ex.starts_at, ex.ends_at, ex.location, ex.registered)
      is distinct from
      (excluded.course_id, excluded.kind, excluded.moed, excluded.starts_at, excluded.ends_at,
       excluded.location, excluded.registered)
      or ex.missing_since is not null
    returning 1
  )
  select count(*) into v_exams from up;

  -- A future exam that is gone is flagged, never deleted; past ones are left alone.
  with flagged as (
    update public.exams ex set missing_since = now()
    where ex.user_id = v_user
      and ex.source = 'yedion'
      and ex.starts_at > now()
      and ex.missing_since is null
      and not exists (
        select 1 from jsonb_array_elements(p_payload->'exams') e where e->>'sourceUid' = ex.source_uid
      )
    returning 1
  )
  select count(*) into v_missing from flagged;

  -- 5. Markers: the user's markers all come from the Yedion; replace them as a whole.
  --    Counted as markers added or changed plus markers gone.
  with input as (
    select distinct on (m->>'sourceUid')
      m->>'sourceUid' as uid, m->>'kind' as kind, m->>'title' as title,
      (m->>'startsAt')::timestamptz as starts_at, (m->>'endsAt')::timestamptz as ends_at
    from jsonb_array_elements(p_payload->'markers') m
    order by m->>'sourceUid'
  )
  select
    (select count(*) from input i where not exists (
       select 1 from public.calendar_markers cm
       where cm.user_id = v_user
         and (cm.source_uid, cm.kind, cm.title, cm.starts_at, cm.ends_at)
           = (i.uid, i.kind, i.title, i.starts_at, i.ends_at)))
    + (select count(*) from public.calendar_markers cm
       where cm.user_id = v_user and not exists (select 1 from input i where i.uid = cm.source_uid))
  into v_markers;

  delete from public.calendar_markers where user_id = v_user;
  insert into public.calendar_markers (user_id, source_uid, kind, title, starts_at, ends_at)
  select distinct on (m->>'sourceUid')
    v_user, m->>'sourceUid', m->>'kind', m->>'title', (m->>'startsAt')::timestamptz, (m->>'endsAt')::timestamptz
  from jsonb_array_elements(p_payload->'markers') m
  order by m->>'sourceUid';

  -- 6. Each course belongs to the term holding most of its sessions, exams and
  --    assignments (by local date); ties go to the earlier term. A course with
  --    nothing inside any term has no term.
  with dated as (
    select cs.course_id, (cs.starts_at at time zone 'Asia/Jerusalem')::date as d
    from public.class_sessions cs where cs.user_id = v_user
    union all
    select ex.course_id, (ex.starts_at at time zone 'Asia/Jerusalem')::date
    from public.exams ex where ex.user_id = v_user
    union all
    select a.course_id, (a.due_at at time zone 'Asia/Jerusalem')::date
    from public.assignments a where a.user_id = v_user and a.removed_at is null
  ), votes as (
    select d.course_id, t.id as term_id, t.starts_on, count(*) as n
    from dated d
    join public.terms t on t.user_id = v_user and d.d between t.starts_on and t.ends_on
    group by d.course_id, t.id, t.starts_on
  ), best as (
    select distinct on (v.course_id) v.course_id, v.term_id
    from votes v
    order by v.course_id, v.n desc, v.starts_on, v.term_id
  ), target as (
    select c.id, b.term_id
    from public.courses c
    left join best b on b.course_id = c.id
    where c.user_id = v_user
  )
  update public.courses c set term_id = t.term_id
  from target t
  where c.id = t.id and c.term_id is distinct from t.term_id;

  return jsonb_build_object(
    'seen', jsonb_array_length(p_payload->'sessions') + jsonb_array_length(p_payload->'exams')
            + jsonb_array_length(p_payload->'markers'),
    'sessions', v_sessions,
    'exams', v_exams,
    'markers', v_markers,
    'terms', v_terms,
    'coursesCreated', v_created,
    'coursesMatched', v_matched,
    'examsMissingFlagged', v_missing,
    'sessionsDeleted', v_deleted,
    'skipped', coalesce(p_skipped, 0)
  );
end;
$$;
-- Supabase grants execute on new public functions to anon/authenticated by
-- default, so revoking from public alone is not enough.
revoke execute on function public.apply_yedion_sync(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public.apply_yedion_sync(uuid, jsonb, int) to service_role;

-- merge_courses ---------------------------------------------------------------------
-- Same as stage 3's first version, plus: two courses that both have a code are two
-- Moodle courses, and the next Moodle sync would split them again, so the merge is
-- refused (22023) before anything moves.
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
