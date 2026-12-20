begin;
select plan(25);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'Course A2', '#112233'),
  ('c0000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000a', 'Course A3', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

insert into public.session_hides (id, user_id, course_id, session_type, weekday, start_time) values
  ('d1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'lecture', 2, '10:00');

-- privileges ----------------------------------------------------------------------
select table_privs_are('public', 'session_hides', 'anon', array[]::text[], 'anon has nothing on session_hides');
select table_privs_are('public', 'session_hides', 'authenticated', array['SELECT', 'DELETE'],
  'a removal is read and taken back, never edited as a whole row');
select column_privs_are('public', 'session_hides', 'course_id', 'authenticated', array['INSERT', 'SELECT'],
  'a removal is added, never edited');
select column_privs_are('public', 'session_hides', 'user_id', 'authenticated', array['SELECT'],
  'user_id is never written by the student');
select column_privs_are('public', 'session_hides', 'new_date', 'authenticated', array['INSERT', 'SELECT'],
  'where a moved meeting is now is added with its rule, never edited');

-- constraints (superuser) ------------------------------------------------------------
select throws_ok(
  $$insert into public.session_hides (user_id, course_id, session_type, weekday, start_time)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'exam', 2, '10:00')$$,
  '23514', null, 'only class session types');
select throws_ok(
  $$insert into public.session_hides (user_id, course_id, session_type, weekday, start_time, on_date)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'lecture', 3, '10:00', '2026-12-08')$$,
  '23514', null, 'the date of a single meeting falls on the rule''s weekday');
select throws_ok(
  $$insert into public.session_hides (user_id, course_id, session_type, weekday, start_time)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000b', 'lecture', 2, '10:00')$$,
  '23503', null, 'composite FK refuses another user''s course');

-- A moved meeting (20261228000000): one meeting, a whole new place, in its own week.
select throws_ok(
  $$insert into public.session_hides (user_id, course_id, session_type, weekday, start_time, on_date, new_date)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'lecture', 2, '10:00', '2026-12-08', '2026-12-10')$$,
  '23514', null, 'a new place is whole: a day and both hours');
select throws_ok(
  $$insert into public.session_hides (user_id, course_id, session_type, weekday, start_time, new_date, new_start_time, new_end_time)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'lecture', 2, '10:00', '2026-12-10', '14:00', '16:00')$$,
  '23514', null, 'a series never moves, only one meeting');
select throws_ok(
  $$insert into public.session_hides (user_id, course_id, session_type, weekday, start_time, on_date, new_date, new_start_time, new_end_time)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'lecture', 2, '10:00', '2026-12-08', '2026-12-13', '14:00', '16:00')$$,
  '23514', null, 'a meeting stays in its week: not the Sunday after');
select throws_ok(
  $$insert into public.session_hides (user_id, course_id, session_type, weekday, start_time, on_date, new_date, new_start_time, new_end_time)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'lecture', 2, '10:00', '2026-12-08', '2026-12-05', '14:00', '16:00')$$,
  '23514', null, 'nor the Saturday before');
select throws_ok(
  $$insert into public.session_hides (user_id, course_id, session_type, weekday, start_time, on_date, new_date, new_start_time, new_end_time)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'lecture', 2, '10:00', '2026-12-08', '2026-12-10', '16:00', '14:00')$$,
  '23514', null, 'a new place ends after it starts');

-- Impersonate A ------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok(
  $$insert into public.session_hides (course_id, session_type, weekday, start_time)
    values ('c0000000-0000-0000-0000-00000000000a', 'lecture', 2, '10:00')$$,
  'A removes a whole series without naming user_id');
select throws_ok(
  $$insert into public.session_hides (course_id, session_type, weekday, start_time)
    values ('c0000000-0000-0000-0000-00000000000a', 'lecture', 2, '10:00')$$,
  '23505', null, 'the same series is removed once (a null date is not distinct)');
select lives_ok(
  $$insert into public.session_hides (course_id, session_type, weekday, start_time, on_date)
    values ('c0000000-0000-0000-0000-00000000000a', 'tutorial', 2, '12:00', '2026-12-08')$$,
  'A removes one meeting');
select is((select count(*)::int from public.session_hides), 2, 'A sees only own removals');
select throws_ok(
  $$update public.session_hides set weekday = 3 where course_id = 'c0000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'a removal cannot be edited');

-- A move is a rule like a removal: added by the student, replaced and never edited.
select lives_ok(
  $$insert into public.session_hides (course_id, session_type, weekday, start_time, on_date, new_date, new_start_time, new_end_time)
    values ('c0000000-0000-0000-0000-0000000000a3', 'lecture', 2, '10:00', '2026-12-08', '2026-12-12', '14:00', '16:00')$$,
  'A moves one meeting to the Saturday of its week');
select throws_ok(
  $$update public.session_hides set new_date = '2026-12-09' where course_id = 'c0000000-0000-0000-0000-0000000000a3'$$,
  '42501', null, 'a move cannot be edited');
delete from public.session_hides where course_id = 'c0000000-0000-0000-0000-0000000000a3';

-- A cannot touch B's row.
delete from public.session_hides where id = 'd1000000-0000-0000-0000-00000000000b';

-- merge_courses moves the removals, and drops one the target already has.
insert into public.session_hides (course_id, session_type, weekday, start_time)
  values ('c0000000-0000-0000-0000-0000000000a2', 'lecture', 2, '10:00');
select lives_ok(
  $$select public.merge_courses('c0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a2')$$,
  'A merges two own courses that share a removal');
select is((select count(*)::int from public.session_hides where course_id = 'c0000000-0000-0000-0000-0000000000a2'), 2,
  'the removals followed the merge, without a duplicate');

-- Taking a removal back.
select lives_ok(
  $$delete from public.session_hides where session_type = 'tutorial'$$,
  'A takes a removal back');

reset role;
select is((select count(*)::int from public.session_hides where id = 'd1000000-0000-0000-0000-00000000000b'), 1,
  'B''s removal is not deleted');

-- Deleting a course takes its removals with it.
delete from public.courses where id = 'c0000000-0000-0000-0000-0000000000a2';
select is((select count(*)::int from public.session_hides where user_id = '00000000-0000-0000-0000-00000000000a'), 0,
  'the removals go with their course');

select * from finish();
rollback;
