begin;
select plan(62);

-- fixtures (as superuser): two users, each with a term, course, source, alias,
-- class session, exam and calendar marker.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.terms (id, user_id, label, starts_on, ends_on, updated_at) values
  ('e0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'סמסטר א', '2026-11-01', '2027-02-01', '2020-01-01'),
  ('e0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'סמסטר א', '2026-11-01', '2027-02-01', '2020-01-01');

insert into public.courses (id, user_id, name, color, term_id) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233', 'e0000000-0000-0000-0000-00000000000a'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233', 'e0000000-0000-0000-0000-00000000000b');

insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il'),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'yedion', 'info.braude.ac.il');

insert into public.course_aliases (id, user_id, course_id, source, raw_name, name_key, confirmed, updated_at) values
  ('d0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'yedion', 'Course A', 'course a', false, '2020-01-01'),
  ('d0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'yedion', 'Course B', 'course b', false, '2020-01-01');

insert into public.class_sessions (id, user_id, source_id, source_uid, course_id, starts_at, ends_at, session_type, lecturer, room, updated_at) values
  ('f0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'cs-a', 'c0000000-0000-0000-0000-00000000000a', '2026-12-04 06:00Z', '2026-12-04 08:00Z', 'lecture', 'ד"ר א', '702', '2020-01-01'),
  ('f0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', '50000000-0000-0000-0000-00000000000b', 'cs-b', 'c0000000-0000-0000-0000-00000000000b', '2026-12-04 06:00Z', '2026-12-04 08:00Z', 'tutorial', 'מר ב', '703', '2020-01-01');

insert into public.exams (id, user_id, source, source_uid, course_id, kind, moed, starts_at, ends_at, location, registered, updated_at) values
  ('b0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'yedion', 'ex-a', 'c0000000-0000-0000-0000-00000000000a', 'moed_a', 1, '2027-02-10 07:00Z', '2027-02-10 10:00Z', 'טרם נקבע', true, '2020-01-01'),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'yedion', 'ex-b', 'c0000000-0000-0000-0000-00000000000b', 'midterm', 1, '2026-12-20 07:00Z', '2026-12-20 09:00Z', null, false, '2020-01-01');

insert into public.calendar_markers (id, user_id, source_uid, kind, title, starts_at, ends_at, updated_at) values
  ('90000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'mk-a', 'holiday', 'חנוכה', '2026-12-05 06:00Z', '2026-12-05 16:00Z', '2020-01-01'),
  ('90000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'mk-b', 'term_start', 'שבוע תחילת סמסטר א', '2026-11-01 06:00Z', '2026-11-01 16:00Z', '2020-01-01');

-- anon has no privileges; authenticated has SELECT only --------------------
select table_privs_are('public', 'terms', 'anon', array[]::text[], 'anon has no privileges on terms');
select table_privs_are('public', 'course_aliases', 'anon', array[]::text[], 'anon has no privileges on course_aliases');
select table_privs_are('public', 'class_sessions', 'anon', array[]::text[], 'anon has no privileges on class_sessions');
select table_privs_are('public', 'exams', 'anon', array[]::text[], 'anon has no privileges on exams');
select table_privs_are('public', 'calendar_markers', 'anon', array[]::text[], 'anon has no privileges on calendar_markers');
select table_privs_are('public', 'terms', 'authenticated', array['SELECT'], 'authenticated may only select terms');
select table_privs_are('public', 'course_aliases', 'authenticated', array['SELECT'], 'authenticated may only select course_aliases');
select table_privs_are('public', 'class_sessions', 'authenticated', array['SELECT'], 'authenticated may only select class_sessions');
select table_privs_are('public', 'exams', 'authenticated', array['SELECT'], 'authenticated may only select exams');
select table_privs_are('public', 'calendar_markers', 'authenticated', array['SELECT'], 'authenticated may only select calendar_markers');

-- set_updated_at triggers -------------------------------------------------
update public.terms set ends_on = '2027-02-02' where id = 'e0000000-0000-0000-0000-00000000000a';
update public.course_aliases set raw_name = 'Course A ' where id = 'd0000000-0000-0000-0000-00000000000a';
update public.class_sessions set room = '704' where id = 'f0000000-0000-0000-0000-00000000000a';
update public.exams set location = '101' where id = 'b0000000-0000-0000-0000-00000000000a';
update public.calendar_markers set title = 'חנוכה א' where id = '90000000-0000-0000-0000-00000000000a';
select ok((select updated_at > '2020-01-01' from public.terms where id = 'e0000000-0000-0000-0000-00000000000a'), 'terms bumps updated_at');
select ok((select updated_at > '2020-01-01' from public.course_aliases where id = 'd0000000-0000-0000-0000-00000000000a'), 'course_aliases bumps updated_at');
select ok((select updated_at > '2020-01-01' from public.class_sessions where id = 'f0000000-0000-0000-0000-00000000000a'), 'class_sessions bumps updated_at');
select ok((select updated_at > '2020-01-01' from public.exams where id = 'b0000000-0000-0000-0000-00000000000a'), 'exams bumps updated_at');
select ok((select updated_at > '2020-01-01' from public.calendar_markers where id = '90000000-0000-0000-0000-00000000000a'), 'calendar_markers bumps updated_at');

-- constraints (as superuser) -------------------------------------------------
select throws_ok(
  $$insert into public.terms (user_id, label, starts_on, ends_on) values ('00000000-0000-0000-0000-00000000000a', 'x', '2027-01-02', '2027-01-01')$$,
  '23514', null, 'a term cannot end before it starts');
select throws_ok(
  $$insert into public.terms (user_id, label, starts_on, ends_on) values ('00000000-0000-0000-0000-00000000000a', 'סמסטר א', '2026-11-01', '2027-03-01')$$,
  '23505', null, 'terms are unique per (user, label, starts_on)');
select throws_ok(
  $$update public.courses set term_id = 'e0000000-0000-0000-0000-00000000000b' where id = 'c0000000-0000-0000-0000-00000000000a'$$,
  '23503', null, 'composite FK rejects a course pointing at another user''s term');
select throws_ok(
  $$insert into public.course_aliases (user_id, course_id, source, raw_name, name_key) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000b', 'moodle', 'x', 'x')$$,
  '23503', null, 'composite FK rejects an alias pointing at another user''s course');
select throws_ok(
  $$insert into public.course_aliases (user_id, course_id, source, raw_name, name_key) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'yedion', 'Course A', 'course a')$$,
  '23505', null, 'aliases are unique per (user, source, name_key)');
select throws_ok(
  $$insert into public.course_aliases (user_id, course_id, source, raw_name, name_key) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'x', 'x')$$,
  '23514', null, 'alias source is moodle or yedion');
select is((select confirmed from public.course_aliases where course_id = 'c0000000-0000-0000-0000-00000000000a' and source = 'yedion'), false, 'fixture alias is unconfirmed');
select throws_ok(
  $$insert into public.class_sessions (user_id, source_id, source_uid, course_id, starts_at, ends_at) values ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000b', 'x1', 'c0000000-0000-0000-0000-00000000000a', now(), now())$$,
  '23503', null, 'composite FK rejects a session pointing at another user''s source');
select throws_ok(
  $$insert into public.class_sessions (user_id, source_id, source_uid, course_id, starts_at, ends_at) values ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'x2', 'c0000000-0000-0000-0000-00000000000b', now(), now())$$,
  '23503', null, 'composite FK rejects a session pointing at another user''s course');
select throws_ok(
  $$insert into public.class_sessions (user_id, source_id, source_uid, course_id, starts_at, ends_at, session_type) values ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'x3', 'c0000000-0000-0000-0000-00000000000a', now(), now(), 'lab')$$,
  '23514', null, 'session_type is lecture, tutorial or unknown');
select throws_ok(
  $$insert into public.class_sessions (user_id, source_id, source_uid, course_id, starts_at, ends_at) values ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'cs-a', 'c0000000-0000-0000-0000-00000000000a', now(), now())$$,
  '23505', null, 'sessions are unique per (user, source_uid)');
select throws_ok(
  $$insert into public.exams (user_id, source, source_uid, course_id, kind, starts_at) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'x4', 'c0000000-0000-0000-0000-00000000000b', 'moed_a', now())$$,
  '23503', null, 'composite FK rejects an exam pointing at another user''s course');
select throws_ok(
  $$insert into public.exams (user_id, source, source_uid, course_id, kind, starts_at) values ('00000000-0000-0000-0000-00000000000a', 'moodle', 'x5', 'c0000000-0000-0000-0000-00000000000a', 'moed_a', now())$$,
  '23514', null, 'exam source is yedion or manual');
select throws_ok(
  $$insert into public.exams (user_id, source, source_uid, course_id, kind, starts_at) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'x6', 'c0000000-0000-0000-0000-00000000000a', 'final', now())$$,
  '23514', null, 'exam kind is midterm, moed_a, moed_b or other');
