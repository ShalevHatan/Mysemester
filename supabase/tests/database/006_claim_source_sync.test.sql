begin;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test');
insert into public.calendar_sources (id, user_id, kind, url_host, consecutive_failures) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il', 2);

set local role service_role;

select results_eq(
  $$select user_id, consecutive_failures from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  $$values ('00000000-0000-0000-0000-00000000000a'::uuid, 2)$$,
  'an unlocked source is claimed and its owner returned');
select is(
  (select locked_until from public.calendar_sources where id = '50000000-0000-0000-0000-00000000000a'),
  now() + interval '2 minutes', 'the claim holds the lock for 2 minutes');
select is_empty(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  'a second claim while locked returns no row');

update public.calendar_sources set locked_until = now() - interval '1 second'
  where id = '50000000-0000-0000-0000-00000000000a';
select isnt_empty(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  'an expired lock is reclaimed');

-- A user can write their own row's sync fields, so a far-future lock is stale.
update public.calendar_sources set locked_until = now() + interval '5 minutes'
  where id = '50000000-0000-0000-0000-00000000000a';
select is_empty(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  'a lock exactly 5 minutes ahead is still honoured');
update public.calendar_sources set locked_until = now() + interval '1 year'
  where id = '50000000-0000-0000-0000-00000000000a';
select isnt_empty(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  'a lock more than 5 minutes ahead is treated as stale');

select is_empty(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-0000000000ff')$$,
  'an unknown source returns no row');

-- The user turned sync off: never claim, even with no lock at all.
update public.calendar_sources set status = 'disabled', locked_until = null
  where id = '50000000-0000-0000-0000-00000000000a';
select is_empty(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  'a disabled source is never claimed, even with a null lock');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  '42501', null, 'authenticated cannot claim, even an own source');

reset role;
set local role anon;
select throws_ok(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  '42501', null, 'anon cannot claim');

select * from finish();
rollback;
