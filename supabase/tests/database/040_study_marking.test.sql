-- Marking study time: "למדתי" / "לא הספקתי", and the make-up copy of a missed one (ADR-0020).
begin;
select plan(38);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'קורס', '#2563eb'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'קורס', '#2563eb');

-- Jerusalem's own "now": the day and the hour the functions compare with.
create temp table t as select (now() at time zone 'Asia/Jerusalem')::date as today;
grant select on t to authenticated;

insert into public.study_allocations (id, user_id, course_id, day, duration_minutes, start_time, kind, note) values
  -- A: yesterday at 10:00 (started), tomorrow (not started), yesterday with no hour, and two more of yesterday.
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', (select today - 1 from t), 90, '10:00', 'lecture', 'הרצאה 5'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', (select today + 1 from t), 60, '10:00', 'study', null),
  ('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', (select today - 1 from t), 60, null, 'study', null),
  ('a0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', (select today - 1 from t), 60, '12:00', 'study', null),
  -- Today with no hour: started with the day itself.
  ('a0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', (select today from t), 30, null, 'study', null),
  -- B: yesterday.
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', (select today - 1 from t), 60, '10:00', 'study', null);

select is((select count(*)::int from public.study_allocations where outcome is not null or makeup_of is not null), 0, 'existing rows stay unmarked');
select throws_ok($$update public.study_allocations set outcome = 'maybe' where id = 'a0000000-0000-0000-0000-000000000001'$$, '23514', null, 'outcome is done, missed or empty');
select throws_ok($$update public.study_allocations set makeup_of = id where id = 'a0000000-0000-0000-0000-000000000001'$$, '23514', null, 'a row is never its own make-up');

select function_privs_are('public', 'mark_allocation', array['uuid', 'text', 'date', 'time without time zone'], 'authenticated', array['EXECUTE'], 'the student marks');
select function_privs_are('public', 'mark_allocation', array['uuid', 'text', 'date', 'time without time zone'], 'anon', array[]::text[], 'anon does not');
select function_privs_are('public', 'unmark_allocation', array['uuid'], 'authenticated', array['EXECUTE'], 'the student unmarks');
select function_privs_are('public', 'unmark_allocation', array['uuid'], 'anon', array[]::text[], 'anon does not');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- Another student's row ---------------------------------------------------------------------------
select throws_ok($$select public.mark_allocation('b0000000-0000-0000-0000-000000000001', 'done')$$, 'P0002', null, 'A does not mark a row of B');
select throws_ok($$select public.unmark_allocation('b0000000-0000-0000-0000-000000000001')$$, 'P0002', null, 'A does not unmark a row of B');
select throws_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes, makeup_of)
    values ('c0000000-0000-0000-0000-00000000000a', (select today + 1 from t), 60, 'b0000000-0000-0000-0000-000000000001')$$,
  '23503', null, 'A does not point a make-up at a row of B');

-- What may be marked ------------------------------------------------------------------------------
select throws_ok($$select public.mark_allocation('a0000000-0000-0000-0000-000000000002', 'done')$$, 'SM001', null, 'study time that has not started is not marked');
select throws_ok($$select public.mark_allocation('a0000000-0000-0000-0000-000000000001', 'later')$$, '22023', null, 'only done or missed');
select throws_ok($$select public.mark_allocation('a0000000-0000-0000-0000-000000000001', 'done', (select today + 1 from t), '14:15')$$, '22023', null, 'a make-up goes only with missed');
select throws_ok($$select public.mark_allocation('a0000000-0000-0000-0000-000000000001', 'missed', null, '14:15')$$, '22023', null, 'a make-up hour needs a day');
select throws_ok($$select public.mark_allocation('a0000000-0000-0000-0000-000000000001', 'missed', (select today - 1 from t), '14:15')$$, 'SM004', null, 'a make-up is not set in the past');
select is((select outcome from public.study_allocations where id = 'a0000000-0000-0000-0000-000000000001'), null, 'and the refused mark left the row unmarked');

select is(public.mark_allocation('a0000000-0000-0000-0000-000000000005', 'done'), null, 'today with no hour has started: marked done, no make-up');
select is((select outcome from public.study_allocations where id = 'a0000000-0000-0000-0000-000000000005'), 'done', 'the mark is saved');

