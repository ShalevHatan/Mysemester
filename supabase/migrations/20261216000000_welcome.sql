-- First sign-in guide: a new student is sent to /welcome until they connect a source or choose
-- to skip. welcome_seen_at records the skip (or the end of the guide), so they are not sent back.
alter table public.profiles add column welcome_seen_at timestamptz;

-- profiles has no update policy; the student sets only this one stamp, through this function.
create function public.mark_welcome_seen() returns void
  language sql security definer set search_path = '' as $$
  update public.profiles set welcome_seen_at = coalesce(welcome_seen_at, now()) where id = (select auth.uid());
$$;
revoke execute on function public.mark_welcome_seen() from public, anon;
grant execute on function public.mark_welcome_seen() to authenticated;
