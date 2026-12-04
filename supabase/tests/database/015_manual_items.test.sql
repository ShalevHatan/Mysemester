begin;
select plan(37);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Course A1', '#112233'),
  ('c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'Course A2', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

insert into public.assignments (id, user_id, course_id, source, source_uid, kind, title, due_at) values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a1', 'moodle', 'uid-a', 'assignment', 'Moodle A', '2030-01-01'),
  ('a0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'manual', null, 'assignment', 'Manual B', '2030-01-01');

-- privileges ------------------------------------------------------------------------
select function_privs_are('public', 'create_manual_item', array['uuid', 'text', 'text', 'timestamp with time zone', 'uuid', 'text', 'boolean'],
  'anon', array[]::text[], 'anon cannot execute create_manual_item');
select function_privs_are('public', 'create_manual_item', array['uuid', 'text', 'text', 'timestamp with time zone', 'uuid', 'text', 'boolean'],
  'authenticated', array['EXECUTE'], 'authenticated can execute create_manual_item');
select function_privs_are('public', 'update_manual_item', array['uuid', 'uuid', 'text', 'text', 'timestamp with time zone', 'text', 'boolean'],
  'anon', array[]::text[], 'anon cannot execute update_manual_item');
select function_privs_are('public', 'update_manual_item', array['uuid', 'uuid', 'text', 'text', 'timestamp with time zone', 'text', 'boolean'],
  'authenticated', array['EXECUTE'], 'authenticated can execute update_manual_item');
select function_privs_are('public', 'delete_manual_item', array['uuid'],
  'anon', array[]::text[], 'anon cannot execute delete_manual_item');
select function_privs_are('public', 'delete_manual_item', array['uuid'],
  'authenticated', array['EXECUTE'], 'authenticated can execute delete_manual_item');
select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('create_manual_item', 'update_manual_item', 'delete_manual_item')),
  'the manual item RPCs are security definer with an empty search_path');

-- Impersonate user A -------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- create
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-00000000000b', 'assignment', 'x', now(), null)$$,
  '42501', null, 'create on B''s course is refused');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-0000000000ff', 'assignment', 'x', now(), null)$$,
  '42501', null, 'create on an unknown course is refused');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', 'quiz_open', 'x', now(), null)$$,
  '22023', null, 'quiz_open is not a manual kind');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', null, 'x', now(), null)$$,
  '22023', null, 'a null kind is refused');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', 'assignment', '   ', now(), null)$$,
  '22023', null, 'a blank title is refused');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', 'assignment', repeat('x', 201), now(), null)$$,
  '22023', null, 'a title longer than 200 is refused');
select throws_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', 'assignment', 'x', null, null)$$,
  '22023', null, 'a null due date is refused');
select is_empty($$select 1 from public.assignments where source = 'manual'$$, 'none of the refused creates left a row');

select lives_ok(
  $$select public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', 'assignment', '  תרגיל בית 3  ',
    '2030-02-01 10:00Z', 'e0000000-0000-0000-0000-000000000001')$$,
  'A creates a manual item on an own course');
select results_eq(
  $$select course_id, source, source_uid, kind, title, due_at, is_manual_date, status, user_id
    from public.assignments where client_request_id = 'e0000000-0000-0000-0000-000000000001'$$,
  $$values ('c0000000-0000-0000-0000-0000000000a1'::uuid, 'manual'::text, null::text, 'assignment'::text, 'תרגיל בית 3'::text,
    '2030-02-01 10:00Z'::timestamptz, true, 'not_started'::text, '00000000-0000-0000-0000-00000000000a'::uuid)$$,
  'the row is manual, trimmed, with a manual date and the default status');
select is(
  public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', 'assignment', 'תרגיל בית 3', '2030-02-01 10:00Z',
    'e0000000-0000-0000-0000-000000000001'),
  (select id from public.assignments where client_request_id = 'e0000000-0000-0000-0000-000000000001'),
  'a repeated client_request_id returns the existing id');
