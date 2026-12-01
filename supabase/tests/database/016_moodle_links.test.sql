begin;
select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test');
insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il');

create function pg_temp.item(uid text, url text, curl text, title text default 'מטלה')
returns jsonb language sql as $$
  select jsonb_build_object(
    'sourceUid', uid, 'kind', 'assignment', 'title', title, 'dueAt', now() + interval '3 days',
    'url', url,
    'course', jsonb_build_object('code', '11129', 'rawCode', '2027_1_6_11129', 'name', 'טורים',
      'color', '#1d4ed8', 'url', curl))
$$;

create function pg_temp.sync(items jsonb) returns jsonb
  language sql as $$
  select public.apply_moodle_sync('50000000-0000-0000-0000-00000000000a', items, 0)
$$;

set local role service_role;

-- 1. insert writes both links -------------------------------------------------
select is(
  pg_temp.sync(jsonb_build_array(pg_temp.item('1@moodle27.braude.ac.il',
    'https://moodle27.braude.ac.il/calendar/view.php?view=day&time=1#event_1',
    'https://moodle27.braude.ac.il/course/view.php?name=a'))) ->> 'added',
  '1', 'one item added');
select is(
  (select moodle_url from public.assignments where source_uid = '1@moodle27.braude.ac.il'),
  'https://moodle27.braude.ac.il/calendar/view.php?view=day&time=1#event_1',
  'the assignment link is written on insert');
select is(
  (select moodle_url from public.courses where code = '11129'),
  'https://moodle27.braude.ac.il/course/view.php?name=a',
  'the course link is written on insert');

-- 2. a link-only change is written but not counted as updated -----------------
select is(
  pg_temp.sync(jsonb_build_array(pg_temp.item('1@moodle27.braude.ac.il',
    'https://moodle27.braude.ac.il/mod/assign/view.php?id=9',
    'https://moodle27.braude.ac.il/course/view.php?name=b'))),
  '{"added":0,"updated":0,"dueChanged":0,"missingFlagged":0,"skipped":0,"seen":1}'::jsonb,
  'a link-only change does not count as updated');
select is(
  (select moodle_url from public.assignments where source_uid = '1@moodle27.braude.ac.il'),
  'https://moodle27.braude.ac.il/mod/assign/view.php?id=9', 'the assignment link follows Moodle');
select is(
  (select moodle_url from public.courses where code = '11129'),
  'https://moodle27.braude.ac.il/course/view.php?name=b', 'the course link follows Moodle');

-- 3. an item without links keeps the course link, follows Moodle for the assignment
select pg_temp.sync(jsonb_build_array(pg_temp.item('1@moodle27.braude.ac.il', null, null)));
select is(
  (select moodle_url from public.courses where code = '11129'),
  'https://moodle27.braude.ac.il/course/view.php?name=b', 'a missing course link never clears one');
select is(
  (select moodle_url from public.assignments where source_uid = '1@moodle27.braude.ac.il'),
  null, 'a missing assignment link is stored as null');

-- 4. links off the Moodle origin are dropped, not stored, and do not fail the sync
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('2@moodle27.braude.ac.il', 'javascript:alert(1)', 'https://evil.com/x', 'ב'),
    pg_temp.item('3@moodle27.braude.ac.il', 'https://moodle27.braude.ac.il.evil.com/x', null, 'ג'),
    pg_temp.item('4@moodle27.braude.ac.il', 'https://moodle27.braude.ac.il@evil.com/x', null, 'ד'),
    pg_temp.item('5@moodle27.braude.ac.il', 'http://moodle27.braude.ac.il/x', null, 'ה'))) ->> 'added',
  '4', 'items with bad links are still added');
select is(
  (select count(*)::int from public.assignments
   where source_uid in ('2@moodle27.braude.ac.il', '3@moodle27.braude.ac.il',
     '4@moodle27.braude.ac.il', '5@moodle27.braude.ac.il') and moodle_url is null),
  4, 'every bad assignment link is stored as null');
select is(
  (select moodle_url from public.courses where code = '11129'),
  'https://moodle27.braude.ac.il/course/view.php?name=b', 'a bad course link is ignored');

-- 5. the check constraints guard direct writes --------------------------------
select throws_ok(
  $$update public.courses set moodle_url = 'javascript:alert(1)' where code = '11129'$$,
  '23514', null, 'courses.moodle_url rejects a non-Moodle URL');
select throws_ok(
  $$update public.assignments set moodle_url = 'https://evil.com/' where source_uid = '1@moodle27.braude.ac.il'$$,
  '23514', null, 'assignments.moodle_url rejects a non-Moodle URL');
select throws_ok(
  $$insert into public.assignments (user_id, source, kind, title, due_at, moodle_url, course_id)
    select '00000000-0000-0000-0000-00000000000a', 'manual', 'assignment', 'x', now(),
      'https://moodle27.braude.ac.il/', (select id from public.courses where code = '11129')$$,
  '23514', null, 'a manual item cannot carry a Moodle link');

-- 6. students cannot write the assignment link; manual items get none ----------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok(
  $$update public.assignments set moodle_url = 'https://moodle27.braude.ac.il/x' where source_uid = '1@moodle27.braude.ac.il'$$,
  '42501', null, 'authenticated cannot update assignments.moodle_url');
select is(
  (select moodle_url from public.assignments where source_uid = '2@moodle27.braude.ac.il'),
  null, 'authenticated can read assignments.moodle_url');
select is(
  (select moodle_url from public.assignments
   where id = public.create_manual_item((select id from public.courses where code = '11129'), 'assignment', 'ידני', now() + interval '1 day', gen_random_uuid())),
  null, 'a manual item has no Moodle link');

select * from finish();
rollback;
