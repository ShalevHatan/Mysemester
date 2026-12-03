begin;
select plan(26);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test');
-- connected_at defaults to now() (the transaction start), so "now() - 1 day" is pre-connection.
insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il');

create function pg_temp.item(uid text, due timestamptz, code text default '11129',
  title text default 'מטלה', cname text default 'טורים', color text default '#1d4ed8')
returns jsonb language sql as $$
  select jsonb_build_object(
    'sourceUid', uid, 'kind', 'assignment', 'title', title, 'dueAt', due,
    'course', jsonb_build_object('code', code, 'rawCode', '2027_1_6_' || code, 'name', cname, 'color', color))
$$;

create function pg_temp.sync(items jsonb, skipped int default 0) returns jsonb
  language sql as $$
  select public.apply_moodle_sync('50000000-0000-0000-0000-00000000000a', items, skipped)
$$;

set local role service_role;

-- 1. two new items -------------------------------------------------------
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '3 days'),
    pg_temp.item('u2', now() + interval '5 days', '61181', 'מעבדה', 'פיזיקה', '#047857')), 1),
  '{"added":2,"updated":0,"dueChanged":0,"missingFlagged":0,"skipped":1,"seen":2}'::jsonb,
  'first run adds 2 and echoes skipped');
select is((select count(*)::int from public.assignments where user_id = '00000000-0000-0000-0000-00000000000a'), 2, '2 assignments');
select is((select count(*)::int from public.courses where user_id = '00000000-0000-0000-0000-00000000000a'), 2, '2 courses');
select is(
  (select count(*)::int from public.assignments where user_id = '00000000-0000-0000-0000-00000000000a'),
  2, 'user_id is derived from the source');

-- 2. same input again: nothing changes, no duplicates ------------------------
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '3 days'),
    pg_temp.item('u2', now() + interval '5 days', '61181', 'מעבדה', 'פיזיקה', '#047857'))),
  '{"added":0,"updated":0,"dueChanged":0,"missingFlagged":0,"skipped":0,"seen":2}'::jsonb,
  'second identical run adds and updates nothing');
select is((select count(*)::int from public.assignments where user_id = '00000000-0000-0000-0000-00000000000a'), 2, 'still 2 assignments');

-- 3. student fields survive a due change --------------------------------------
update public.assignments set status = 'done', est_remaining_minutes = 90, done_at = now(),
  weight = 20, target_date = current_date
  where source_uid = 'u1';
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '4 days'),
    pg_temp.item('u2', now() + interval '5 days', '61181', 'מעבדה', 'פיזיקה', '#047857'))),
  '{"added":0,"updated":1,"dueChanged":1,"missingFlagged":0,"skipped":0,"seen":2}'::jsonb,
  'a moved due date counts as updated and dueChanged');
select results_eq(
  $$select status, est_remaining_minutes, weight, target_date, done_at is not null
    from public.assignments where source_uid = 'u1'$$,
  $$values ('done'::text, 90, 20::numeric, current_date, true)$$,
  'student fields are untouched');
select results_eq(
  $$select due_at, previous_due_at, due_changed_at from public.assignments where source_uid = 'u1'$$,
  $$values (now() + interval '4 days', now() + interval '3 days', now())$$,
  'previous_due_at keeps the old date and due_changed_at is stamped');

-- 4. title change only: updated, not dueChanged ------------------------------
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '4 days', '11129', 'מטלה מתוקנת'),
    pg_temp.item('u2', now() + interval '5 days', '61181', 'מעבדה', 'פיזיקה', '#047857'))),
  '{"added":0,"updated":1,"dueChanged":0,"missingFlagged":0,"skipped":0,"seen":2}'::jsonb,
  'a title change counts as updated only');

-- 5. a past new item is pre_connection; existing ones are not ------------------
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '4 days', '11129', 'מטלה מתוקנת'),
    pg_temp.item('u2', now() + interval '5 days', '61181', 'מעבדה', 'פיזיקה', '#047857'),
    pg_temp.item('u3', now() - interval '1 day'))),
  '{"added":1,"updated":0,"dueChanged":0,"missingFlagged":0,"skipped":0,"seen":3}'::jsonb,
  'a past item is added');
