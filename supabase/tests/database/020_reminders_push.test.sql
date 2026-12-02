begin;
select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- schedule ------------------------------------------------------------------------------
select is((select command from cron.job where jobname = 'reminders'), 'select public.trigger_reminders()', 'the reminders job calls trigger_reminders()');
select is((select public.trigger_reminders()), false, 'trigger_reminders() does nothing with an empty Vault');
select function_privs_are('public', 'trigger_reminders', array[]::text[], 'authenticated', array[]::text[], 'the student cannot trigger it');

-- privileges ---------------------------------------------------------------------------------
select column_privs_are('public', 'push_subscriptions', 'p256dh', 'authenticated', array['INSERT'],
  'the device keys are written by the student but never read back');
select column_privs_are('public', 'push_subscriptions', 'auth', 'authenticated', array['INSERT'], 'nor the auth secret');
select table_privs_are('public', 'push_deliveries', 'authenticated', array['SELECT'], 'deliveries are read-only for the student');
select table_privs_are('public', 'reminder_states', 'anon', array[]::text[], 'anon has nothing on reminder_states');
select column_privs_are('public', 'practice_sheets', 'target_date', 'authenticated', array['SELECT', 'UPDATE'], 'a sheet''s personal target is updatable');
select column_privs_are('public', 'assignments', 'target_date', 'authenticated', array['SELECT', 'UPDATE'], 'an item''s personal target is updatable');

insert into public.push_subscriptions (id, user_id, endpoint, p256dh, auth) values
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'https://fcm.googleapis.com/fcm/send/b', 'k', 'a');

-- Impersonate A --------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok($$insert into public.reminder_states (reminder_key, snoozed_until, snooze_count) values ('overdue_open:x:2026-12-01', now() + interval '1 day', 1)$$,
  'A snoozes a reminder');
select throws_ok($$insert into public.reminder_states (reminder_key) values ('overdue_open:x:2026-12-01')$$, '23505', null, 'one state per reminder');
select lives_ok($$insert into public.reminder_settings (reminder_type, enabled) values ('target_passed', false)$$, 'A turns a reminder type off');
select throws_ok($$insert into public.reminder_settings (reminder_type, enabled) values ('anything', false)$$, '23514', null, 'only known types');
select lives_ok($$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/a', 'key', 'secret')$$, 'A subscribes a device');
select throws_ok($$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('http://fcm.googleapis.com/fcm/send/x', 'key', 'secret')$$, '23514', null, 'an http endpoint is refused');
select is((select count(*)::int from public.push_subscriptions), 1, 'A sees only own devices');
delete from public.push_subscriptions where id = '50000000-0000-0000-0000-00000000000b';
reset role;
select is((select count(*)::int from public.push_subscriptions where user_id = '00000000-0000-0000-0000-00000000000b'), 1, 'A cannot remove B''s device');

select * from finish();
rollback;
