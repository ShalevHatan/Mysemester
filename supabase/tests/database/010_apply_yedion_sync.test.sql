begin;
select plan(45);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il'),
  ('50000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il'),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'yedion', 'info.braude.ac.il');

-- A already has a Moodle course 'טורים' (with its Moodle alias).
-- B has a Moodle alias 'בינה': it must never match A's Yedion course.
insert into public.courses (id, user_id, code, raw_code, name, color) values
  ('c0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', '11129', '2027_1_6_11129', 'טורים', '#1d4ed8'),
  ('c0000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '61775', '2027_1_6_61775', 'בינה', '#1d4ed8');
insert into public.course_aliases (user_id, course_id, source, raw_name, name_key, confirmed) values
  ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a1', 'moodle', 'טורים', 'טורים', true),
  ('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-0000000000b1', 'moodle', 'בינה', 'בינה', true);

-- T1 = [today - 30, today + 60], T2 = [today + 61, today + 150].
create function pg_temp.ses(uid text, key text, at timestamptz) returns jsonb language sql as $$
  select jsonb_build_object(
    'sourceUid', uid, 'course', jsonb_build_object('name', key, 'nameKey', key),
    'startsAt', at, 'endsAt', at + interval '2 hours', 'sessionType', 'lecture',
    'lecturer', null, 'room', 'L-101', 'cancelled', false)
$$;
create function pg_temp.ex(uid text, key text, at timestamptz, loc text default 'L-200') returns jsonb language sql as $$
  select jsonb_build_object(
    'sourceUid', uid, 'course', jsonb_build_object('name', key, 'nameKey', key),
    'kind', 'moed_a', 'moed', 1, 'startsAt', at, 'endsAt', at + interval '3 hours',
    'location', loc, 'registered', true)
$$;
create function pg_temp.payload(sessions jsonb, exams jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'courses', jsonb_build_array(
      jsonb_build_object('nameKey', 'טורים', 'name', 'טורים', 'color', '#111111'),
      jsonb_build_object('nameKey', 'בינה', 'name', 'בינה', 'color', '#222222'),
      jsonb_build_object('nameKey', 'ריק', 'name', 'ריק', 'color', '#333333')),
    'sessions', sessions,
    'exams', exams,
    'markers', jsonb_build_array(
      jsonb_build_object('sourceUid', 'm1', 'kind', 'holiday', 'title', 'חג',
        'startsAt', now() + interval '10 days', 'endsAt', now() + interval '11 days'),
      jsonb_build_object('sourceUid', 'm2', 'kind', 'term_start', 'title', 'שבוע תחילת סמסטר א',
        'startsAt', now() - interval '30 days', 'endsAt', now() - interval '29 days')),
    'terms', jsonb_build_array(
      jsonb_build_object('label', 'סמסטר א', 'startsOn', current_date - 30, 'endsOn', current_date + 60),
      jsonb_build_object('label', 'סמסטר ב', 'startsOn', current_date + 61, 'endsOn', current_date + 150)))
$$;
-- The full v1 payload: s1 future + s2 past ('טורים', in T1), s3 + s4 ('בינה', in T2);
-- e1 'טורים' in T2, e2 'בינה' past (T1), e3 'ריק' far future (no term).
create function pg_temp.v1() returns jsonb language sql as $$
  select pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses('s1', 'טורים', now() + interval '1 day'),
      pg_temp.ses('s2', 'טורים', now() - interval '2 days'),
      pg_temp.ses('s3', 'בינה', now() + interval '70 days'),
      pg_temp.ses('s4', 'בינה', now() + interval '71 days')),
    jsonb_build_array(
      pg_temp.ex('e1', 'טורים', now() + interval '65 days'),
      pg_temp.ex('e2', 'בינה', now() - interval '5 days'),
      pg_temp.ex('e3', 'ריק', now() + interval '400 days')))
$$;
create function pg_temp.ysync(p jsonb, skipped int default 0) returns jsonb language sql as $$
  select public.apply_yedion_sync('50000000-0000-0000-0000-00000000000a', p, skipped)
$$;
create function pg_temp.course_of(k text) returns uuid language sql as $$
  select course_id from public.course_aliases
  where user_id = '00000000-0000-0000-0000-00000000000a' and source = 'yedion' and name_key = k
$$;
create function pg_temp.rowcounts() returns int[] language sql as $$
  select array[
    (select count(*)::int from public.courses where user_id = '00000000-0000-0000-0000-00000000000a'),
    (select count(*)::int from public.course_aliases where user_id = '00000000-0000-0000-0000-00000000000a'),
    (select count(*)::int from public.class_sessions where user_id = '00000000-0000-0000-0000-00000000000a'),
    (select count(*)::int from public.exams where user_id = '00000000-0000-0000-0000-00000000000a'),
    (select count(*)::int from public.calendar_markers where user_id = '00000000-0000-0000-0000-00000000000a'),
    (select count(*)::int from public.terms where user_id = '00000000-0000-0000-0000-00000000000a')]
