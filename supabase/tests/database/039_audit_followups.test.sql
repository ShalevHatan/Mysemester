-- Audit follow-ups: history tables are pruned, abandoned accounts are not synced, and connecting sources
-- has a per-user limit.
begin;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'קורס', '#2563eb');
insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il'),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'moodle', 'moodle27.braude.ac.il');

-- 1. prune_history -----------------------------------------------------------------------------------
insert into public.sync_runs (user_id, source_id, started_at, outcome) values
  ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', now() - interval '100 days', 'success'),
  ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', now() - interval '1 day', 'success');
insert into public.assignments (id, user_id, course_id, source, kind, title, due_at, status) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'task', 'open', now() - interval '200 days', 'not_started'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'task', 'done', now() - interval '200 days', 'done');
insert into public.push_subscriptions (id, user_id, endpoint, p256dh, auth) values
  ('d0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'https://fcm.googleapis.com/fcm/send/x', 'k', 'a');
insert into public.push_deliveries (user_id, delivery_key, subscription_id, sent_at) values
  ('00000000-0000-0000-0000-00000000000a', 'overdue_open:a0000000-0000-0000-0000-000000000001:2026-01-01:0', 'd0000000-0000-0000-0000-00000000000a', now() - interval '200 days'),
  ('00000000-0000-0000-0000-00000000000a', 'overdue_open:a0000000-0000-0000-0000-000000000002:2026-01-01:0', 'd0000000-0000-0000-0000-00000000000a', now() - interval '200 days'),
  ('00000000-0000-0000-0000-00000000000a', 'due_tomorrow:a0000000-0000-0000-0000-000000000002:2026-01-01:0', 'd0000000-0000-0000-0000-00000000000a', now() - interval '1 day');
insert into public.daily_visits (user_id, day) values
  ('00000000-0000-0000-0000-00000000000a', current_date - 500),
  ('00000000-0000-0000-0000-00000000000a', current_date - 10);

select public.prune_history();
select is((select count(*)::int from public.sync_runs where user_id = '00000000-0000-0000-0000-00000000000a'), 1, 'sync runs older than 90 days are pruned');
select is((select count(*)::int from public.push_deliveries where delivery_key like 'overdue_open:a0000000-0000-0000-0000-000000000001%'), 1,
  'the delivery of a still-open item is kept, so its reminder is not sent again');
select is((select count(*)::int from public.push_deliveries where delivery_key like 'overdue_open:a0000000-0000-0000-0000-000000000002%'), 0,
  'an old delivery of a closed item is pruned');
select is((select count(*)::int from public.push_deliveries where delivery_key like 'due_tomorrow:%'), 1, 'a recent delivery is kept');
select is((select count(*)::int from public.daily_visits where user_id = '00000000-0000-0000-0000-00000000000a'), 1, 'visits older than 400 days are pruned');
select ok(exists (select 1 from cron.job where jobname = 'prune-history'), 'the pruning runs once a month');

-- 2. due_sources skips abandoned accounts -------------------------------------------------------------
-- Tracking began long ago (a visit 70 days back by B); both accounts are older than 60 days.
update public.profiles set created_at = now() - interval '200 days';
insert into public.daily_visits (user_id, day) values ('00000000-0000-0000-0000-00000000000b', current_date - 70);
select is(
  (select array_agg(x) from public.due_sources(now(), now(), 20) x),
  array['50000000-0000-0000-0000-00000000000a'::uuid],
  'only the account opened in the last 60 days is synced');
insert into public.daily_visits (user_id, day) values ('00000000-0000-0000-0000-00000000000b', current_date);
select is((select count(*)::int from public.due_sources(now(), now(), 20)), 2, 'a returning student is synced again');
update public.profiles set created_at = now() where id = '00000000-0000-0000-0000-00000000000b';
delete from public.daily_visits where user_id = '00000000-0000-0000-0000-00000000000b';
select is((select count(*)::int from public.due_sources(now(), now(), 20)), 2, 'a new account is synced before its first visit is counted');

-- 3. note_source_connect --------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select is((select bool_and(public.note_source_connect()) from generate_series(1, 5)), true, 'five connects in ten minutes are allowed');
select is(public.note_source_connect(), false, 'the sixth is refused');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is(public.note_source_connect(), true, 'the limit is per user');
select throws_ok($$select * from public.due_sources(now(), now(), 20)$$, '42501', null, 'a student cannot list due sources');
select throws_ok($$select public.prune_history()$$, '42501', null, 'a student cannot run the pruning');
reset role;

select * from finish();
rollback;