-- Missed, with a make-up --------------------------------------------------------------------------
create temp table made as select public.mark_allocation('a0000000-0000-0000-0000-000000000001', 'missed', (select today + 1 from t), '14:15') as id;
select isnt((select id from made), null, 'missed with a time answers the make-up''s id');
select is((select outcome from public.study_allocations where id = 'a0000000-0000-0000-0000-000000000001'), 'missed', 'the original is marked missed, where it was');
select results_eq(
  $$select course_id, day, start_time, duration_minutes, kind, note, outcome, makeup_of from public.study_allocations where id = (select id from made)$$,
  $$select 'c0000000-0000-0000-0000-00000000000a'::uuid, (select today + 1 from t), '14:15'::time, 90, 'lecture', 'הרצאה 5', null::text, 'a0000000-0000-0000-0000-000000000001'::uuid$$,
  'the make-up has the same target, kind, topic and length, at the new time, unmarked');

select is(public.mark_allocation('a0000000-0000-0000-0000-000000000001', 'missed', (select today + 2 from t), '09:00'), (select id from made),
  'the same mark again answers the make-up that is there, whatever time was picked');
select is((select count(*)::int from public.study_allocations where makeup_of = 'a0000000-0000-0000-0000-000000000001'), 1, 'never two make-ups');
select throws_ok($$select public.mark_allocation('a0000000-0000-0000-0000-000000000001', 'done')$$, 'SM002', null, 'a different mark on a marked row is refused');
select is((select outcome from public.study_allocations where id = 'a0000000-0000-0000-0000-000000000001'), 'missed', 'and changes nothing');
select throws_ok(
  $$insert into public.study_allocations (course_id, day, duration_minutes, makeup_of)
    values ('c0000000-0000-0000-0000-00000000000a', (select today + 1 from t), 60, 'a0000000-0000-0000-0000-000000000001')$$,
  '23505', null, 'not through the table either');

-- Taking a mark back ------------------------------------------------------------------------------
-- The student may write outcome on their own rows directly (accepted: it is their own data).
update public.study_allocations set outcome = 'done' where id = (select id from made);
select throws_ok($$select public.unmark_allocation('a0000000-0000-0000-0000-000000000001')$$, 'SM003', null, 'a mark is not taken back while its make-up is marked');
select is((select count(*)::int from public.study_allocations where id = (select id from made) or (id = 'a0000000-0000-0000-0000-000000000001' and outcome = 'missed')), 2, 'and nothing changed');
update public.study_allocations set outcome = null where id = (select id from made);
select lives_ok($$select public.unmark_allocation('a0000000-0000-0000-0000-000000000001')$$, 'with the make-up unmarked, the mark is taken back');
select is((select outcome from public.study_allocations where id = 'a0000000-0000-0000-0000-000000000001'), null, 'the original is unmarked');
select is((select count(*)::int from public.study_allocations where id = (select id from made)), 0, 'and its make-up is gone');
select lives_ok($$select public.unmark_allocation('a0000000-0000-0000-0000-000000000001')$$, 'unmarking an unmarked row succeeds');

-- Missed with no make-up, and removing an original ------------------------------------------------
select is(public.mark_allocation('a0000000-0000-0000-0000-000000000003', 'missed'), null, 'missed with no make-up answers null');
select is((select count(*)::int from public.study_allocations where makeup_of = 'a0000000-0000-0000-0000-000000000003'), 0, 'and makes none');

create temp table made2 as select public.mark_allocation('a0000000-0000-0000-0000-000000000004', 'missed', (select today + 3 from t), null) as id;
delete from public.study_allocations where id = 'a0000000-0000-0000-0000-000000000004';
select results_eq(
  $$select makeup_of, start_time from public.study_allocations where id = (select id from made2)$$,
  $$select null::uuid, null::time$$,
  'removing the original leaves its make-up (here with no hour), no longer pointing at it');

-- The row cap: a make-up that cannot be created leaves the original unmarked ---------------------------
reset role;
delete from public.study_allocations where user_id = '00000000-0000-0000-0000-00000000000a' and id <> 'a0000000-0000-0000-0000-000000000001';
insert into public.study_allocations (user_id, course_id, day, duration_minutes)
  select '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', (select today + 5 from t), 30 from generate_series(1, 1999);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok($$select public.mark_allocation('a0000000-0000-0000-0000-000000000001', 'missed', (select today + 1 from t), '14:15')$$, '54000', null, 'at the row cap the make-up is refused');
select is((select outcome from public.study_allocations where id = 'a0000000-0000-0000-0000-000000000001'), null, 'and the original stays unmarked');

-- B, for completeness: marks their own.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is(public.mark_allocation('b0000000-0000-0000-0000-000000000001', 'done'), null, 'B marks their own row');

select * from finish();
rollback;