$$;

-- privileges ----------------------------------------------------------------------
select function_privs_are('public', 'apply_yedion_sync', array['uuid', 'jsonb', 'integer'], 'anon', array[]::text[],
  'anon cannot execute apply_yedion_sync');
select function_privs_are('public', 'apply_yedion_sync', array['uuid', 'jsonb', 'integer'], 'authenticated', array[]::text[],
  'authenticated cannot execute apply_yedion_sync');
select function_privs_are('public', 'apply_yedion_sync', array['uuid', 'jsonb', 'integer'], 'service_role', array['EXECUTE'],
  'service_role can execute apply_yedion_sync');
select is(
  (select prosecdef from pg_proc where oid = 'public.apply_yedion_sync(uuid, jsonb, int)'::regprocedure),
  false, 'apply_yedion_sync is security invoker');

set local role service_role;

-- refusals --------------------------------------------------------------------------
select throws_ok(
  $$select public.apply_yedion_sync('50000000-0000-0000-0000-0000000000a2', pg_temp.v1(), 0)$$,
  'P0002', null, 'a Moodle source is not a Yedion source');
select throws_ok(
  $$select public.apply_yedion_sync('50000000-0000-0000-0000-0000000000ff', pg_temp.v1(), 0)$$,
  'P0002', null, 'an unknown source is an error');
select throws_ok(
  $$select pg_temp.ysync('[]'::jsonb)$$,
  '22023', null, 'a payload that is not an object is refused');
select throws_ok(
  $$select pg_temp.ysync(pg_temp.v1() || jsonb_build_object('sessions',
      jsonb_build_array(pg_temp.ses('sx', 'לא ידוע', now()))))$$,
  '22023', null, 'a session whose course is not in courses is refused');
select throws_ok(
  $$select pg_temp.ysync(pg_temp.v1() || jsonb_build_object('courses',
      (pg_temp.v1()->'courses') #- '{0,color}'))$$,
  '22023', null, 'a course without a color is refused');
select is(pg_temp.rowcounts(), array[1, 1, 0, 0, 0, 0], 'refusals wrote nothing');

-- 1. first run ------------------------------------------------------------------------
select is(
  pg_temp.ysync(pg_temp.v1(), 2),
  '{"seen":9,"sessions":4,"exams":3,"markers":2,"terms":2,"coursesCreated":2,"coursesMatched":1,"examsMissingFlagged":0,"sessionsDeleted":0,"skipped":2}'::jsonb,
  'first run writes everything and echoes skipped');
select is(pg_temp.course_of('טורים'), 'c0000000-0000-0000-0000-0000000000a1'::uuid,
  'the Yedion name matches the existing Moodle course by name_key');
select is((select confirmed from public.course_aliases
           where course_id = 'c0000000-0000-0000-0000-0000000000a1' and source = 'yedion'), true,
  'a name match is recorded as a confirmed Yedion alias');
select is(
  (select count(*)::int from public.class_sessions where course_id = 'c0000000-0000-0000-0000-0000000000a1'), 2,
  'its sessions hang off the Moodle course, no duplicate course');
select results_eq(
  $$select c.code, c.name, c.color, a.confirmed from public.courses c
    join public.course_aliases a on a.course_id = c.id and a.source = 'yedion'
    where c.id = pg_temp.course_of('בינה')$$,
  $$values (null::text, 'בינה'::text, '#222222'::text, false)$$,
  'a new course has no code, the payload color, and an unconfirmed alias');
select isnt(pg_temp.course_of('בינה'), 'c0000000-0000-0000-0000-0000000000b1'::uuid,
  'another user''s Moodle alias never matches');
select is(pg_temp.rowcounts(), array[3, 4, 4, 3, 2, 2], 'row counts after the first run');
select is(
  (select count(*)::int from public.class_sessions
   where user_id = '00000000-0000-0000-0000-00000000000a' and source_id = '50000000-0000-0000-0000-00000000000a'), 4,
  'every session is linked to the source');
select results_eq(
  $$select label, starts_on, ends_on from public.terms where user_id = '00000000-0000-0000-0000-00000000000a' order by starts_on$$,
  $$values ('סמסטר א'::text, current_date - 30, current_date + 60), ('סמסטר ב', current_date + 61, current_date + 150)$$,
  'terms are written');

-- 2. term_id by majority ------------------------------------------------------------
select is((select t.label from public.courses c join public.terms t on t.id = c.term_id
           where c.id = 'c0000000-0000-0000-0000-0000000000a1'), 'סמסטר א',
  'two sessions in T1 beat one exam in T2');
select is((select t.label from public.courses c join public.terms t on t.id = c.term_id
           where c.id = pg_temp.course_of('בינה')), 'סמסטר ב',
  'two sessions in T2 beat one exam in T1');
select is((select term_id from public.courses where id = pg_temp.course_of('ריק')), null,
  'a course with nothing inside a term keeps term_id null');

-- 3. identical second run: no changes ---------------------------------------------------
select is(
  pg_temp.ysync(pg_temp.v1()),
  '{"seen":9,"sessions":0,"exams":0,"markers":0,"terms":0,"coursesCreated":0,"coursesMatched":0,"examsMissingFlagged":0,"sessionsDeleted":0,"skipped":0}'::jsonb,
  'an identical second run counts nothing but seen');
select is(pg_temp.rowcounts(), array[3, 4, 4, 3, 2, 2], 'row counts are unchanged');

-- 4. a moved exam updates the same row ---------------------------------------------------
create temp table e1_before as select id from public.exams where source_uid = 'e1';
select is(
  (pg_temp.ysync(pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses('s1', 'טורים', now() + interval '1 day'),
      pg_temp.ses('s2', 'טורים', now() - interval '2 days'),
      pg_temp.ses('s3', 'בינה', now() + interval '70 days'),
      pg_temp.ses('s4', 'בינה', now() + interval '71 days')),
    jsonb_build_array(
      pg_temp.ex('e1', 'טורים', now() + interval '66 days', 'L-300'),
      pg_temp.ex('e2', 'בינה', now() - interval '5 days'),
      pg_temp.ex('e3', 'ריק', now() + interval '400 days'))))->>'exams')::int,
  1, 'a moved exam counts as one exam write');
