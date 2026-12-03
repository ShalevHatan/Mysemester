-- The Yedion export gives the same lectures and exams new UIDs from time to time.
-- apply_yedion_sync knew a row only by its UID, so each rotation inserted every event
-- again: future copies were cleaned up, but past sessions are never deleted and missing
-- exams are only flagged, so they piled up (three of each class per day in the calendar).
--
-- 1. apply_yedion_sync re-keys before it upserts: an event whose UID no row has yet takes
--    over the row of the same event (sessions: course, start, type; exams: course, kind,
--    moed, start) whose own UID is no longer in the calendar. The UID upsert, deletes and
--    flags then work as before, and a moved exam with a stable UID still updates its row.
-- 2. The copies already written are removed, keeping one row per event.

-- 2. Clean up --------------------------------------------------------------------------
-- Sessions: keep the newest row (it has the latest UID and fields). Nothing references
-- class_sessions or exams rows by id.
delete from public.class_sessions cs
using (
  select id, row_number() over (
    partition by user_id, course_id, starts_at, session_type
    order by created_at desc, id desc) as rn
  from public.class_sessions
) d
where cs.id = d.id and d.rn > 1;

-- Exams: keep the row that is not flagged missing, else the newest.
delete from public.exams ex
using (
  select id, row_number() over (
    partition by user_id, course_id, kind, moed, starts_at
    order by (missing_since is null) desc, created_at desc, id desc) as rn
  from public.exams
  where source = 'yedion'
) d
where ex.id = d.id and d.rn > 1;

-- 1. apply_yedion_sync -----------------------------------------------------------------
-- As in 20261203000300, plus the re-key steps 3a and 4a.
create or replace function public.apply_yedion_sync(p_source_id uuid, p_payload jsonb, p_skipped int)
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
  --    same name, else a coded course of the user whose own name has that key (a
  --    course from before course aliases existed), each recorded as a confirmed Yedion
  --    alias; else a new code-less course whose Yedion alias waits for the student
  --    (confirmed = false).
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

    select c.id into v_course
    from public.courses c
    where c.user_id = v_user and c.code is not null and public.course_name_key(c.name) = r.name_key
    order by c.created_at, c.id
    limit 1;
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

  -- 3a. Re-key sessions: a session under a UID no row has yet takes over the row with
  --     the same course, start and type whose UID left the calendar (newest row first).
  with input as (
    select distinct on (a.course_id, (s->>'startsAt')::timestamptz, coalesce(s->>'sessionType', 'unknown'))
      s->>'sourceUid' as uid, a.course_id,
      (s->>'startsAt')::timestamptz as starts_at,
      coalesce(s->>'sessionType', 'unknown') as session_type
    from jsonb_array_elements(p_payload->'sessions') s
    join public.course_aliases a
      on a.user_id = v_user and a.source = 'yedion' and a.name_key = s->'course'->>'nameKey'
    order by a.course_id, (s->>'startsAt')::timestamptz, coalesce(s->>'sessionType', 'unknown'), s->>'sourceUid'
  ), fresh as (
    select i.* from input i
    where not exists (
      select 1 from public.class_sessions cs where cs.user_id = v_user and cs.source_uid = i.uid
    )
  ), pick as (
    select distinct on (f.uid) f.uid, cs.id
    from fresh f
    join public.class_sessions cs
      on cs.user_id = v_user and cs.course_id = f.course_id
     and cs.starts_at = f.starts_at and cs.session_type = f.session_type
    where not exists (
      select 1 from jsonb_array_elements(p_payload->'sessions') s where s->>'sourceUid' = cs.source_uid
    )
    order by f.uid, cs.created_at desc, cs.id desc
  )
  update public.class_sessions cs set source_uid = p.uid
  from pick p
  where cs.id = p.id;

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

  -- 4a. Re-key exams the same way, by course, kind, moed and start. A live row is taken
  --     before a flagged one, then the newest.
  with input as (
    select distinct on (a.course_id, coalesce(e->>'kind', 'other'), (e->>'moed')::int, (e->>'startsAt')::timestamptz)
      e->>'sourceUid' as uid, a.course_id,
      coalesce(e->>'kind', 'other') as kind, (e->>'moed')::int as moed,
      (e->>'startsAt')::timestamptz as starts_at
    from jsonb_array_elements(p_payload->'exams') e
    join public.course_aliases a
      on a.user_id = v_user and a.source = 'yedion' and a.name_key = e->'course'->>'nameKey'
    order by a.course_id, coalesce(e->>'kind', 'other'), (e->>'moed')::int, (e->>'startsAt')::timestamptz, e->>'sourceUid'
  ), fresh as (
    select i.* from input i
    where not exists (
      select 1 from public.exams ex where ex.user_id = v_user and ex.source = 'yedion' and ex.source_uid = i.uid
    )
  ), pick as (
    select distinct on (f.uid) f.uid, ex.id
    from fresh f
    join public.exams ex
      on ex.user_id = v_user and ex.source = 'yedion' and ex.course_id = f.course_id
     and ex.kind = f.kind and ex.moed is not distinct from f.moed and ex.starts_at = f.starts_at
    where not exists (
      select 1 from jsonb_array_elements(p_payload->'exams') e where e->>'sourceUid' = ex.source_uid
    )
    order by f.uid, (ex.missing_since is null) desc, ex.created_at desc, ex.id desc
  )
  update public.exams ex set source_uid = p.uid
  from pick p
  where ex.id = p.id;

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
-- create or replace keeps the existing grants; restated so this file stands alone.
revoke execute on function public.apply_yedion_sync(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public.apply_yedion_sync(uuid, jsonb, int) to service_role;
