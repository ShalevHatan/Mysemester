begin;
select plan(28);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'Course A2', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

insert into public.unavailable_blocks (id, user_id, title, start_date, start_time, end_time) values
  ('b1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B work', '2026-12-06', '09:00', '12:00');
insert into public.study_allocations (id, user_id, course_id, day, duration_minutes) values
  ('a1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', '2026-12-06', 60);

-- privileges ----------------------------------------------------------------------
select table_privs_are('public', 'study_allocations', 'anon', array[]::text[], 'anon has nothing on study_allocations');
select table_privs_are('public', 'unavailable_blocks', 'anon', array[]::text[], 'anon has nothing on unavailable_blocks');
select table_privs_are('public', 'unavailable_exceptions', 'anon', array[]::text[], 'anon has nothing on unavailable_exceptions');
select column_privs_are('public', 'study_allocations', 'course_id', 'authenticated', array['INSERT', 'SELECT'],
  'an allocation''s target is fixed once chosen');
select column_privs_are('public', 'study_allocations', 'user_id', 'authenticated', array['SELECT'],
  'user_id is never written by the student');

-- constraints (superuser) ------------------------------------------------------------
select throws_ok(
  $$insert into public.study_allocations (user_id, course_id, practice_sheet_id, day, duration_minutes)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', null, '2026-12-06', 0)$$,
  '23514', null, 'a zero duration is refused');
select throws_ok(
  $$insert into public.study_allocations (user_id, day, duration_minutes)
    values ('00000000-0000-0000-0000-00000000000a', '2026-12-06', 30)$$,
  '23514', null, 'an allocation needs exactly one target');
select throws_ok(
  $$insert into public.study_allocations (user_id, course_id, day, duration_minutes, start_time)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', '2026-12-06', 120, '23:00')$$,
  '23514', null, 'a timed session cannot cross midnight');
select lives_ok(
  $$insert into public.study_allocations (user_id, course_id, day, duration_minutes, start_time)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', '2026-12-06', 60, '23:00')$$,
  'a session may end exactly at midnight');
select throws_ok(
  $$insert into public.study_allocations (user_id, course_id, day, duration_minutes)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000b', '2026-12-06', 30)$$,
  '23503', null, 'composite FK refuses another user''s course');
select throws_ok(
  $$insert into public.unavailable_blocks (user_id, start_date, start_time, end_time)
    values ('00000000-0000-0000-0000-00000000000a', '2026-12-06', '12:00', '12:00')$$,
  '23514', null, 'a block must end after it starts');
select throws_ok(
  $$insert into public.unavailable_blocks (user_id, start_date, start_time, end_time, repeats_weekly, repeat_until)
    values ('00000000-0000-0000-0000-00000000000a', '2026-12-06', '09:00', '10:00', false, '2027-01-01')$$,
  '23514', null, 'repeat_until needs a weekly block');
select throws_ok(
  $$insert into public.unavailable_exceptions (user_id, block_id, original_date, cancelled)
    values ('00000000-0000-0000-0000-00000000000a', 'b1000000-0000-0000-0000-00000000000b', '2026-12-13', true)$$,
  '23503', null, 'composite FK refuses an exception on another user''s block');

-- Impersonate A ------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok(
  $$insert into public.unavailable_blocks (title, start_date, start_time, end_time, repeats_weekly, repeat_until)
    values ('משמרת', '2026-12-06', '16:00', '20:00', true, '2027-02-01')$$,
  'A creates a weekly block');
select lives_ok(
  $$insert into public.unavailable_exceptions (block_id, original_date, new_date, new_start_time, new_end_time)
    values ((select id from public.unavailable_blocks where title = 'משמרת'), '2026-12-13', '2026-12-14', '10:00', '14:00')$$,
  'A moves one occurrence');
select throws_ok(
  $$insert into public.unavailable_exceptions (block_id, original_date, cancelled)
    values ((select id from public.unavailable_blocks where title = 'משמרת'), '2026-12-13', true)$$,
  '23505', null, 'one exception per occurrence');
select throws_ok(
  $$insert into public.unavailable_exceptions (block_id, original_date, cancelled)
    values ((select id from public.unavailable_blocks where title = 'משמרת'), '2026-12-20', false)$$,
  '23514', null, 'an exception is a cancel or a full move');
select lives_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes, client_request_id)
    values ('c0000000-0000-0000-0000-00000000000a', '2026-12-07', 90, 'e0000000-0000-0000-0000-00000000000a')$$,
  'A plans 90 minutes without naming user_id');
select throws_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes, client_request_id)
    values ('c0000000-0000-0000-0000-00000000000a', '2026-12-07', 30, 'e0000000-0000-0000-0000-00000000000a')$$,
  '23505', null, 'a repeated save makes one allocation');
select is((select count(*)::int from public.study_allocations), 2, 'A sees only own allocations');
select is((select count(*)::int from public.unavailable_blocks), 1, 'A sees only own blocks (not B''s)');
select is((select count(*)::int from public.unavailable_blocks where id = 'b1000000-0000-0000-0000-00000000000b'), 0,
  'A cannot read B''s block');

-- A cannot touch B's rows.
update public.unavailable_blocks set title = 'x' where id = 'b1000000-0000-0000-0000-00000000000b';
delete from public.study_allocations where id = 'a1000000-0000-0000-0000-00000000000b';
select throws_ok(
  $$update public.study_allocations set course_id = 'c0000000-0000-0000-0000-00000000000a' where day = '2026-12-07'$$,
  '42501', null, 'the target of an allocation cannot be changed');
select lives_ok(
  $$update public.study_allocations set day = '2026-12-08', start_time = '10:00' where day = '2026-12-07'$$,
  'A moves an allocation and gives it a time');

-- merge_courses moves planned time.
select lives_ok(
  $$select public.merge_courses('c0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a2')$$,
  'A merges two own courses');
select is((select count(*)::int from public.study_allocations where course_id = 'c0000000-0000-0000-0000-0000000000a2'), 2,
  'the allocations followed the merge');

reset role;
select is((select title from public.unavailable_blocks where id = 'b1000000-0000-0000-0000-00000000000b'), 'B work',
  'B''s block is unchanged');
select is((select count(*)::int from public.study_allocations where id = 'a1000000-0000-0000-0000-00000000000b'), 1,
  'B''s allocation is not deleted');

select * from finish();
rollback;
