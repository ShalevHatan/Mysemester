-- The owner's dashboard (/admin, ADR-0019): the list of registered users. Real users only (demo
-- accounts are anonymous and have no name or email). Server-only, like admin_stats().
create function public.admin_users()
  returns table (name text, email text, created_at timestamptz, last_visit date, sources int)
  language sql stable security definer set search_path = '' as $$
  select coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
         u.email::text,
         u.created_at,
         (select max(v.day) from public.daily_visits v where v.user_id = u.id),
         (select count(*)::int from public.calendar_sources s where s.user_id = u.id and s.status <> 'disabled')
  from auth.users u
  where not u.is_anonymous
  order by 4 desc nulls last, u.created_at desc
  limit 200;
$$;
revoke execute on function public.admin_users() from public, anon, authenticated;
grant execute on function public.admin_users() to service_role;
