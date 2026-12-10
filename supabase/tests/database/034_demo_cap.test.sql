-- At most 5 demo (anonymous) accounts exist at a time, so demo visitors cannot fill the database
-- (security review M-1). The cap sits on auth.users because anyone with the public key can call the
-- Auth API directly, past the app. Real accounts are never counted or refused.
begin;
select plan(7);

-- Start from no demo accounts, whatever an earlier test run left (rolled back at the end).
delete from auth.users where is_anonymous;

insert into auth.users (id, email, is_anonymous)
  select ('00000000-0000-0000-0000-00000000000' || n)::uuid, null, true from generate_series(1, 4) n;
select is(public.demo_accounts_full(), false, 'with 4 demo accounts there is still room');

select lives_ok($$insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-000000000005', null, true)$$,
  'the 5th demo account is made');
select is(public.demo_accounts_full(), true, 'with 5 demo accounts the demo is full');

select throws_ok($$insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-000000000006', null, true)$$,
  'P0001', 'demo accounts are full', 'a 6th demo account is refused');

select lives_ok($$insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-0000000000aa', 'real@example.test', false)$$,
  'a real account is made even when the demo is full');

delete from auth.users where id = '00000000-0000-0000-0000-000000000001';
select lives_ok($$insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-000000000006', null, true)$$,
  'when a demo account is deleted, its place is free again');

-- The app asks with the service key only; signed-in users and visitors cannot.
select is(has_function_privilege('authenticated', 'public.demo_accounts_full()', 'execute')
  or has_function_privilege('anon', 'public.demo_accounts_full()', 'execute'), false,
  'only the server can ask whether the demo is full');

select * from finish();
rollback;
