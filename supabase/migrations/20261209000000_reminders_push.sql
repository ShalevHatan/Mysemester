-- Stage 9: reminders when the student falls behind, and Web Push for them (design §6, §7).
--   practice_sheets.target_date and assignments.target_date: an optional personal target.
--   reminder_states    a reminder snoozed until tomorrow (snooze_count makes a new delivery key).
--   reminder_settings  a reminder type turned off.
--   push_subscriptions one row per device; push_deliveries one row per (reminder instance, device).
-- Reminders themselves are computed (src/domain/reminders.ts), never stored.

-- personal targets ----------------------------------------------------------------------------
alter table public.practice_sheets add column target_date date;
grant update (target_date) on public.practice_sheets to authenticated;
grant update (target_date) on public.assignments to authenticated;

-- reminder_states -------------------------------------------------------------------------------
create table public.reminder_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reminder_key text not null check (length(reminder_key) between 1 and 200),
  snoozed_until timestamptz,
  snooze_count int not null default 0 check (snooze_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, reminder_key)
);
create trigger reminder_states_set_updated_at before update on public.reminder_states
  for each row execute function public.set_updated_at();
alter table public.reminder_states enable row level security;
create policy reminder_states_select_own on public.reminder_states for select to authenticated using (user_id = (select auth.uid()));
create policy reminder_states_insert_own on public.reminder_states for insert to authenticated with check (user_id = (select auth.uid()));
create policy reminder_states_update_own on public.reminder_states for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy reminder_states_delete_own on public.reminder_states for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.reminder_states from anon, authenticated;
grant select, delete on public.reminder_states to authenticated;
grant insert (reminder_key, snoozed_until, snooze_count) on public.reminder_states to authenticated;
grant update (snoozed_until, snooze_count) on public.reminder_states to authenticated;

-- reminder_settings --------------------------------------------------------------------------------
create table public.reminder_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reminder_type text not null check (reminder_type in ('overdue_open', 'target_passed')),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (user_id, reminder_type)
);
create trigger reminder_settings_set_updated_at before update on public.reminder_settings
  for each row execute function public.set_updated_at();
alter table public.reminder_settings enable row level security;
create policy reminder_settings_select_own on public.reminder_settings for select to authenticated using (user_id = (select auth.uid()));
create policy reminder_settings_insert_own on public.reminder_settings for insert to authenticated with check (user_id = (select auth.uid()));
create policy reminder_settings_update_own on public.reminder_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.reminder_settings from anon, authenticated;
grant select on public.reminder_settings to authenticated;
grant insert (reminder_type, enabled) on public.reminder_settings to authenticated;
grant update (enabled) on public.reminder_settings to authenticated;

-- push_subscriptions -------------------------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 2000),
  p256dh text not null check (length(p256dh) between 1 and 200),
  auth text not null check (length(auth) between 1 and 100),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  expired_at timestamptz,
  unique (user_id, id)
);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy push_subscriptions_insert_own on public.push_subscriptions for insert to authenticated with check (user_id = (select auth.uid()));
create policy push_subscriptions_delete_own on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon, authenticated;
-- The keys are only ever read by the server's delivery job (service_role).
grant select (id, endpoint, created_at, last_success_at, expired_at) on public.push_subscriptions to authenticated;
grant insert (endpoint, p256dh, auth) on public.push_subscriptions to authenticated;
grant delete on public.push_subscriptions to authenticated;

-- push_deliveries ------------------------------------------------------------------------------------
create table public.push_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  delivery_key text not null,
  subscription_id uuid not null,
  sent_at timestamptz not null default now(),
  unique (delivery_key, subscription_id),
  foreign key (user_id, subscription_id) references public.push_subscriptions (user_id, id) on delete cascade
);
alter table public.push_deliveries enable row level security;
create policy push_deliveries_select_own on public.push_deliveries for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.push_deliveries from anon, authenticated;
grant select on public.push_deliveries to authenticated;

-- every 15 minutes, ask the app to deliver reminders (same Vault pattern as trigger_sync) -------------
create function public.trigger_reminders() returns boolean
  language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'cron_reminders_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1;
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return false;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 290000
  );
  return true;
end;
$$;
revoke execute on function public.trigger_reminders() from public, anon, authenticated, service_role;
select cron.schedule('reminders', '7,22,37,52 * * * *', 'select public.trigger_reminders()');
