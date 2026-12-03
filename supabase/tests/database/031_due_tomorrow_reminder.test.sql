-- A reminder on the day before every deadline (src/domain/reminders.ts, reason due_tomorrow):
-- the student can turn the new type off, and snooze its instances, like the other types.
begin;
select plan(4);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.test');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok($$insert into public.reminder_settings (reminder_type, enabled) values ('due_tomorrow', false)$$,
  'A turns the day-before reminder off');
select is((select enabled from public.reminder_settings where reminder_type = 'due_tomorrow'), false, 'and it is stored off');
select lives_ok($$insert into public.reminder_states (reminder_key, snoozed_until, snooze_count)
  values ('due_tomorrow:00000000-0000-0000-0000-0000000000aa:2026-12-03', now() + interval '1 day', 1)$$,
  'A snoozes a day-before reminder');
select throws_ok($$insert into public.reminder_settings (reminder_type, enabled) values ('due_soon', false)$$, '23514', null,
  'still only known types');

select * from finish();
rollback;
