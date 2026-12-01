-- Stage 2: apply one Moodle export to a source, in one transaction.
--
-- p_items: [{ sourceUid, kind, title, dueAt, course: { code, rawCode, name, color } }]
-- Returns { added, updated, dueChanged, missingFlagged, skipped, seen }, where seen
-- is the number of input items (0 means the export was empty).
--
-- Only the sync columns are written. Student fields (status, done_at, weight,
-- est_remaining_minutes, target_date, notes) are never in a SET list here.
create function public.apply_moodle_sync(p_source_id uuid, p_items jsonb, p_skipped int)
returns jsonb
  language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid;
  v_connected timestamptz;
  v_added int := 0;
  v_updated int := 0;
  v_due_changed int := 0;
  v_missing int := 0;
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

-- Supabase grants execute on new public functions to anon/authenticated by
-- default, so revoking from public alone is not enough.
revoke execute on function public.apply_moodle_sync(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public.apply_moodle_sync(uuid, jsonb, int) to service_role;

-- Atomic per-source sync lock on the database clock, with server-side Moodle
-- throttling. Returns one row whose `result` says what happened:
--   claimed   the lock is ours for 2 minutes (user_id and consecutive_failures set)
--   locked    another run holds this source
--   cooldown  the last attempt is newer than p_min_interval (user-started syncs pass
--             2 minutes; cron passes 0, which skips the check)
--   host_busy p_host_cap moodle sources on the same host are already syncing
--   disabled  the user turned sync off; never claimed
-- and no row when the source does not exist. A lock more than 5 minutes ahead
-- cannot be ours (we take 2), so it is stale both here and in the host count.
create function public.claim_source_sync(
  p_source_id uuid,
  p_min_interval interval default interval '0',
  p_host_cap int default 2
)
returns table (result text, user_id uuid, consecutive_failures int)
  language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  v_host text;
  v_src record;
  v_busy int;
begin
  select s.url_host into v_host from public.calendar_sources s where s.id = p_source_id;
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

  -- The cap protects the Moodle host, so only moodle sources count. Rows of other
  -- kinds on the same host (any owner can create them) never take a slot.
  select count(*) into v_busy
  from public.calendar_sources s
  where s.url_host = v_host
    and s.kind = 'moodle'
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
revoke execute on function public.claim_source_sync(uuid, interval, int) from public, anon, authenticated;
grant execute on function public.claim_source_sync(uuid, interval, int) to service_role;