select throws_ok(
  $$insert into public.exams (user_id, source, source_uid, course_id, kind, starts_at) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'ex-a', 'c0000000-0000-0000-0000-00000000000a', 'moed_b', now())$$,
  '23505', null, 'exams are unique per (user, source, source_uid)');
select throws_ok(
  $$insert into public.calendar_markers (user_id, source_uid, kind, title, starts_at, ends_at) values ('00000000-0000-0000-0000-00000000000a', 'x7', 'exam', 't', now(), now())$$,
  '23514', null, 'marker kind is holiday, term_start or term_end');
select throws_ok(
  $$insert into public.calendar_markers (user_id, source_uid, kind, title, starts_at, ends_at) values ('00000000-0000-0000-0000-00000000000a', 'mk-a', 'holiday', 't', now(), now())$$,
  '23505', null, 'markers are unique per (user, source_uid)');

-- calendar_sources: kind and host must match ---------------------------------
select throws_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'moodle27.braude.ac.il')$$,
  '23514', null, 'a yedion source on the Moodle host is rejected');
select throws_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000a', 'moodle', 'info.braude.ac.il')$$,
  '23514', null, 'a moodle source on the Yedion host is rejected');
select throws_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000a', 'moodle', 'evil.example.test')$$,
  '23514', null, 'a source on an unknown host is rejected');

