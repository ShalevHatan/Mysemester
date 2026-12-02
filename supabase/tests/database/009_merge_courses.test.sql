begin;
select plan(33);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il'),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'yedion', 'info.braude.ac.il');

-- A: a Moodle course (code, moodle_url, a done assignment, a session and an exam)
-- and the same course as it came from the Yedion (no code, unconfirmed alias).
-- A also has a second pair where both sides already have a code.
insert into public.courses (id, user_id, code, raw_code, name, color, moodle_url) values
  ('c0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', '61181', '2027_1_6_61181', 'פיזיקה להנדסת תכנה', '#047857', 'https://moodle27.braude.ac.il/course/view.php?id=1'),
  ('c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', null, null, 'פיזיקה להנדסת תכנה ל''', '#1d4ed8', null),
  ('c0000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000a', '11111', '2027_1_6_11111', 'Keep', '#111111', 'https://moodle27.braude.ac.il/course/view.php?id=3'),
  ('c0000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-00000000000a', '22222', '2027_1_6_22222', 'Drop', '#222222', 'https://moodle27.braude.ac.il/course/view.php?id=4'),
  ('c0000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-00000000000a', null, null, 'Separate', '#555555', null),
  ('c0000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', null, null, 'B course', '#000000', null),
  ('c0000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000b', null, null, 'B course 2', '#000000', null);

insert into public.course_aliases (user_id, course_id, source, raw_name, name_key, confirmed) values
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a1', 'moodle', 'פיזיקה להנדסת תכנה', 'פיזיקה להנדסת תכנה', true),
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a2', 'yedion', 'פיזיקה להנדסת תכנה ל''', 'פיזיקה להנדסת תכנה ל', false),
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a5', 'yedion', 'Separate', 'separate', false),
  ('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-0000000000b1', 'yedion', 'B course', 'b course', false);

insert into public.assignments (id, user_id, course_id, source, source_uid, kind, title, due_at, status, done_at) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a1', 'moodle', 'uid-1', 'assignment', 'מעבדה 1', '2030-01-01', 'done', now()),
  ('a0000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a4', 'moodle', 'uid-4', 'assignment', 'Drop task', '2030-01-01', 'not_started', null);

insert into public.class_sessions (id, user_id, source_id, source_uid, course_id, starts_at, ends_at) values
  ('f0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'cs-1', 'c0000000-0000-0000-0000-0000000000a1', '2026-12-04 06:00Z', '2026-12-04 08:00Z');

insert into public.exams (id, user_id, source, source_uid, course_id, kind, moed, starts_at) values
  ('b0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'yedion', 'ex-1', 'c0000000-0000-0000-0000-0000000000a1', 'moed_a', 1, '2027-02-10 07:00Z');

insert into public.practice_sheets (id, user_id, course_id, label) values
  ('d0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a1', 'דף תרגול 1');

-- privileges ------------------------------------------------------------------
select function_privs_are('public', 'merge_courses', array['uuid', 'uuid'], 'anon', array[]::text[], 'anon cannot execute merge_courses');
select function_privs_are('public', 'merge_courses', array['uuid', 'uuid'], 'authenticated', array['EXECUTE'], 'authenticated can execute merge_courses');
select function_privs_are('public', 'confirm_course_separate', array['uuid'], 'anon', array[]::text[], 'anon cannot execute confirm_course_separate');
select function_privs_are('public', 'confirm_course_separate', array['uuid'], 'authenticated', array['EXECUTE'], 'authenticated can execute confirm_course_separate');

-- Impersonate user A ------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- refusals first, so nothing has moved yet
select throws_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000b1', 'c0000000-0000-0000-0000-0000000000a2')$$,
  '42501', null, 'A cannot merge B''s course into an own course');
select throws_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000a1', 'c0000000-0000-0000-0000-0000000000b1')$$,
  '42501', null, 'A cannot merge an own course into B''s course');
select throws_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000b1', 'c0000000-0000-0000-0000-0000000000b2')$$,
  '42501', null, 'A cannot merge two of B''s courses');
select throws_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000a1', 'c0000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'p_from = p_into is refused');
select throws_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000ff', 'c0000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'an unknown course is refused');
select throws_ok($$select public.merge_courses(null, 'c0000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'a null course is refused');
select throws_ok($$select public.confirm_course_separate('c0000000-0000-0000-0000-0000000000b1')$$,
  '42501', null, 'A cannot confirm B''s course');

-- merge the Moodle course into the Yedion one ---------------------------------
select lives_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000a1', 'c0000000-0000-0000-0000-0000000000a2')$$,
  'A merges an own course into another own course');
select results_eq(
  $$select course_id, status from public.assignments where id = 'a0000000-0000-0000-0000-0000000000a1'$$,
  $$values ('c0000000-0000-0000-0000-0000000000a2'::uuid, 'done'::text)$$,
  'the assignment moved and kept status = done');
select is((select course_id from public.class_sessions where id = 'f0000000-0000-0000-0000-0000000000a1'),
  'c0000000-0000-0000-0000-0000000000a2'::uuid, 'the class session moved');
select is((select course_id from public.exams where id = 'b0000000-0000-0000-0000-0000000000a1'),
  'c0000000-0000-0000-0000-0000000000a2'::uuid, 'the exam moved');
select is((select course_id from public.practice_sheets where id = 'd0000000-0000-0000-0000-0000000000a1'),
  'c0000000-0000-0000-0000-0000000000a2'::uuid, 'the practice sheet moved');
select results_eq(
  $$select source, confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-0000000000a2' order by source$$,
  $$values ('moodle'::text, true), ('yedion'::text, true)$$,
  'both aliases now point at the target and are confirmed');
select results_eq(
  $$select code, raw_code, moodle_url, name from public.courses where id = 'c0000000-0000-0000-0000-0000000000a2'$$,
  $$values ('61181'::text, '2027_1_6_61181'::text, 'https://moodle27.braude.ac.il/course/view.php?id=1'::text, 'פיזיקה להנדסת תכנה ל'''::text)$$,
  'the missing code, raw_code and moodle_url moved to the target; its name stays');
