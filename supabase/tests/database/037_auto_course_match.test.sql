begin;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il');

-- A: Moodle physics (coded) and its Yedion name with a suffix; a related Yedion-only course;
-- two Moodle courses that both fit one Yedion name; a Moodle course that already has its
-- Yedion name and a second Yedion name that would fit it too.
insert into public.courses (id, user_id, code, name, color) values
  ('c0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', '61181', 'פיזיקה להנדסת תכנה', '#000000'),
  ('c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', null, 'פיזיקה להנדסת תכנה ל''', '#000000'),
  ('c0000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000a', null, 'מבוא לפיזיקה אקדמית להנדסת תכנה', '#000000'),
  ('c0000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-00000000000a', '11111', 'אלגברה', '#000000'),
  ('c0000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-00000000000a', '22222', 'אלגברה ליניארית', '#000000'),
  ('c0000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-00000000000a', null, 'אלגברה ליניארית א''', '#000000'),
  ('c0000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-00000000000a', '33333', 'כימיה', '#000000'),
  ('c0000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-00000000000a', null, 'כימיה מעבדה', '#000000'),
  ('c0000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '61181', 'פיזיקה להנדסת תכנה', '#000000'),
  ('c0000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000b', null, 'פיזיקה להנדסת תכנה ל''', '#000000');

insert into public.course_aliases (user_id, course_id, source, raw_name, name_key, confirmed) values
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a2', 'yedion', 'פיזיקה להנדסת תכנה ל''', 'פיזיקה להנדסת תכנה ל''', false),
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a3', 'yedion', 'מבוא לפיזיקה אקדמית להנדסת תכנה', 'מבוא לפיזיקה אקדמית להנדסת תכנה', false),
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a6', 'yedion', 'אלגברה ליניארית א''', 'אלגברה ליניארית א''', false),
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a7', 'yedion', 'כימיה', 'כימיה', true),
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a8', 'yedion', 'כימיה מעבדה', 'כימיה מעבדה', false),
  ('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-0000000000b2', 'yedion', 'פיזיקה להנדסת תכנה ל''', 'פיזיקה להנדסת תכנה ל''', false);

insert into public.class_sessions (id, user_id, source_id, source_uid, course_id, starts_at, ends_at) values
  ('f0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'cs-2', 'c0000000-0000-0000-0000-0000000000a2', '2026-12-04 06:00Z', '2026-12-04 08:00Z');

-- privileges ------------------------------------------------------------------------------
select function_privs_are('public', 'auto_match_courses', array['uuid'], 'authenticated', array[]::text[], 'a student cannot run the auto match');
select function_privs_are('public', 'auto_match_user_courses', array['uuid'], 'authenticated', array[]::text[], 'a student cannot run the auto match for a user');
select function_privs_are('public', 'merge_courses_for', array['uuid', 'uuid', 'uuid'], 'authenticated', array[]::text[], 'a student cannot merge for another user');
select function_privs_are('public', 'merge_courses', array['uuid', 'uuid'], 'authenticated', array['EXECUTE'], 'a student still merges own courses');

-- words ---------------------------------------------------------------------------------------
select is(public.course_words('טורים, התמרות (WEB)'), array['טורים', 'התמרות', 'web'], 'words split on spaces, commas and brackets');

-- the run, for A's source ---------------------------------------------------------------------
select is(public.auto_match_courses('50000000-0000-0000-0000-00000000000a'), 1, 'one course is joined');

select is((select count(*)::int from public.courses where id = 'c0000000-0000-0000-0000-0000000000a2'), 0,
  'physics with the suffix is joined into the Moodle course');
select is((select course_id from public.class_sessions where id = 'f0000000-0000-0000-0000-0000000000a2'),
  'c0000000-0000-0000-0000-0000000000a1'::uuid, 'its sessions moved with it');
select is((select confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-0000000000a1' and source = 'yedion'),
  true, 'its Yedion name is confirmed on the Moodle course');
select is((select confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-0000000000a3'), false,
  'the related course (לפיזיקה, not פיזיקה) keeps waiting');
select is((select confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-0000000000a6'), false,
  'a name two Moodle courses fit keeps waiting');
select is((select confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-0000000000a8'), false,
  'a Moodle course that already has its Yedion name takes no second one');
select is((select confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-0000000000b2'), false,
  'another student''s courses are left alone');

select is(public.auto_match_courses('50000000-0000-0000-0000-00000000000a'), 0, 'a second run joins nothing');

select * from finish();
rollback;