select results_eq(
  $$select id, starts_at, location from public.exams where source_uid = 'e1'$$,
  $$select id, now() + interval '66 days', 'L-300'::text from e1_before$$,
  'the same exam row has the new time and location');
select is((select count(*)::int from public.exams where user_id = '00000000-0000-0000-0000-00000000000a'), 3,
  'no exam was added');

-- 5. gone from the calendar: future flagged/deleted, past left alone --------------------
select is(
  pg_temp.ysync(pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses('s3', 'בינה', now() + interval '70 days'),
      pg_temp.ses('s4', 'בינה', now() + interval '71 days')),
    jsonb_build_array(
      pg_temp.ex('e1', 'טורים', now() + interval '66 days', 'L-300')))),
  '{"seen":5,"sessions":0,"exams":0,"markers":0,"terms":0,"coursesCreated":0,"coursesMatched":0,"examsMissingFlagged":1,"sessionsDeleted":1,"skipped":0}'::jsonb,
  'one future exam flagged, one future session deleted');
select results_eq(
  $$select source_uid, missing_since from public.exams where user_id = '00000000-0000-0000-0000-00000000000a' order by source_uid$$,
  $$values ('e1'::text, null::timestamptz), ('e2', null), ('e3', now())$$,
  'the future missing exam has missing_since; the past one is not flagged');
select results_eq(
  $$select source_uid from public.class_sessions where user_id = '00000000-0000-0000-0000-00000000000a' order by source_uid$$,
  $$values ('s2'::text), ('s3'), ('s4')$$,
  'the future missing session is deleted; the past one stays');
select is(
  (pg_temp.ysync(pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses('s3', 'בינה', now() + interval '70 days'),
      pg_temp.ses('s4', 'בינה', now() + interval '71 days')),
    jsonb_build_array(
      pg_temp.ex('e1', 'טורים', now() + interval '66 days', 'L-300'))))->>'examsMissingFlagged')::int,
  0, 'an already-flagged exam is not counted again');

-- 6. a returning exam is cleared ------------------------------------------------------------
select is(
  (pg_temp.ysync(pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses('s3', 'בינה', now() + interval '70 days'),
      pg_temp.ses('s4', 'בינה', now() + interval '71 days')),
    jsonb_build_array(
      pg_temp.ex('e1', 'טורים', now() + interval '66 days', 'L-300'),
      pg_temp.ex('e3', 'ריק', now() + interval '400 days'))))->>'examsMissingFlagged')::int,
  0, 'nothing is flagged when the exam returns');
select is((select missing_since from public.exams where source_uid = 'e3'), null,
  'a returning exam has missing_since cleared');

