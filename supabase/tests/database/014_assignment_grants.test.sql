begin;
select plan(24);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

insert into public.assignments (id, user_id, course_id, source, source_uid, kind, title, due_at) values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'uid-a', 'assignment', 'Task A', '2030-01-01'),
  ('a0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'moodle', 'uid-b', 'assignment', 'Task B', '2030-01-01');

-- privileges ---------------------------------------------------------------------
select table_privs_are('public', 'assignments', 'authenticated', array['SELECT'],
  'authenticated has only table-level SELECT on assignments');
select column_privs_are('public', 'assignments', 'status', 'authenticated', array['SELECT', 'UPDATE'],
  'status is the one column authenticated may update');
select column_privs_are('public', 'assignments', 'title', 'authenticated', array['SELECT'],
  'title is read-only for authenticated');
select column_privs_are('public', 'assignments', 'done_at', 'authenticated', array['SELECT'],
  'done_at is read-only for authenticated (the trigger writes it)');
-- The Moodle sync (apply_moodle_sync, security invoker) runs as service_role.
select ok(
  has_table_privilege('service_role', 'public.assignments', 'INSERT')
    and has_table_privilege('service_role', 'public.assignments', 'UPDATE')
    and has_table_privilege('service_role', 'public.assignments', 'DELETE'),
  'service_role still inserts, updates and deletes assignments');

-- Impersonate user A ---------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select throws_ok($$update public.assignments set title = 'x' where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot change the title of a Moodle assignment');
select throws_ok($$update public.assignments set due_at = now() where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot change the due date of a Moodle assignment');
select throws_ok($$update public.assignments set source = 'manual' where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot change the source of a Moodle assignment');
select throws_ok($$update public.assignments set done_at = now() where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot write done_at directly');
select throws_ok(
  $$insert into public.assignments (user_id, course_id, source, kind, title, due_at)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'assignment', 'x', now())$$,
  '42501', null, 'A cannot insert an assignment directly (manual items go through the RPC)');
select throws_ok($$delete from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot delete an assignment directly');

-- status is writable; done_at follows it
select isnt_empty($$update public.assignments set status = 'in_progress' where id = 'a0000000-0000-0000-0000-00000000000a' returning 1$$,
  'A updates status on an own assignment');
select is((select done_at from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'), null,
  'in_progress leaves done_at empty');
select isnt_empty($$update public.assignments set status = 'done' where id = 'a0000000-0000-0000-0000-00000000000a' returning 1$$,
  'A marks an own assignment done');
select is((select done_at from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'), now(),
  'done stamps done_at');
reset role;
update public.assignments set done_at = '2020-01-01' where id = 'a0000000-0000-0000-0000-00000000000a';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok($$update public.assignments set status = 'not_relevant' where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  'A moves done to not_relevant');
select is((select done_at from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'), '2020-01-01'::timestamptz,
  'done to not_relevant keeps the original done_at');
select lives_ok($$update public.assignments set status = 'not_started' where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  'A moves it back to not_started');
select is((select done_at from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'), null,
  'returning to not_started clears done_at');
select is_empty($$update public.assignments set status = 'done' where id = 'a0000000-0000-0000-0000-00000000000b' returning 1$$,
  'A cannot update the status of B''s assignment');

-- sync-side updates (service_role) of other columns leave done_at alone -------------
reset role;
update public.assignments set status = 'done', done_at = '2021-06-01' where id = 'a0000000-0000-0000-0000-00000000000b';
select is((select done_at from public.assignments where id = 'a0000000-0000-0000-0000-00000000000b'), now(),
  'a status change derives done_at, whatever done_at the update names');
-- A done_at-only write (no status change) does not fire the trigger.
update public.assignments set done_at = '2021-06-01' where id = 'a0000000-0000-0000-0000-00000000000b';
set local role service_role;
update public.assignments set title = 'Task B renamed', due_at = '2031-01-01', seen_at = now()
  where id = 'a0000000-0000-0000-0000-00000000000b';
select results_eq(
  $$select status, done_at from public.assignments where id = 'a0000000-0000-0000-0000-00000000000b'$$,
  $$values ('done'::text, '2021-06-01'::timestamptz)$$,
  'a sync update of title and due_at does not touch done_at');
reset role;

-- inserts: done_at matches the status it is born with
insert into public.assignments (id, user_id, course_id, source, kind, title, due_at, status, done_at) values
  ('a0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'assignment', 'Born done', '2030-01-01', 'done', null),
  ('a0000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'assignment', 'Born open', '2030-01-01', 'not_started', now());
select is((select done_at from public.assignments where id = 'a0000000-0000-0000-0000-0000000000a2'), now(),
  'an insert with status done gets done_at');
select is((select done_at from public.assignments where id = 'a0000000-0000-0000-0000-0000000000a3'), null,
  'an insert with an open status gets no done_at');

select * from finish();
rollback;
