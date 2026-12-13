-- Follow-ups of the 11 Dec 2026 security audit (private report, section 2).

-- 1. History tables get a ceiling -------------------------------------------------------------------
-- sync_runs, push_deliveries and daily_visits only grew. Once a month the old rows go:
--   sync_runs older than 90 days (the pages and the owner's dashboard read the last day or the latest run);
--   push_deliveries older than 180 days, unless the item is still open: an open overdue item keeps its
--     reminder, and dropping its delivery row would send it again;
--   daily_visits older than 400 days (the dashboard reads 30 days; a year and a bit keeps the trend).
create function public.prune_history() returns void
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.sync_runs where started_at < now() - interval '90 days';

  delete from public.push_deliveries d
  where d.sent_at < now() - interval '180 days'
    and not exists (
      select 1 from public.assignments a
      where a.id::text = split_part(d.delivery_key, ':', 2)
        and a.removed_at is null
        and a.status in ('not_started', 'in_progress')
    );

  delete from public.daily_visits where day < current_date - 400;
end;
$$;
revoke execute on function public.prune_history() from public, anon, authenticated, service_role;
select cron.schedule('prune-history', '41 3 1 * *', 'select public.prune_history()');

-- 2. Abandoned accounts are not synced forever ---------------------------------------------------------
-- The scheduled sync used to fetch from the college for every account, used or not. A source is now due
-- only while its owner visited in the last 60 days. Visits are counted since daily_visits began, so the
-- rule waits until that table holds 60 days; new accounts are always synced. A returning student's first
-- visit makes their sources due again.
create function public.due_sources(p_moodle_cutoff timestamptz, p_yedion_cutoff timestamptz, p_limit int)
returns setof uuid
  language sql stable security definer set search_path = '' as $$
  with tracking as (
    select coalesce(min(day), current_date) <= current_date - 60 as long_enough from public.daily_visits
  )
  select s.id
  from public.calendar_sources s
  join public.profiles p on p.id = s.user_id
  cross join tracking t
  where s.status <> 'disabled'
    and (
      (s.kind = 'moodle' and (s.last_attempt_at is null or s.last_attempt_at < p_moodle_cutoff))
      or (s.kind = 'yedion' and (s.last_attempt_at is null or s.last_attempt_at < p_yedion_cutoff))
    )
    and (
      not t.long_enough
      or p.created_at > now() - interval '60 days'
      or exists (select 1 from public.daily_visits v where v.user_id = s.user_id and v.day > current_date - 60)
    )
  -- A never-tried source waits behind the ones that are due (see due-sources.ts).
  order by s.last_attempt_at asc nulls last, s.id
  limit p_limit
$$;
revoke execute on function public.due_sources(timestamptz, timestamptz, int) from public, anon, authenticated;
grant execute on function public.due_sources(timestamptz, timestamptz, int) to service_role;

-- 3. Connecting sources has a per-user limit ------------------------------------------------------------
-- Each connect syncs at once, past the per-source cooldown (a reconnect, or a new row after a disconnect),
-- and the college allows 2 syncs at a time for everyone. At most 5 connects per user in 10 minutes;
-- onboarding needs 2. The times live on the profile because a disconnect deletes the source and its runs.
alter table public.profiles add column source_connects timestamptz[] not null default '{}';

create function public.note_source_connect() returns boolean
  language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_recent timestamptz[];
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select coalesce(array_agg(t order by t), '{}') into v_recent
  from public.profiles p, unnest(p.source_connects) t
  where p.id = v_user and t > now() - interval '10 minutes';
  if cardinality(v_recent) >= 5 then
    return false;
  end if;
  update public.profiles set source_connects = v_recent || now() where id = v_user;
  return true;
end;
$$;
revoke execute on function public.note_source_connect() from public, anon;
grant execute on function public.note_source_connect() to authenticated;

-- 4. Lecturer names are no longer kept -------------------------------------------------------------------
-- They arrived with every Yedion session and no screen shows them. The sync stops sending them (yedion.ts);
-- the column stays for the sync functions' signature, and what was stored is cleared.
update public.class_sessions set lecturer = null where lecturer is not null;
