begin;
select plan(30);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

insert into public.practice_sheets (id, user_id, course_id, label, updated_at) values
  ('d0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'B sheet', '2020-01-01');

-- privileges (superuser, before impersonation) --------------------------------
select table_privs_are('public', 'practice_sheets', 'anon', array[]::text[], 'anon has no privileges on practice_sheets');
select table_privs_are('public', 'practice_sheets', 'authenticated', array['SELECT', 'DELETE'],
  'authenticated has only table-level SELECT and DELETE on practice_sheets');
select column_privs_are('public', 'practice_sheets', 'user_id', 'authenticated', array['SELECT'],
  'user_id is neither insertable nor updatable');
select column_privs_are('public', 'practice_sheets', 'course_id', 'authenticated', array['INSERT', 'SELECT'],
  'course_id is insertable, not updatable');
select column_privs_are('public', 'practice_sheets', 'label', 'authenticated', array['INSERT', 'SELECT', 'UPDATE'],
  'label is insertable and updatable');
select column_privs_are('public', 'practice_sheets', 'done_at', 'authenticated', array['SELECT', 'UPDATE'],
  'done_at is updatable, not insertable');

-- set_updated_at and the label check (superuser) -------------------------------
update public.practice_sheets set label = 'B sheet 2' where id = 'd0000000-0000-0000-0000-00000000000b';
select ok((select updated_at > '2020-01-01' from public.practice_sheets where id = 'd0000000-0000-0000-0000-00000000000b'),
  'set_updated_at bumps updated_at on update');
select throws_ok(
  $$insert into public.practice_sheets (user_id, course_id, label) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', '   ')$$,
  '23514', null, 'a blank label is refused');
select throws_ok(
  $$insert into public.practice_sheets (user_id, course_id, label) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', repeat('x', 121))$$,
  '23514', null, 'a label longer than 120 is refused');
select throws_ok(
  $$insert into public.practice_sheets (user_id, course_id, label) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000b', 'x')$$,
  '23503', null, 'composite FK rejects a sheet on another user''s course');

-- Impersonate user A ------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok(
  $$insert into public.practice_sheets (course_id, label, sort, client_request_id)
    values ('c0000000-0000-0000-0000-00000000000a', 'דף 1', 1, 'e0000000-0000-0000-0000-00000000000a')$$,
  'A inserts an own sheet without naming user_id');
select results_eq(
  $$select user_id, label, sort, done_at is not null, available_from = (now() at time zone 'Asia/Jerusalem')::date
    from public.practice_sheets$$,
  $$values ('00000000-0000-0000-0000-00000000000a'::uuid, 'דף 1'::text, 1, true, true)$$,
  'user_id defaults to auth.uid(), available_from to today in Israel, and the sheet is recorded as done now');
select throws_ok(
  $$insert into public.practice_sheets (course_id, label, client_request_id)
    values ('c0000000-0000-0000-0000-00000000000a', 'דף 1 שוב', 'e0000000-0000-0000-0000-00000000000a')$$,
  '23505', null, 'the same client_request_id cannot make a second sheet');
select throws_ok(
  $$insert into public.practice_sheets (user_id, course_id, label) values ('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'Evil')$$,
  '42501', null, 'A cannot insert a sheet with B''s user_id');
select throws_ok(
  $$insert into public.practice_sheets (user_id, course_id, label) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'x')$$,
  '42501', null, 'A cannot name user_id even for themself');
select throws_ok(
  $$insert into public.practice_sheets (course_id, label) values ('c0000000-0000-0000-0000-00000000000b', 'Link')$$,
  '23503', null, 'A cannot put a sheet on B''s course');
select throws_ok(
  $$insert into public.practice_sheets (course_id, label, done_at) values ('c0000000-0000-0000-0000-00000000000a', 'x', now())$$,
  '42501', null, 'A cannot insert a sheet already done');
select isnt_empty(
  $$update public.practice_sheets set label = 'דף 1א', sort = 2, done_at = now()
    where client_request_id = 'e0000000-0000-0000-0000-00000000000a' returning 1$$,
  'A updates label, sort and done_at on an own sheet');
select throws_ok(
  $$update public.practice_sheets set course_id = 'c0000000-0000-0000-0000-00000000000a' where client_request_id = 'e0000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot move a sheet to another course directly');
select throws_ok(
  $$update public.practice_sheets set user_id = '00000000-0000-0000-0000-00000000000b'$$,
  '42501', null, 'A cannot change user_id');

-- B's sheet is invisible and untouchable
select is_empty($$select 1 from public.practice_sheets where user_id = '00000000-0000-0000-0000-00000000000b'$$,
  'A cannot see B''s sheet');
select results_eq('select count(*)::int from public.practice_sheets', $$values (1)$$, 'A sees exactly one sheet');
select is_empty($$update public.practice_sheets set label = 'x' where id = 'd0000000-0000-0000-0000-00000000000b' returning 1$$,
  'A cannot update B''s sheet');
select is_empty($$delete from public.practice_sheets where id = 'd0000000-0000-0000-0000-00000000000b' returning 1$$,
  'A cannot delete B''s sheet');
select isnt_empty($$delete from public.practice_sheets where client_request_id = 'e0000000-0000-0000-0000-00000000000a' returning 1$$,
  'A deletes an own sheet');

reset role;
select results_eq(
  $$select label from public.practice_sheets where id = 'd0000000-0000-0000-0000-00000000000b'$$,
  $$values ('B sheet 2'::text)$$, 'B''s sheet is untouched');
select is((select count(*)::int from public.practice_sheets where user_id = '00000000-0000-0000-0000-00000000000a'), 0,
  'A''s sheet was deleted');

-- anon and a session without a user ---------------------------------------------
set local role anon;
select throws_ok($$select 1 from public.practice_sheets$$, '42501', null, 'anon cannot read sheets');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$insert into public.practice_sheets (course_id, label) values ('c0000000-0000-0000-0000-00000000000a', 'x')$$,
  '42501', null, 'a session without a user cannot insert (user_id is null, RLS refuses)');

-- deleting a course cascades to its sheets
reset role;
delete from public.courses where id = 'c0000000-0000-0000-0000-00000000000b';
select is((select count(*)::int from public.practice_sheets where course_id = 'c0000000-0000-0000-0000-00000000000b'), 0, 'deleting a course cascades to its sheets');

select * from finish();
rollback;
