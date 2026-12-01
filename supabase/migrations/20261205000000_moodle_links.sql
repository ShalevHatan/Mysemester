-- Moodle links: every Moodle assignment and every Moodle course carries a link into
-- Moodle, written by sync, so the student reaches it in one click.
--
-- What the Moodle iCal export gives (checked against Moodle 4.5 calendar/export_execute.php
-- and the fixture): UID = `<calendar event id>@moodle27.braude.ac.il`, CATEGORIES = the
-- course shortname ("<name> (<yyyy_t_f_code>)"), and no URL property and no course id.
-- So the mapper (src/ical/moodle.ts) derives:
--   assignments.moodle_url  the URL property when it is on the Moodle origin, else
--                           /calendar/view.php?view=day&time=<due>#event_<id> from the UID,
--                           else null
--   courses.moodle_url      /course/view.php?name=<shortname> (course/view.php looks a
--                           course up by shortname via `name`)
-- Manual items never get one. Both columns only ever hold https://moodle27.braude.ac.il
-- URLs: the mapper validates, the function drops anything else, and a check constraint
-- guards direct writes (courses are writable by their owner).

-- moodle_link: the input if it is a link the columns accept, else null -----------
create function public.moodle_link(p_url text) returns text
  language sql immutable set search_path = '' as $$
  select case when p_url ~ '^https://moodle27\.braude\.ac\.il(/[^[:space:][:cntrl:]]*)?$' then p_url end
$$;
revoke execute on function public.moodle_link(text) from public, anon;
grant execute on function public.moodle_link(text) to authenticated, service_role;

-- assignments.moodle_url ------------------------------------------------------
alter table public.assignments add column moodle_url text;
alter table public.assignments add constraint assignments_moodle_url_check
  check (moodle_url is null or (source = 'moodle' and public.moodle_link(moodle_url) is not null));

-- courses.moodle_url: same rule, for the column that existed unwritten -----------
alter table public.courses add constraint courses_moodle_url_check
  check (moodle_url is null or public.moodle_link(moodle_url) is not null);

-- apply_moodle_sync -------------------------------------------------------------
-- Same as stage 3, plus: each item may carry `url` and course.url (strings or null).
-- Items without them (older shapes) work as before and leave the links null; an
-- existing course link is never cleared by an item without one.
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
  insert into public.courses (user_id, code, raw_code, name, color, moodle_url)
  select distinct on (i->'course'->>'code')
    v_user, i->'course'->>'code', i->'course'->>'rawCode', i->'course'->>'name', i->'course'->>'color',
    public.moodle_link(i->'course'->>'url')
  from jsonb_array_elements(p_items) i
  order by i->'course'->>'code'
  on conflict (user_id, code) do update set
    name = excluded.name,
    raw_code = excluded.raw_code,
    moodle_url = coalesce(excluded.moodle_url, public.courses.moodle_url)
  where public.courses.name is distinct from excluded.name
     or public.courses.raw_code is distinct from excluded.raw_code
     or (excluded.moodle_url is not null and public.courses.moodle_url is distinct from excluded.moodle_url);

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
      (i->>'dueAt')::timestamptz as due_at, public.moodle_link(i->>'url') as url, c.id as course_id
    from jsonb_array_elements(p_items) i
    join public.courses c on c.user_id = v_user and c.code = i->'course'->>'code'
    order by i->>'sourceUid'
  ), ins as (
    insert into public.assignments
      (user_id, course_id, source, source_uid, kind, title, due_at, pre_connection, moodle_url)
    select v_user, i.course_id, 'moodle', i.uid, i.kind, i.title, i.due_at, i.due_at < v_connected, i.url
    from input i
    on conflict (user_id, source, source_uid) do nothing
    returning 1
  )
  select count(*) into v_added from ins;

  -- Existing assignments: only title, kind, due_at, course_id and moodle_url follow
  -- Moodle, plus the due-change trail and clearing missing_since. A link-only change
  -- is written but not counted as `updated` (the student sees nothing new). Rows inserted above
  -- already match and are filtered out by the WHERE.
  with input as (
    select distinct on (i->>'sourceUid')
      i->>'sourceUid' as uid, i->>'kind' as kind, i->>'title' as title,
      (i->>'dueAt')::timestamptz as due_at, public.moodle_link(i->>'url') as url, c.id as course_id
    from jsonb_array_elements(p_items) i
    join public.courses c on c.user_id = v_user and c.code = i->'course'->>'code'
    order by i->>'sourceUid'
  ), cur as (
    select a.id, i.uid, i.kind, i.title, i.due_at, i.course_id, i.url,
      a.due_at as old_due_at,
      (a.title, a.kind, a.due_at, a.course_id) is distinct from (i.title, i.kind, i.due_at, i.course_id) as changed
    from input i
    join public.assignments a
      on a.user_id = v_user and a.source = 'moodle' and a.source_uid = i.uid
    where (a.title, a.kind, a.due_at, a.course_id) is distinct from (i.title, i.kind, i.due_at, i.course_id)
       or a.moodle_url is distinct from i.url
       or a.missing_since is not null
  ), upd as (
    update public.assignments a set
      title = cur.title,
      kind = cur.kind,
      due_at = cur.due_at,
      course_id = cur.course_id,
      moodle_url = cur.url,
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
