-- At most 5 demo (anonymous) accounts exist at a time, so demo visitors cannot fill the database
-- (security review M-1). It is checked here, on auth.users, because the anonymous sign-in is a public
-- Auth API that anyone with the publishable key can call without going through the app. Counting every
-- demo account, not only recent ones, fails closed: if the cleanup stops, the demo fills up instead of
-- the database.

create function public.demo_accounts_full() returns boolean
  language sql stable security definer set search_path = '' as $$
  select count(*) >= 5 from auth.users where is_anonymous;
$$;
revoke execute on function public.demo_accounts_full() from public, anon, authenticated;
grant execute on function public.demo_accounts_full() to service_role;

create function public.limit_demo_accounts() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.is_anonymous then
    -- Two sign-ins at the same moment would both count 4 and both pass; one waits for the other.
    perform pg_advisory_xact_lock(hashtext('public.limit_demo_accounts'));
    if public.demo_accounts_full() then
      raise exception 'demo accounts are full' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_demo_accounts() from public, anon, authenticated;

create trigger limit_demo_accounts
  before insert on auth.users
  for each row execute function public.limit_demo_accounts();
