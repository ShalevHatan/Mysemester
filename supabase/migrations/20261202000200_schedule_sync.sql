-- Stage 2: every 15 minutes the database asks the app to run the Moodle sync.
-- The URL and the bearer secret live in Vault (names: cron_sync_url, cron_secret),
-- never in this file. With an empty Vault (local dev, CI) the job does nothing.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

-- NOTE: pg_net's queue (net.http_request_queue) is owned by supabase_admin and
-- readable through PUBLIC grants. The migration role (postgres) is not the owner
-- and cannot revoke them, so this file does not try to.

create function public.trigger_sync() returns boolean
  language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'cron_sync_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'cron_secret' limit 1;

  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return false;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    -- A batch of syncs takes minutes; pg_net's default is 5 s. The route's
    -- maxDuration is 300 s, so wait just under it.
    timeout_milliseconds := 290000
  );
  return true;
end;
$$;

-- Supabase grants execute on new public functions to anon, authenticated and
-- service_role by default. Only the owner (postgres) and the cron job, which
-- runs as the job owner, may call this.
revoke execute on function public.trigger_sync() from public, anon, authenticated, service_role;

select cron.schedule('moodle-sync', '*/15 * * * *', 'select public.trigger_sync()');