select is((select count(*)::int from public.assignments where source = 'manual'), 1,
  'the repeated call made no second row');
select isnt(
  public.create_manual_item('c0000000-0000-0000-0000-0000000000a2', 'quiz_close', 'בוחן', '2030-03-01 10:00Z', null),
  null, 'a create without client_request_id returns a new id');
select is((select count(*)::int from public.assignments where source = 'manual'), 2, 'A now has two manual items');

-- update
select throws_ok(
  $$select public.update_manual_item('a0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a1', 'assignment', 'x', now())$$,
  '42501', null, 'update_manual_item on a Moodle item is refused');
select throws_ok(
  $$select public.update_manual_item('a0000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'assignment', 'x', now())$$,
  '42501', null, 'update_manual_item on B''s item is refused');
select throws_ok(
  format($$select public.update_manual_item(%L, 'c0000000-0000-0000-0000-00000000000b', 'assignment', 'x', now())$$,
    (select id from public.assignments where client_request_id = 'e0000000-0000-0000-0000-000000000001')),
  '42501', null, 'moving an own manual item to B''s course is refused');
select throws_ok(
  format($$select public.update_manual_item(%L, 'c0000000-0000-0000-0000-0000000000a1', 'assignment', '', now())$$,
    (select id from public.assignments where client_request_id = 'e0000000-0000-0000-0000-000000000001')),
  '22023', null, 'update with a blank title is refused');
select lives_ok(
  format($$select public.update_manual_item(%L, 'c0000000-0000-0000-0000-0000000000a2', 'quiz_close', ' עבודה ', '2030-04-01 10:00Z')$$,
    (select id from public.assignments where client_request_id = 'e0000000-0000-0000-0000-000000000001')),
  'A updates an own manual item');
select results_eq(
  $$select course_id, kind, title, due_at from public.assignments where client_request_id = 'e0000000-0000-0000-0000-000000000001'$$,
  $$values ('c0000000-0000-0000-0000-0000000000a2'::uuid, 'quiz_close'::text, 'עבודה'::text, '2030-04-01 10:00Z'::timestamptz)$$,
  'course, kind, title and due date changed');
select results_eq(
  $$select title, due_at from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'$$,
  $$values ('Moodle A'::text, '2030-01-01'::timestamptz)$$,
  'the Moodle item is unchanged');

-- delete
select throws_ok($$select public.delete_manual_item('a0000000-0000-0000-0000-00000000000a')$$,
  '42501', null, 'delete_manual_item on a Moodle item is refused');
select throws_ok($$select public.delete_manual_item('a0000000-0000-0000-0000-00000000000b')$$,
  '42501', null, 'delete_manual_item on B''s item is refused');
select lives_ok(
  format($$select public.delete_manual_item(%L)$$,
    (select id from public.assignments where client_request_id = 'e0000000-0000-0000-0000-000000000001')),
  'A deletes an own manual item');
select is((select count(*)::int from public.assignments where source = 'manual'), 1, 'one manual item left');
select isnt_empty($$select 1 from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'$$, 'the Moodle item is still there');

reset role;
select results_eq($$select title from public.assignments where id = 'a0000000-0000-0000-0000-00000000000b'$$,
  $$values ('Manual B'::text)$$, 'B''s manual item is untouched');

-- anon and a session without a user
set local role anon;
select throws_ok($$select public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', 'assignment', 'x', now(), null)$$,
  '42501', null, 'anon cannot create');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok($$select public.create_manual_item('c0000000-0000-0000-0000-0000000000a1', 'assignment', 'x', now(), null)$$,
  '42501', null, 'a session without a user cannot create');
select throws_ok($$select public.delete_manual_item('a0000000-0000-0000-0000-00000000000b')$$,
  '42501', null, 'a session without a user cannot delete');

select * from finish();
rollback;
