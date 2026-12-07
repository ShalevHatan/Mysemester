-- The Yedion export hands out new UIDs for the same events from time to time. A sync with
-- rotated UIDs must keep one row per session and exam: past sessions are never deleted and
-- future exams are flagged, never deleted, so a UID-only identity piles up copies.
begin;
select plan(12);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.test');
insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il');

create function pg_temp.ses(uid text, at timestamptz, typ text default 'lecture') returns jsonb language sql as $$
  select jsonb_build_object(
    'sourceUid', uid, 'course', jsonb_build_object('name', 'טורים', 'nameKey', 'טורים'),
    'startsAt', at, 'endsAt', at + interval '2 hours', 'sessionType', typ,
    'lecturer', null, 'room', 'L-101', 'cancelled', false)
$$;
create function pg_temp.ex(uid text, at timestamptz) returns jsonb language sql as $$
  select jsonb_build_object(
    'sourceUid', uid, 'course', jsonb_build_object('name', 'טורים', 'nameKey', 'טורים'),
    'kind', 'moed_a', 'moed', 1, 'startsAt', at, 'endsAt', at + interval '3 hours',
    'location', 'L-200', 'registered', true)
$$;
create function pg_temp.payload(sessions jsonb, exams jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'courses', jsonb_build_array(jsonb_build_object('nameKey', 'טורים', 'name', 'טורים', 'color', '#111111')),
    'sessions', sessions, 'exams', exams, 'markers', '[]'::jsonb, 'terms', '[]'::jsonb)
$$;
-- One calendar, with every UID carrying the given prefix.
create function pg_temp.cal(p text) returns jsonb language sql as $$
  select pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses(p || 's-past', date_trunc('hour', now()) - interval '2 days'),
      pg_temp.ses(p || 's-past-tut', date_trunc('hour', now()) - interval '2 days', 'tutorial'),
      pg_temp.ses(p || 's-future', date_trunc('hour', now()) + interval '2 days')),
    jsonb_build_array(pg_temp.ex(p || 'e-future', date_trunc('hour', now()) + interval '60 days')))
$$;
create function pg_temp.ysync(p jsonb) returns jsonb language sql as $$
  select public.apply_yedion_sync('50000000-0000-0000-0000-00000000000a', p, 0)
$$;

-- Every count below is of this test's own student. The service role sees all rows, and the test
-- database is not always empty: an e2e run leaves its students there until its teardown.
create temp view my_sessions as
  select * from public.class_sessions where user_id = '00000000-0000-0000-0000-00000000000a';
create temp view my_exams as
  select * from public.exams where user_id = '00000000-0000-0000-0000-00000000000a';
grant select on my_sessions, my_exams to service_role;

set local role service_role;

select is((pg_temp.ysync(pg_temp.cal('a-'))->>'sessions')::int, 3, 'first run writes three sessions');
create temp table first_ids as
  select id from my_sessions union all select id from my_exams;

select is(
  pg_temp.ysync(pg_temp.cal('b-')),
  '{"seen":4,"sessions":0,"exams":0,"markers":0,"terms":0,"coursesCreated":0,"coursesMatched":0,"examsMissingFlagged":0,"sessionsDeleted":0,"skipped":0}'::jsonb,
  'the same calendar under new UIDs changes nothing');
select is((select count(*)::int from my_sessions), 3, 'still one row per session');
select is((select count(*)::int from my_exams), 1, 'still one row per exam');
select is((select count(*)::int from my_exams where missing_since is not null), 0, 'no exam is flagged missing');
select results_eq(
  $$select id from my_sessions union all select id from my_exams order by 1$$,
  $$select id from first_ids order by 1$$,
  'the very same rows are kept');
select results_eq(
  $$select source_uid from my_sessions order by source_uid$$,
  $$values ('b-s-future'::text), ('b-s-past'), ('b-s-past-tut')$$,
  'sessions now carry the new UIDs');
select is((select source_uid from my_exams), 'b-e-future', 'the exam now carries the new UID');

-- A third rotation, to be sure the re-keyed rows match again.
select is((pg_temp.ysync(pg_temp.cal('c-'))->>'sessions')::int, 0, 'a third rotation writes no session');
select is((select count(*)::int from my_sessions), 3, 'and adds no session row');

-- A real change still works: the future session is gone and a new one appears.
select is(
  (pg_temp.ysync(pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses('d-s-past', date_trunc('hour', now()) - interval '2 days'),
      pg_temp.ses('d-s-past-tut', date_trunc('hour', now()) - interval '2 days', 'tutorial'),
      pg_temp.ses('d-s-new', date_trunc('hour', now()) + interval '3 days')),
    jsonb_build_array(pg_temp.ex('d-e-future', date_trunc('hour', now()) + interval '60 days'))))
   - 'seen' - 'markers' - 'terms' - 'coursesCreated' - 'coursesMatched' - 'skipped'),
  '{"sessions":1,"exams":0,"examsMissingFlagged":0,"sessionsDeleted":1}'::jsonb,
  'a moved session under a new UID is one write and one delete');
select results_eq(
  $$select source_uid from my_sessions order by source_uid$$,
  $$values ('d-s-new'::text), ('d-s-past'), ('d-s-past-tut')$$,
  'the old future session is replaced, past ones are kept once');

select * from finish();
rollback;