select results_eq(
  $$select source_uid, pre_connection from public.assignments where user_id = '00000000-0000-0000-0000-00000000000a' order by source_uid$$,
  $$values ('u1'::text, false), ('u2', false), ('u3', true)$$,
  'pre_connection only on the new item due before connected_at');

-- 6. missing items: future flagged, past left alone, never deleted -------------
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '4 days', '11129', 'מטלה מתוקנת'))),
  '{"added":0,"updated":0,"dueChanged":0,"missingFlagged":1,"skipped":0,"seen":1}'::jsonb,
  'one future item is flagged missing');
select results_eq(
  $$select source_uid, missing_since from public.assignments where user_id = '00000000-0000-0000-0000-00000000000a' order by source_uid$$,
  $$values ('u1'::text, null::timestamptz), ('u2', now()), ('u3', null)$$,
  'future missing item gets missing_since; past missing item stays unmarked');
select is((select count(*)::int from public.assignments where user_id = '00000000-0000-0000-0000-00000000000a'), 3, 'nothing was deleted');
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '4 days', '11129', 'מטלה מתוקנת'))),
  '{"added":0,"updated":0,"dueChanged":0,"missingFlagged":0,"skipped":0,"seen":1}'::jsonb,
  'an already-flagged item is not counted again');

-- 7. a returning item is cleared -------------------------------------------------
select is(
  pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '4 days', '11129', 'מטלה מתוקנת'),
    pg_temp.item('u2', now() + interval '5 days', '61181', 'מעבדה', 'פיזיקה', '#047857'),
    pg_temp.item('u3', now() - interval '1 day'))),
  '{"added":0,"updated":0,"dueChanged":0,"missingFlagged":0,"skipped":0,"seen":3}'::jsonb,
  'a returning item is not counted as updated');
select is(
  (select missing_since from public.assignments where source_uid = 'u2'), null,
  'a returning item has missing_since cleared');

-- 8. removed items are never flagged -------------------------------------------
update public.assignments set removed_at = now() where source_uid = 'u2';
select is(
  (pg_temp.sync(jsonb_build_array(pg_temp.item('u1', now() + interval '4 days', '11129', 'מטלה מתוקנת')))->>'missingFlagged')::int,
  0, 'a removed item is not flagged missing');

-- 9. courses: only name and raw_code change; color is set once --------------------
select is(
  (pg_temp.sync(jsonb_build_array(
    pg_temp.item('u1', now() + interval '4 days', '11129', 'מטלה מתוקנת', 'טורים והתמרות', '#b91c1c')))->>'updated')::int,
  0, 'a course rename does not count as an assignment update');
select results_eq(
  $$select name, color from public.courses where code = '11129'$$,
  $$values ('טורים והתמרות'::text, '#1d4ed8'::text)$$,
  'course name follows Moodle; the color chosen at creation stays');

-- 9b. seen counts the input, so an empty export is visible in sync_runs ----------
select is(
  (pg_temp.sync('[]'::jsonb)->>'seen')::int,
  0, 'an empty export reports seen 0');

-- 10. unknown source -------------------------------------------------------------
select throws_ok(
  $$select public.apply_moodle_sync('50000000-0000-0000-0000-0000000000ff', '[]'::jsonb, 0)$$,
  'P0002', null, 'an unknown source is an error');

-- 11. privileges -------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok(
  $$select public.apply_moodle_sync('50000000-0000-0000-0000-00000000000a', '[]'::jsonb, 0)$$,
  '42501', null, 'authenticated cannot execute apply_moodle_sync, even for an own source');

reset role;
set local role anon;
select throws_ok(
  $$select public.apply_moodle_sync('50000000-0000-0000-0000-00000000000a', '[]'::jsonb, 0)$$,
  '42501', null, 'anon cannot execute apply_moodle_sync');

reset role;
select is(
  (select prosecdef from pg_proc where oid = 'public.apply_moodle_sync(uuid, jsonb, int)'::regprocedure),
  false, 'apply_moodle_sync is security invoker');

select * from finish();
rollback;