select is_empty($$select 1 from public.courses where id = 'c0000000-0000-0000-0000-0000000000a1'$$, 'the source course is deleted');

-- two coded courses are two Moodle courses: the next Moodle sync would split
-- them again, so the merge is refused and nothing moves
select throws_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000a4', 'c0000000-0000-0000-0000-0000000000a3')$$,
  '22023', null, 'merging two coded courses is refused');
select results_eq(
  $$select code, raw_code, moodle_url from public.courses where id = 'c0000000-0000-0000-0000-0000000000a3'$$,
  $$values ('11111'::text, '2027_1_6_11111'::text, 'https://moodle27.braude.ac.il/course/view.php?id=3'::text)$$,
  'the coded target keeps its code and moodle_url');
select is((select course_id from public.assignments where id = 'a0000000-0000-0000-0000-0000000000a4'),
  'c0000000-0000-0000-0000-0000000000a4'::uuid, 'the assignment did not move');
select isnt_empty($$select 1 from public.courses where id = 'c0000000-0000-0000-0000-0000000000a4'$$, 'the coded source course is kept');
select results_eq(
  $$select code from public.courses where id = 'c0000000-0000-0000-0000-0000000000a4'$$,
  $$values ('22222'::text)$$,
  'the coded source course keeps its code');

-- confirm_course_separate --------------------------------------------------------
select lives_ok($$select public.confirm_course_separate('c0000000-0000-0000-0000-0000000000a5')$$,
  'A keeps an own course separate');
select is((select confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-0000000000a5'), true,
  'its alias is confirmed');
select throws_ok($$select public.confirm_course_separate('c0000000-0000-0000-0000-0000000000ff')$$,
  '42501', null, 'an unknown course cannot be confirmed');

-- B's rows are untouched (checked as superuser)
reset role;
select is((select confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-0000000000b1'), false,
  'B''s alias is still unconfirmed');
select is((select count(*)::int from public.courses where user_id = '00000000-0000-0000-0000-00000000000b'), 2,
  'B still has both courses');

-- anon is refused
set local role anon;
select throws_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000a2', 'c0000000-0000-0000-0000-0000000000a3')$$,
  '42501', null, 'anon cannot merge');
select throws_ok($$select public.confirm_course_separate('c0000000-0000-0000-0000-0000000000a5')$$,
  '42501', null, 'anon cannot confirm');

-- with no JWT at all, authenticated (auth.uid() null) owns nothing
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok($$select public.merge_courses('c0000000-0000-0000-0000-0000000000a2', 'c0000000-0000-0000-0000-0000000000a3')$$,
  '42501', null, 'a session without a user cannot merge');
select throws_ok($$select public.confirm_course_separate('c0000000-0000-0000-0000-0000000000a5')$$,
  '42501', null, 'a session without a user cannot confirm');

select * from finish();
rollback;
