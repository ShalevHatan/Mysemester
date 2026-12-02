-- Stage 11: demo accounts (anonymous sign-ins) are deleted after 24 hours. Hourly, the database
-- asks the app to do it (same Vault pattern as trigger_sync; names: cron_demo_cleanup_url, cron_secret).
create function public.trigger_demo_cleanup() returns boolean
  language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'cron_demo_cleanup_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1;
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return false;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  return true;
end;
$$;
revoke execute on function public.trigger_demo_cleanup() from public, anon, authenticated, service_role;
select cron.schedule('demo-cleanup', '13 * * * *', 'select public.trigger_demo_cleanup()');
