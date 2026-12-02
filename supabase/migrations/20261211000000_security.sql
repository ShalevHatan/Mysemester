-- Stage 12: security hardening (ADR-0015).
--   1. push_subscriptions: only the browsers' push services are storable (the delivery job POSTs
--      to the endpoint from the server), anonymous demo users cannot subscribe.
--   2. Least privilege: authenticated keeps only the table and column privileges the app uses.
--   3. Per-user row caps on every table the student inserts into.

-- 1. push endpoints --------------------------------------------------------------------------------
-- The same list as src/lib/push/endpoint.ts. Lower-case host, default port, no userinfo, a path.
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_host_check check (
  endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
);

drop policy push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()) and ((select auth.jwt()) ->> 'is_anonymous')::boolean is not true);

-- 2. least privilege ----------------------------------------------------------------------------------
-- profiles: rows come from the auth.users trigger and leave by its cascade.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

-- courses: created, renamed and merged by the sync and the definer functions; the student only
-- sets the course's Moodle link.
revoke all on public.courses from anon, authenticated;
grant select on public.courses to authenticated;
grant update (moodle_url) on public.courses to authenticated;

-- sync_runs: written by the sync (service_role); the student reads their own.
revoke all on public.sync_runs from anon, authenticated;
grant select on public.sync_runs to authenticated;

-- calendar_source_secrets: written only through put_source_secret() (definer), never read.
revoke all on public.calendar_source_secrets from anon, authenticated;

-- calendar_sources: TRUNCATE, REFERENCES and TRIGGER were left from the default privileges.
revoke truncate, references, trigger on public.calendar_sources from anon, authenticated;

-- 3. row caps -------------------------------------------------------------------------------------------
-- Counts the user's rows in the table before each insert. Definer: authenticated cannot select
-- user_id on every table. The per-user lock makes concurrent inserts count each other.
-- On assignments only manual items count; synced ones belong to the sync.
create function public.enforce_row_cap() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_cap int := tg_argv[0]::int;
  v_count int;
begin
  if tg_table_name = 'assignments' then
    if new.source <> 'manual' then
      return new;
    end if;
    perform pg_advisory_xact_lock(hashtextextended('row_cap:assignments:' || new.user_id::text, 0));
    select count(*) into v_count from public.assignments where user_id = new.user_id and source = 'manual';
  else
    perform pg_advisory_xact_lock(hashtextextended('row_cap:' || tg_table_name || ':' || new.user_id::text, 0));
    execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into v_count using new.user_id;
  end if;
  if v_count >= v_cap then
    raise exception 'row cap reached' using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_row_cap() from public, anon, authenticated, service_role;

create trigger push_subscriptions_row_cap before insert on public.push_subscriptions
  for each row execute function public.enforce_row_cap('10');
create trigger calendar_sources_row_cap before insert on public.calendar_sources
  for each row execute function public.enforce_row_cap('10');
create trigger practice_sheets_row_cap before insert on public.practice_sheets
  for each row execute function public.enforce_row_cap('500');
create trigger assignments_row_cap before insert on public.assignments
  for each row execute function public.enforce_row_cap('500');
create trigger unavailable_blocks_row_cap before insert on public.unavailable_blocks
  for each row execute function public.enforce_row_cap('500');
create trigger notes_row_cap before insert on public.notes
  for each row execute function public.enforce_row_cap('2000');
create trigger study_allocations_row_cap before insert on public.study_allocations
  for each row execute function public.enforce_row_cap('2000');
create trigger unavailable_exceptions_row_cap before insert on public.unavailable_exceptions
  for each row execute function public.enforce_row_cap('2000');
create trigger reminder_states_row_cap before insert on public.reminder_states
  for each row execute function public.enforce_row_cap('2000');
