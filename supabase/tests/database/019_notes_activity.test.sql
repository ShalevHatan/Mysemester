begin;
select plan(23);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'Course A2', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

-- privileges ------------------------------------------------------------------------
select table_privs_are('public', 'activity_log', 'authenticated', array['SELECT'], 'the log is read-only for the student');
select table_privs_are('public', 'activity_log', 'anon', array[]::text[], 'anon has nothing on the log');
select table_privs_are('public', 'notes', 'anon', array[]::text[], 'anon has nothing on notes');
select column_privs_are('public', 'notes', 'course_id', 'authenticated', array['INSERT', 'SELECT'], 'a note stays on its course');
select function_privs_are('public', 'log_activity', array['uuid', 'uuid', 'text', 'text', 'jsonb'], 'authenticated', array[]::text[],
  'the student cannot call log_activity');

-- The sync (no auth.uid()) adds items: logged as sync; pre-connection items are not logged.
insert into public.assignments (id, user_id, course_id, source, source_uid, kind, title, due_at, pre_connection) values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'u1', 'assignment', 'Task A', '2030-01-01', false),
  ('a0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'u2', 'assignment', 'Old A', '2020-01-01', true),
  ('a0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'moodle', 'u3', 'assignment', 'Task B', '2030-01-01', false);
select results_eq($$select kind, actor, title from public.activity_log where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  $$values ('item_added'::text, 'sync'::text, 'Task A'::text)$$, 'a synced item is logged once, by sync; pre-connection is not');

-- The sync moves a date.
update public.assignments set due_at = '2030-01-05' where id = 'a0000000-0000-0000-0000-00000000000a';
select results_eq($$select kind, actor, details->>'from' is not null from public.activity_log where kind = 'due_changed'$$,
  $$values ('due_changed'::text, 'sync'::text, true)$$, 'a moved date is logged with its old value');

-- Impersonate A ---------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

update public.assignments set status = 'done' where id = 'a0000000-0000-0000-0000-00000000000a';
select results_eq($$select actor, details->>'from', details->>'to' from public.activity_log where kind = 'status_changed'$$,
  $$values ('user'::text, 'not_started'::text, 'done'::text)$$, 'the student''s status change is logged as user');

select lives_ok($$insert into public.notes (course_id, body, client_request_id) values ('c0000000-0000-0000-0000-00000000000a', 'לחזור על פרק 3 לפני התרגול', 'e0000000-0000-0000-0000-00000000000a')$$,
  'A writes a note');
select throws_ok($$insert into public.notes (course_id, body, client_request_id) values ('c0000000-0000-0000-0000-00000000000a', 'again', 'e0000000-0000-0000-0000-00000000000a')$$,
  '23505', null, 'a repeated save makes one note');
select throws_ok($$insert into public.notes (course_id, body) values ('c0000000-0000-0000-0000-00000000000a', '   ')$$,
  '23514', null, 'an empty note is refused');
select is((select count(*)::int from public.activity_log where kind = 'note_added'), 1, 'the note is logged');

select lives_ok($$insert into public.practice_sheets (course_id, label) values ('c0000000-0000-0000-0000-00000000000a', 'דף 1')$$, 'A adds a sheet');
update public.practice_sheets set done_at = now() where label = 'דף 1';
select results_eq($$select kind from public.activity_log where kind like 'sheet_%' order by created_at, kind$$,
  $$values ('sheet_added'::text), ('sheet_closed'::text)$$, 'adding and closing a sheet are logged');

select throws_ok($$insert into public.activity_log (user_id, course_id, kind, actor) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'note_added', 'user')$$,
  '42501', null, 'the student cannot write the log directly');
select throws_ok($$select public.log_activity('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'note_added', 'x', '{}')$$,
  '42501', null, 'nor through log_activity');
select is((select count(*)::int from public.activity_log where user_id <> '00000000-0000-0000-0000-00000000000a'), 0,
  'A sees only own log rows');
select is((select count(*)::int from public.notes where course_id = 'c0000000-0000-0000-0000-00000000000b'), 0, 'A sees no notes of B');

-- Merging moves notes and the log, and logs the merge.
select lives_ok($$select public.merge_courses('c0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a2')$$, 'A merges');
select is((select count(*)::int from public.notes where course_id = 'c0000000-0000-0000-0000-0000000000a2'), 1, 'the note followed');
select is((select count(*)::int from public.activity_log where course_id = 'c0000000-0000-0000-0000-00000000000a'), 0, 'no log rows left on the old course');
select is((select title from public.activity_log where kind = 'courses_merged'), 'Course A', 'the merge is logged with the merged course''s name');

reset role;
select is((select count(*)::int from public.activity_log where user_id = '00000000-0000-0000-0000-00000000000b'), 1, 'B''s log is untouched');

select * from finish();
rollback;
