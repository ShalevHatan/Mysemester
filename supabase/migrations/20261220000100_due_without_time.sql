-- A manual item (a task or an assignment) can be due on a day, with no hour.
--
-- due_at stays an instant, because everything is computed from it (order, overdue, reminders,
-- reports): an item with no hour is stored at 23:59 of its Jerusalem day with due_has_time = false,
-- and only the way it is shown changes. Synced items always have an hour.

-- Written only through the manual item RPCs below (no column grant).
alter table public.assignments add column due_has_time boolean not null default true;

-- The RPCs gain an optional p_due_has_time. Callers that still send the older arguments keep
-- working, so the database can change before the application does.
drop function public.create_manual_item(uuid, text, text, timestamptz, uuid, text);
drop function public.update_manual_item(uuid, uuid, text, text, timestamptz, text);

create function public.create_manual_item(
  p_course_id uuid, p_kind text, p_title text, p_due_at timestamptz, p_client_request_id uuid,
  p_topic text default null, p_due_has_time boolean default true
) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := btrim(p_title);
  v_topic text := nullif(btrim(p_topic), '');
  v_id uuid;
begin
  if v_uid is null or not exists (
    select 1 from public.courses where id = p_course_id and user_id = v_uid
  ) then
    raise exception 'course not found' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('assignment', 'quiz_close', 'task') then
    raise exception 'invalid kind' using errcode = '22023';
  end if;
  if v_title is null or length(v_title) not between 1 and 200 then
    raise exception 'invalid title' using errcode = '22023';
  end if;
  if p_due_at is null then
    raise exception 'invalid due date' using errcode = '22023';
  end if;
  if length(v_topic) > 80 then
    raise exception 'invalid topic' using errcode = '22023';
  end if;

  -- A repeated save (double click, retried request) returns the first row.
  if p_client_request_id is not null then
    select a.id into v_id from public.assignments a
    where a.user_id = v_uid and a.client_request_id = p_client_request_id;
    if found then
      return v_id;
    end if;
  end if;

  insert into public.assignments
    (user_id, course_id, source, source_uid, kind, title, due_at, due_has_time, is_manual_date, client_request_id, topic)
  values
    (v_uid, p_course_id, 'manual', null, p_kind, v_title, p_due_at, coalesce(p_due_has_time, true), true,
     p_client_request_id, v_topic)
  on conflict (user_id, client_request_id) do nothing
  returning id into v_id;

  -- Lost a race with a concurrent call carrying the same client_request_id.
  if v_id is null then
    select a.id into v_id from public.assignments a
    where a.user_id = v_uid and a.client_request_id = p_client_request_id;
  end if;
  return v_id;
end;
$$;

create function public.update_manual_item(
  p_id uuid, p_course_id uuid, p_kind text, p_title text, p_due_at timestamptz,
  p_topic text default null, p_due_has_time boolean default true
) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := btrim(p_title);
  v_topic text := nullif(btrim(p_topic), '');
begin
  -- A Moodle item belongs to the sync: its title and date are not the student's.
  perform 1 from public.assignments
  where id = p_id and user_id = v_uid and source = 'manual'
  for update;
  if v_uid is null or not found then
    raise exception 'item not found' using errcode = '42501';
  end if;
  if not exists (select 1 from public.courses where id = p_course_id and user_id = v_uid) then
    raise exception 'course not found' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('assignment', 'quiz_close', 'task') then
    raise exception 'invalid kind' using errcode = '22023';
  end if;
  if v_title is null or length(v_title) not between 1 and 200 then
    raise exception 'invalid title' using errcode = '22023';
  end if;
  if p_due_at is null then
    raise exception 'invalid due date' using errcode = '22023';
  end if;
  if length(v_topic) > 80 then
    raise exception 'invalid topic' using errcode = '22023';
  end if;

  update public.assignments set
    course_id = p_course_id,
    kind = p_kind,
    title = v_title,
    due_at = p_due_at,
    due_has_time = coalesce(p_due_has_time, true),
    topic = v_topic
  where id = p_id and user_id = v_uid and source = 'manual';
end;
$$;

revoke execute on function public.create_manual_item(uuid, text, text, timestamptz, uuid, text, boolean) from public, anon;
grant execute on function public.create_manual_item(uuid, text, text, timestamptz, uuid, text, boolean) to authenticated;
revoke execute on function public.update_manual_item(uuid, uuid, text, text, timestamptz, text, boolean) from public, anon;
grant execute on function public.update_manual_item(uuid, uuid, text, text, timestamptz, text, boolean) to authenticated;
