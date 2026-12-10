-- The owner's dashboard (/admin, ADR-0019): one row per real user per day they opened the app, a
-- per-day count of demo sign-ins that outlives the hourly demo cleanup, and one read-only function
-- that the server calls with the service key. Days are Israel days.

-- Daily visits ---------------------------------------------------------------------------------
create table public.daily_visits (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
alter table public.daily_visits enable row level security;
revoke all on public.daily_visits from anon, authenticated;
-- Nobody reads it directly; the RLS guard wants a policy on every table, so this one says no.
create policy daily_visits_none on public.daily_visits for select to authenticated using (false);

-- The day comes from the server's clock, so a user cannot write a visit for another day or person.
create function public.record_visit() returns void
  language sql security definer set search_path = '' as $$
  insert into public.daily_visits (user_id, day)
  select auth.uid(), (now() at time zone 'Asia/Jerusalem')::date
  where auth.uid() is not null
    and not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
  on conflict do nothing;
$$;
revoke execute on function public.record_visit() from public, anon;
grant execute on function public.record_visit() to authenticated;

-- Demo sign-ins per day ------------------------------------------------------------------------
-- Demo accounts are deleted after two hours, so they are counted here, apart from any user. Counted
-- on auth.users because the anonymous sign-in is a public Auth API that need not pass through the app.
create table public.demo_daily (
  day date primary key,
  entries int not null default 0
);
alter table public.demo_daily enable row level security;
revoke all on public.demo_daily from anon, authenticated;
create policy demo_daily_none on public.demo_daily for select to authenticated using (false);

create function public.count_demo_entry() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.is_anonymous then
    insert into public.demo_daily (day, entries)
    values ((now() at time zone 'Asia/Jerusalem')::date, 1)
    on conflict (day) do update set entries = public.demo_daily.entries + 1;
  end if;
  return new;
end;
$$;
revoke execute on function public.count_demo_entry() from public, anon, authenticated;

create trigger count_demo_entry
  after insert on auth.users
  for each row execute function public.count_demo_entry();

-- The numbers ----------------------------------------------------------------------------------
-- Real users only (demo accounts are anonymous). No names, emails or ids leave this function.
create function public.admin_stats() returns jsonb
  language sql stable security definer set search_path = '' as $$
  with
    d as (select (now() at time zone 'Asia/Jerusalem')::date as today),
    real_users as (select id, created_at, last_sign_in_at from auth.users where not is_anonymous),
    v as (select dv.* from public.daily_visits dv join real_users u on u.id = dv.user_id),
    days as (select generate_series((select today from d) - 29, (select today from d), interval '1 day')::date as day)
  select jsonb_build_object(
    'generated_at', now(),
    'tracking_since', (select min(day) from public.daily_visits),
    'today', jsonb_build_object(
      'active', (select count(*) from v, d where v.day = d.today),
      'active_yesterday', (select count(*) from v, d where v.day = d.today - 1),
      'active_7d', (select count(distinct user_id) from v, d where v.day > d.today - 7),
      'active_30d', (select count(distinct user_id) from v, d where v.day > d.today - 30)
    ),
    'users', jsonb_build_object(
      'total', (select count(*) from real_users),
      'new_7d', (select count(*) from real_users where created_at > now() - interval '7 days'),
      'new_30d', (select count(*) from real_users where created_at > now() - interval '30 days'),
      'last_sign_in_at', (select max(last_sign_in_at) from real_users)
    ),
    'demo', jsonb_build_object(
      'today', (select coalesce(sum(entries), 0) from public.demo_daily, d where day = d.today),
      'last_7d', (select coalesce(sum(entries), 0) from public.demo_daily, d where day > d.today - 7),
      'last_30d', (select coalesce(sum(entries), 0) from public.demo_daily, d where day > d.today - 30),
      'active_now', (select count(*) from auth.users where is_anonymous),
      'capacity', 5
    ),
    'usage', jsonb_build_object(
      'moodle', (select count(distinct s.user_id) from public.calendar_sources s join real_users u on u.id = s.user_id
                 where s.kind = 'moodle' and s.status <> 'disabled'),
      'yedion', (select count(distinct s.user_id) from public.calendar_sources s join real_users u on u.id = s.user_id
                 where s.kind = 'yedion' and s.status <> 'disabled'),
      'push_users', (select count(distinct p.user_id) from public.push_subscriptions p join real_users u on u.id = p.user_id
                     where p.expired_at is null),
      'push_sent_7d', (select count(*) from public.push_deliveries p join real_users u on u.id = p.user_id
                       where p.sent_at > now() - interval '7 days')
    ),
    'health', jsonb_build_object(
      'syncs_24h', (select count(*) from public.sync_runs where started_at > now() - interval '24 hours'),
      'success_24h', (select count(*) from public.sync_runs where started_at > now() - interval '24 hours' and outcome = 'success'),
      'errors_24h', (select count(*) from public.sync_runs where started_at > now() - interval '24 hours' and outcome = 'error'),
      'skipped_24h', (select count(*) from public.sync_runs where started_at > now() - interval '24 hours' and outcome = 'skipped_locked'),
      'top_error', (select error_code from public.sync_runs where started_at > now() - interval '24 hours' and outcome = 'error'
                    and error_code is not null group by error_code order by count(*) desc limit 1),
      'last_success_at', (select max(finished_at) from public.sync_runs where outcome = 'success'),
      'failing_sources', (select count(*) from public.calendar_sources
                          where status <> 'disabled' and (status = 'error' or consecutive_failures > 0))
    ),
    'series', (
      select jsonb_agg(jsonb_build_object(
        'day', days.day,
        'users', (select count(*) from v where v.day = days.day),
        'demo', coalesce((select entries from public.demo_daily dd where dd.day = days.day), 0)
      ) order by days.day)
      from days
    )
  );
$$;
revoke execute on function public.admin_stats() from public, anon, authenticated;
grant execute on function public.admin_stats() to service_role;
