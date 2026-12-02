begin;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- 1. the trigger created a profile for each user
select is(
  (select count(*) from public.profiles
   where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b')),
  2::bigint,
  'trigger created a profile for each new user');

-- Impersonate user A
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- 2. A sees only own profile
select results_eq(
  'select email from public.profiles',
  $$values ('a@example.test'::text)$$,
  'user A sees only their own profile');

-- 3. A cannot see B
select is_empty(
  $$select 1 from public.profiles where id = '00000000-0000-0000-0000-00000000000b'$$,
  'user A cannot see user B''s profile');

-- 4. no direct insert
select throws_ok(
  $$insert into public.profiles (id) values ('00000000-0000-0000-0000-00000000000a')$$,
  '42501',
  null,
  'direct insert into profiles is denied');

-- 5. A cannot update B
select throws_ok(
  $$update public.profiles set email = 'x' where id = '00000000-0000-0000-0000-00000000000b'$$,
  '42501', null, 'user A cannot update user B''s profile');

-- 5b. A cannot delete B
select throws_ok(
  $$delete from public.profiles where id = '00000000-0000-0000-0000-00000000000b'$$,
  '42501', null, 'user A cannot delete user B''s profile');

-- 5c. no update privilege (stage 12) and no update policy: A cannot update even their own row
select throws_ok(
  $$update public.profiles set email = 'x' where id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'user A cannot update their own profile');

-- 5d. anon holds no privileges on profiles
select table_privs_are('public', 'profiles', 'anon', array[]::text[], 'anon has no privileges on profiles');

-- 6. cascade on delete
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  0::bigint,
  'profile is deleted by cascade when the auth user is deleted');

select * from finish();
rollback;
