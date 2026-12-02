-- Security review M-1: a demo (anonymous) session gets small row caps.
-- Anyone can open a demo without signing in, and the student caps (2,000 notes of 5,000
-- characters, and so on) let one demo session store 10 MB in four requests. A demo needs room
-- to try the app, not to keep a semester: 50 rows per table.
-- The session's own inserts are capped; the demo seed runs with the service role (no
-- is_anonymous claim) and is not, and neither is the count of synced items.
create or replace function public.enforce_row_cap() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_cap int := tg_argv[0]::int;
  v_count int;
begin
  if ((select auth.jwt()) ->> 'is_anonymous')::boolean is true then
    v_cap := least(v_cap, 50);
  end if;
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