-- Impersonate user A --------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- terms
select results_eq('select id from public.terms', $$values ('e0000000-0000-0000-0000-00000000000a'::uuid)$$, 'A selects only own terms');
select throws_ok($$insert into public.terms (user_id, label, starts_on, ends_on) values ('00000000-0000-0000-0000-00000000000a', 'y', '2027-03-01', '2027-06-01')$$,
  '42501', null, 'A cannot insert a term');
select throws_ok($$update public.terms set label = 'x'$$, '42501', null, 'A cannot update terms');
select throws_ok($$delete from public.terms$$, '42501', null, 'A cannot delete terms');

-- course_aliases
select results_eq('select id from public.course_aliases', $$values ('d0000000-0000-0000-0000-00000000000a'::uuid)$$, 'A selects only own aliases');
select throws_ok($$insert into public.course_aliases (user_id, course_id, source, raw_name, name_key) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'x', 'x')$$,
  '42501', null, 'A cannot insert an alias');
select throws_ok($$update public.course_aliases set confirmed = true$$, '42501', null, 'A cannot confirm aliases directly');
select throws_ok($$delete from public.course_aliases$$, '42501', null, 'A cannot delete aliases');

-- class_sessions
select results_eq('select id from public.class_sessions', $$values ('f0000000-0000-0000-0000-00000000000a'::uuid)$$, 'A selects only own sessions');
select throws_ok($$insert into public.class_sessions (user_id, source_id, source_uid, course_id, starts_at, ends_at) values ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'y1', 'c0000000-0000-0000-0000-00000000000a', now(), now())$$,
  '42501', null, 'A cannot insert a session');
select throws_ok($$update public.class_sessions set cancelled = true$$, '42501', null, 'A cannot update sessions');
select throws_ok($$delete from public.class_sessions$$, '42501', null, 'A cannot delete sessions');

-- exams
select results_eq('select id from public.exams', $$values ('b0000000-0000-0000-0000-00000000000a'::uuid)$$, 'A selects only own exams');
select throws_ok($$insert into public.exams (user_id, source, source_uid, course_id, kind, starts_at) values ('00000000-0000-0000-0000-00000000000a', 'manual', null, 'c0000000-0000-0000-0000-00000000000a', 'other', now())$$,
  '42501', null, 'A cannot insert an exam (no manual exams yet)');
select throws_ok($$update public.exams set registered = true$$, '42501', null, 'A cannot update exams');
select throws_ok($$delete from public.exams$$, '42501', null, 'A cannot delete exams');

-- calendar_markers
select results_eq('select id from public.calendar_markers', $$values ('90000000-0000-0000-0000-00000000000a'::uuid)$$, 'A selects only own markers');
select throws_ok($$insert into public.calendar_markers (user_id, source_uid, kind, title, starts_at, ends_at) values ('00000000-0000-0000-0000-00000000000a', 'y2', 'holiday', 't', now(), now())$$,
  '42501', null, 'A cannot insert a marker');
select throws_ok($$update public.calendar_markers set title = 'x'$$, '42501', null, 'A cannot update markers');
select throws_ok($$delete from public.calendar_markers$$, '42501', null, 'A cannot delete markers');

-- A still sees the new courses.term_id column on own courses
select results_eq($$select term_id from public.courses$$, $$values ('e0000000-0000-0000-0000-00000000000a'::uuid)$$, 'A reads term_id on own course');

-- cascades (as superuser) -----------------------------------------------------
reset role;
delete from public.terms where id = 'e0000000-0000-0000-0000-00000000000a';
select results_eq(
  $$select term_id, name from public.courses where id = 'c0000000-0000-0000-0000-00000000000a'$$,
  $$values (null::uuid, 'Course A'::text)$$,
  'deleting a term sets the course''s term_id to null and keeps the course');
delete from public.calendar_sources where id = '50000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from public.class_sessions where user_id = '00000000-0000-0000-0000-00000000000a'), 0,
  'deleting a source cascades to its class sessions');
delete from public.courses where id = 'c0000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from public.course_aliases where user_id = '00000000-0000-0000-0000-00000000000a'), 0,
  'deleting a course cascades to its aliases');
select is((select count(*)::int from public.exams where user_id = '00000000-0000-0000-0000-00000000000a'), 0,
  'deleting a course cascades to its exams');
select is((select count(*)::int from public.calendar_markers where user_id = '00000000-0000-0000-0000-00000000000a'), 1,
  'markers do not depend on courses');
select is((select count(*)::int from public.class_sessions where user_id = '00000000-0000-0000-0000-00000000000b'), 1,
  'B''s rows are untouched');

select * from finish();
rollback;
