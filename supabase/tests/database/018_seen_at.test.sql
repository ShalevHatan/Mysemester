begin;
select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');
insert into public.assignments (id, user_id, course_id, source, source_uid, kind, title, due_at) values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'uid-a', 'assignment', 'Task A', '2030-01-01'),
  ('a0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'moodle', 'uid-b', 'assignment', 'Task B', '2030-01-01');

select column_privs_are('public', 'assignments', 'seen_at', 'authenticated', array['SELECT', 'UPDATE'],
  'seen_at is updatable by the student');
select column_privs_are('public', 'assignments', 'due_at', 'authenticated', array['SELECT'],
  'due_at stays read-only for the student');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok($$update public.assignments set seen_at = now() where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  'A marks an own item seen');
update public.assignments set seen_at = now() where id = 'a0000000-0000-0000-0000-00000000000b';
reset role;
select ok((select seen_at is not null from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'), 'A''s item is seen');
select ok((select seen_at is null from public.assignments where id = 'a0000000-0000-0000-0000-00000000000b'), 'B''s item is untouched by A');

select * from finish();
rollback;