-- 7. markers are replaced as a whole ----------------------------------------------------------
select is(
  (pg_temp.ysync(pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses('s3', 'בינה', now() + interval '70 days'),
      pg_temp.ses('s4', 'בינה', now() + interval '71 days')),
    jsonb_build_array(
      pg_temp.ex('e1', 'טורים', now() + interval '66 days', 'L-300'),
      pg_temp.ex('e3', 'ריק', now() + interval '400 days'))) || jsonb_build_object('markers',
    jsonb_build_array(jsonb_build_object('sourceUid', 'm3', 'kind', 'holiday', 'title', 'חג אחר',
      'startsAt', now() + interval '20 days', 'endsAt', now() + interval '21 days'))))->>'markers')::int,
  3, 'two markers gone and one new count as 3 marker changes');
select results_eq(
  $$select source_uid from public.calendar_markers where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  $$values ('m3'::text)$$,
  'only the markers of the latest calendar remain');

-- 8. B is untouched -------------------------------------------------------------------------
select is((select count(*)::int from public.course_aliases where user_id = '00000000-0000-0000-0000-00000000000b'), 1,
  'B''s aliases are untouched');

-- 9. Moodle after the Yedion: the code-less course adopts the code ---------------------------
create function pg_temp.mitem(uid text, code text, cname text, key text) returns jsonb language sql as $$
  select jsonb_build_object(
    'sourceUid', uid, 'kind', 'assignment', 'title', 'מטלה', 'dueAt', now() + interval '3 days',
    'course', jsonb_build_object('code', code, 'rawCode', '2027_1_6_' || code, 'name', cname,
      'nameKey', key, 'color', '#047857'))
$$;
create temp table bina as select pg_temp.course_of('בינה') as id;
select is(
  (public.apply_moodle_sync('50000000-0000-0000-0000-0000000000a2', jsonb_build_array(
    pg_temp.mitem('u1', '61775', 'בינה', 'בינה'),
    pg_temp.mitem('u2', '11129', 'טורים', 'טורים'),
    pg_temp.mitem('u3', '99999', 'חדש', 'חדש')), 0)->>'added')::int,
  3, 'the Moodle sync adds its three assignments');
select results_eq(
  $$select c.id, c.code, c.raw_code from public.courses c where c.code = '61775'
    and c.user_id = '00000000-0000-0000-0000-00000000000a'$$,
  $$select id, '61775'::text, '2027_1_6_61775'::text from bina$$,
  'the Yedion course adopted the Moodle code and raw_code');
select is(
  (select count(*)::int from public.courses where user_id = '00000000-0000-0000-0000-00000000000a'), 4,
  'only the course with no Yedion twin was created');
select is(
  (select course_id from public.assignments where source_uid = 'u1'), (select id from bina),
  'the assignment hangs off the adopted course');
select results_eq(
  $$select source, confirmed from public.course_aliases where course_id = (select id from bina) order by source$$,
  $$values ('moodle'::text, true), ('yedion'::text, true)$$,
  'a confirmed Moodle alias is recorded, and the name match confirms the Yedion alias');
select is(
  (select count(*)::int from public.course_aliases a join public.courses c on c.id = a.course_id
   where a.source = 'moodle' and a.confirmed and c.user_id = '00000000-0000-0000-0000-00000000000a'), 3,
  'every Moodle course of A has a confirmed Moodle alias');
select is(
  (pg_temp.ysync(pg_temp.payload(
    jsonb_build_array(
      pg_temp.ses('s3', 'בינה', now() + interval '70 days'),
      pg_temp.ses('s4', 'בינה', now() + interval '71 days')),
    jsonb_build_array(
      pg_temp.ex('e1', 'טורים', now() + interval '66 days', 'L-300'),
      pg_temp.ex('e3', 'ריק', now() + interval '400 days'))))->>'coursesCreated')::int,
  0, 'the next Yedion sync still finds the adopted course');

-- an item without nameKey (the stage-2 shape) still syncs, with no alias -----------------
select is(
  (public.apply_moodle_sync('50000000-0000-0000-0000-0000000000a2', jsonb_build_array(
    pg_temp.mitem('u1', '61775', 'בינה', 'בינה'),
    pg_temp.mitem('u2', '11129', 'טורים', 'טורים'),
    pg_temp.mitem('u3', '99999', 'חדש', 'חדש'),
    pg_temp.mitem('u4', '88888', 'בלי מפתח', 'x') #- '{course,nameKey}'), 0)->>'added')::int,
  1, 'an item without nameKey is still applied');
select is(
  (select count(*)::int from public.course_aliases a join public.courses c on c.id = a.course_id
   where c.code = '88888'), 0,
  'and no alias is recorded for it');

select * from finish();
rollback;
