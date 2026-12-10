-- The owner's dashboard (ADR-0019): visits are one per user per day, written only by record_visit();
-- demo sign-ins are counted and the count outlives the demo account; admin_stats() is server-only.
begin;
select plan(12);

delete from auth.users where is_anonymous;
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000a1', 'visit-a@example.test', false),
  ('00000000-0000-0000-0000-0000000000a2', 'visit-b@example.test', false);

-- privileges ------------------------------------------------------------------------------
select function_privs_are('public', 'record_visit', array[]::text[], 'anon', array[]::text[], 'anon cannot record a visit');
select function_privs_are('public', 'record_visit', array[]::text[], 'authenticated', array['EXECUTE'], 'a signed-in user can record a visit');
select is(has_function_privilege('authenticated', 'public.admin_stats()', 'execute')
  or has_function_privilege('anon', 'public.admin_stats()', 'execute'), false, 'only the server can read the stats');
select is(has_table_privilege('authenticated', 'public.daily_visits', 'select')
  or has_table_privilege('authenticated', 'public.demo_daily', 'select'), false, 'users cannot read visits or demo counts');

-- visits ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select public.record_visit();
select public.record_visit();
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated","is_anonymous":true}';
select public.record_visit();
reset role;

select is((select count(*)::int from public.daily_visits where user_id = '00000000-0000-0000-0000-0000000000a1'), 1,
  'two visits on the same day make one row');
select is((select day from public.daily_visits where user_id = '00000000-0000-0000-0000-0000000000a1'),
  (now() at time zone 'Asia/Jerusalem')::date, 'the day is today in Israel');
select is((select count(*)::int from public.daily_visits where user_id = '00000000-0000-0000-0000-0000000000a2'), 0,
  'an anonymous (demo) session records no visit');

-- demo count ------------------------------------------------------------------------------
delete from public.demo_daily;
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-0000000000d1', null, true);
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-0000000000d2', null, true);
select is((select entries from public.demo_daily where day = (now() at time zone 'Asia/Jerusalem')::date), 2,
  'each demo sign-in adds one to today');
delete from auth.users where is_anonymous;
select is((select entries from public.demo_daily where day = (now() at time zone 'Asia/Jerusalem')::date), 2,
  'the count stays after the demo accounts are deleted');

-- stats -----------------------------------------------------------------------------------
select is((public.admin_stats() -> 'today' ->> 'active')::int, 1, 'stats count today''s visitors');
select is(jsonb_array_length(public.admin_stats() -> 'series'), 30, 'the series has 30 days');

-- deletion --------------------------------------------------------------------------------
delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.daily_visits where user_id = '00000000-0000-0000-0000-0000000000a1'), 0,
  'deleting the account deletes its visits');

select * from finish();
rollback;
