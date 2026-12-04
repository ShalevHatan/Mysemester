begin;
select plan(8);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.test');
insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#112233');

select col_not_null('public', 'assignments', 'due_has_time', 'due_has_time is never null');
select col_default_is('public', 'assignments', 'due_has_time', 'true', 'an item has an hour unless told otherwise');
select function_privs_are('public', 'create_manual_item',
  array['uuid', 'text', 'text', 'timestamp with time zone', 'uuid', 'text', 'boolean'],
  'anon', array[]::text[], 'anon cannot execute create_manual_item');
select column_privs_are('public', 'assignments', 'due_has_time', 'authenticated', array['SELECT'],
  'due_has_time is written only through the RPCs');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'task', 'עם שעה', '2030-01-05 10:00Z', null);
select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'task', 'בלי שעה', '2030-01-05 21:59Z', null, null, false);

select is((select due_has_time from public.assignments where title = 'עם שעה'), true,
  'callers that do not send the flag keep an hour');
select is((select due_has_time from public.assignments where title = 'בלי שעה'), false,
  'an item can be created with no hour');

select public.update_manual_item((select id from public.assignments where title = 'בלי שעה'),
  'c0000000-0000-0000-0000-00000000000a', 'task', 'בלי שעה', '2030-01-05 08:00Z', null, true);
select is((select due_has_time from public.assignments where title = 'בלי שעה'), true, 'editing can give the item an hour');

select public.update_manual_item((select id from public.assignments where title = 'עם שעה'),
  'c0000000-0000-0000-0000-00000000000a', 'task', 'עם שעה', '2030-01-05 21:59Z', null, false);
select is((select due_has_time from public.assignments where title = 'עם שעה'), false, 'editing can take the hour away');

select * from finish();
rollback;
