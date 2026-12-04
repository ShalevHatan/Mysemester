-- Stage 12: a signed-in user cannot fill the database: per-user caps on the rows they create.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

select is(
  (select array_agg(c.relname::text || ':' || replace(encode(t.tgargs, 'escape'), '\000', '') order by c.relname)
   from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where t.tgfoid = 'public.enforce_row_cap'::regproc and not t.tgisinternal),
  array['assignments:500', 'calendar_sources:10', 'notes:2000', 'practice_sheets:500', 'push_subscriptions:10',
        'reminder_states:2000', 'session_hides:2000', 'study_allocations:2000', 'unavailable_blocks:500', 'unavailable_exceptions:2000'],
  'every table the student inserts into has a cap');
select function_privs_are('public', 'enforce_row_cap', array[]::text[], 'authenticated', array[]::text[], 'the cap function is not callable');
select function_privs_are('public', 'enforce_row_cap', array[]::text[], 'anon', array[]::text[], 'not by anon either');

-- practice sheets ---------------------------------------------------------------------------------
insert into public.practice_sheets (user_id, course_id, label)
  select '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'sheet ' || n from generate_series(1, 499) n;
-- synced items do not count towards the manual cap
insert into public.assignments (user_id, course_id, source, source_uid, kind, title, due_at)
  select '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'uid-' || n, 'assignment', 'synced ' || n, now()
  from generate_series(1, 510) n;
insert into public.assignments (user_id, course_id, source, kind, title, due_at)
  select '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'assignment', 'manual ' || n, now()
  from generate_series(1, 499) n;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok($$insert into public.practice_sheets (course_id, label) values ('c0000000-0000-0000-0000-00000000000a', 'sheet 500')$$, 'the 500th sheet is saved');
select throws_ok($$insert into public.practice_sheets (course_id, label) values ('c0000000-0000-0000-0000-00000000000a', 'sheet 501')$$,
  '54000', null, 'the 501st sheet is refused');
select lives_ok($$select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'assignment', 'manual 500', now(), null)$$, 'the 500th manual item is saved');
select throws_ok($$select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'assignment', 'manual 501', now(), null)$$,
  '54000', null, 'the 501st manual item is refused');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select lives_ok($$insert into public.practice_sheets (course_id, label) values ('c0000000-0000-0000-0000-00000000000b', 'B sheet')$$, 'the cap is per user');
reset role;
select lives_ok($$insert into public.assignments (user_id, course_id, source, source_uid, kind, title, due_at)
  values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'uid-late', 'assignment', 'synced', now())$$,
  'the sync still inserts for a user at the manual cap');

select * from finish();
rollback;
