-- The owner's user list (ADR-0019): server-only, real users only, newest visit first.
begin;
select plan(4);

delete from auth.users where is_anonymous;
insert into auth.users (id, email, is_anonymous, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b1', 'list-a@example.test', false, '{"full_name":"Alpha Test"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'list-b@example.test', false, '{"name":"Beta Test"}'),
  ('00000000-0000-0000-0000-0000000000b3', null, true, '{}');
insert into public.daily_visits (user_id, day) values
  ('00000000-0000-0000-0000-0000000000b2', (now() at time zone 'Asia/Jerusalem')::date);

select is(has_function_privilege('authenticated', 'public.admin_users()', 'execute')
  or has_function_privilege('anon', 'public.admin_users()', 'execute'), false, 'only the server can read the user list');
select is((select count(*)::int from public.admin_users() where email is null), 0, 'demo accounts are not listed');
select is((select name from public.admin_users() where email = 'list-a@example.test'), 'Alpha Test', 'the Google full name is shown');
select is((select email from public.admin_users() limit 1), 'list-b@example.test', 'the most recent visitor comes first');

select * from finish();
rollback;
