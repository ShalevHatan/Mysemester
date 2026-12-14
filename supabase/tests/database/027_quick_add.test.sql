begin;
select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- study time
select lives_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes) values ('c0000000-0000-0000-0000-00000000000a', '2030-01-01', 60)$$,
  'study time is saved without a kind');
select is((select kind from public.study_allocations where day = '2030-01-01'), 'study', 'the kind defaults to study');
select lives_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes, kind, note) values ('c0000000-0000-0000-0000-00000000000a', '2030-01-02', 90, 'lecture', 'הרצאה 5')$$,
  'a lecture to catch up on is saved with a note');
select throws_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes, kind) values ('c0000000-0000-0000-0000-00000000000a', '2030-01-03', 60, 'party')$$,
  '23514', null, 'an unknown kind is refused');
select throws_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes, note) values ('c0000000-0000-0000-0000-00000000000a', '2030-01-03', 60, repeat('x', 81))$$,
  '23514', null, 'a note longer than 80 is refused');
select throws_ok(
  $$update public.study_allocations set kind = 'lecture' where day = '2030-01-01'$$,
  '42501', null, 'the kind is fixed once chosen (no update grant)');
select throws_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes, kind) values ('c0000000-0000-0000-0000-00000000000b', '2030-01-04', 60, 'lecture')$$,
  '23503', null, 'time cannot be planned for another student''s course');

-- tasks
select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'task', 'לסכם פרק 3', '2030-01-05', null);
select is((select kind from public.assignments where title = 'לסכם פרק 3'), 'task', 'a manual item can be a task');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'quiz_open', 'x', now(), null)$$,
  '22023', null, 'a quiz opening is still not a manual kind');
select lives_ok(
  $$select public.update_manual_item((select id from public.assignments where title = 'לסכם פרק 3'), 'c0000000-0000-0000-0000-00000000000a', 'assignment', 'לסכם פרק 3', '2030-01-05')$$,
  'a task can become an assignment');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-00000000000b', 'task', 'x', now(), null)$$,
  '42501', null, 'a task cannot be added to another student''s course');

-- editing study time: the topic changes, and it is still checked
select lives_ok(
  $$update public.study_allocations set note = 'הרצאה 6' where day = '2030-01-02'$$,
  'the topic of study time can be edited');
select throws_ok(
  $$update public.study_allocations set note = '   ' where day = '2030-01-02'$$,
  '23514', null, 'an edited topic is still checked');

select * from finish();
rollback;
