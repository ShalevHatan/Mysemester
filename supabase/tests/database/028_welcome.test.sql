begin;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

select function_privs_are('public', 'mark_welcome_seen', array[]::text[], 'authenticated', array['EXECUTE'],
  'authenticated can mark the guide as seen');
select function_privs_are('public', 'mark_welcome_seen', array[]::text[], 'anon', array[]::text[],
  'anon cannot');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select is((select welcome_seen_at from public.profiles), null, 'a new student has not seen the guide');
select throws_ok($$update public.profiles set welcome_seen_at = now()$$, '42501', null,
  'the profile cannot be updated directly');
select public.mark_welcome_seen();
select isnt((select welcome_seen_at from public.profiles), null, 'the function stamps the student''s own profile');

reset role;
select is((select welcome_seen_at from public.profiles where id = '00000000-0000-0000-0000-00000000000b'), null,
  'another student''s profile is untouched');
select is((select count(*)::int from public.profiles where welcome_seen_at is not null), 1, 'exactly one profile is stamped');

select * from finish();
rollback;
