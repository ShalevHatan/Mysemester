begin;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

insert into public.assignments (id, user_id, course_id, source, source_uid, kind, title, due_at) values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'uid-a', 'assignment', 'Moodle A', '2030-01-01');

select has_column('public', 'practice_sheets', 'topic', 'practice sheets have a topic');
select has_column('public', 'assignments', 'topic', 'assignments have a topic');
select function_privs_are('public', 'create_manual_item', array['uuid', 'text', 'text', 'timestamp with time zone', 'uuid', 'text', 'boolean'],
  'authenticated', array['EXECUTE'], 'authenticated can execute create_manual_item with a topic');
select function_privs_are('public', 'create_manual_item', array['uuid', 'text', 'text', 'timestamp with time zone', 'uuid', 'text', 'boolean'],
  'anon', array[]::text[], 'anon cannot execute create_manual_item');
select function_privs_are('public', 'update_manual_item', array['uuid', 'uuid', 'text', 'text', 'timestamp with time zone', 'text', 'boolean'],
  'anon', array[]::text[], 'anon cannot execute update_manual_item');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- practice sheets
select lives_ok(
  $$insert into public.practice_sheets (course_id, label, topic) values ('c0000000-0000-0000-0000-00000000000a', 'דף 1', 'גבולות')$$,
  'a sheet is saved with a topic');
select is((select topic from public.practice_sheets where label = 'דף 1'), 'גבולות', 'the topic is read back');
select throws_ok(
  $$insert into public.practice_sheets (course_id, label, topic) values ('c0000000-0000-0000-0000-00000000000a', 'דף 2', '   ')$$,
  '23514', null, 'a blank topic is refused');
select throws_ok(
  $$insert into public.practice_sheets (course_id, label, topic) values ('c0000000-0000-0000-0000-00000000000a', 'דף 3', repeat('x', 81))$$,
  '23514', null, 'a topic longer than 80 is refused');

-- manual items (created first: a row is not visible to the statement that inserts it)
select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'assignment', 'ידני', now(), null, '  רקורסיה ');
select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'assignment', 'בלי נושא', now(), null);
select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'assignment', 'ריק', now(), null, '   ');
select is((select topic from public.assignments where title = 'ידני'), 'רקורסיה', 'a manual item is saved with a trimmed topic');
select is((select count(*)::int from public.assignments where title = 'בלי נושא' and topic is null), 1,
  'the topic is optional (the older five-argument call still works)');
select is((select count(*)::int from public.assignments where title = 'ריק' and topic is null), 1, 'a blank topic is saved as no topic');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'assignment', 'x', now(), null, repeat('x', 81))$$,
  '22023', null, 'a topic longer than 80 is refused');
select lives_ok(
  $$select public.update_manual_item((select id from public.assignments where title = 'ידני'), 'c0000000-0000-0000-0000-00000000000a', 'assignment', 'ידני', now(), 'עצים')$$,
  'update sets the topic');
select is((select topic from public.assignments where title = 'ידני'), 'עצים', 'the updated topic is read back');
select throws_ok(
  $$update public.assignments set topic = 'x' where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'the topic is not writable directly');

select * from finish();
rollback;
