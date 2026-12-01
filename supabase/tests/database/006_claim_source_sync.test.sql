begin;
select plan(26);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test'),
  ('00000000-0000-0000-0000-00000000000e', 'e@example.test'),
  ('00000000-0000-0000-0000-00000000000f', 'f@example.test');
insert into public.calendar_sources (id, user_id, kind, url_host, consecutive_failures) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il', 2),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'moodle', 'moodle27.braude.ac.il', 0),
  ('50000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'moodle', 'moodle27.braude.ac.il', 0),
  ('50000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'moodle', 'moodle27.braude.ac.il', 0),
  ('50000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-00000000000f', 'moodle', 'moodle27.braude.ac.il', 0),
  ('50000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000c', 'yedion', 'info.braude.ac.il', 0),
  ('50000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000d', 'yedion', 'info.braude.ac.il', 0);

set local role service_role;

select results_eq(
  $$select result, user_id, consecutive_failures from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')$$,
  $$values ('claimed'::text, '00000000-0000-0000-0000-00000000000a'::uuid, 2)$$,
  'an unlocked source is claimed and its owner returned');
select is(
  (select locked_until from public.calendar_sources where id = '50000000-0000-0000-0000-00000000000a'),
  now() + interval '2 minutes', 'the claim holds the lock for 2 minutes');
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')),
  'locked', 'a second claim while locked is refused as locked');

update public.calendar_sources set locked_until = now() - interval '1 second'
  where id = '50000000-0000-0000-0000-00000000000a';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')),
  'claimed', 'an expired lock is reclaimed');

update public.calendar_sources set locked_until = now() + interval '5 minutes'
  where id = '50000000-0000-0000-0000-00000000000a';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')),
  'locked', 'a lock exactly 5 minutes ahead is still honoured');
update public.calendar_sources set locked_until = now() + interval '1 year'
  where id = '50000000-0000-0000-0000-00000000000a';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')),
  'claimed', 'a lock more than 5 minutes ahead is treated as stale');

select is_empty(
  $$select * from public.claim_source_sync('50000000-0000-0000-0000-0000000000ff')$$,
  'an unknown source returns no row');

-- Cooldown: a user-started sync waits 2 minutes after the last attempt.
update public.calendar_sources set locked_until = null, last_attempt_at = now() - interval '1 minute'
  where id = '50000000-0000-0000-0000-00000000000a';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a', interval '2 minutes')),
  'cooldown', 'an attempt 1 minute ago blocks a claim with a 2-minute interval');
select is(
  (select locked_until from public.calendar_sources where id = '50000000-0000-0000-0000-00000000000a'),
  null, 'a cooldown refusal takes no lock');
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')),
  'claimed', 'the default interval (0, used by cron) ignores the cooldown');
update public.calendar_sources set locked_until = null, last_attempt_at = now() - interval '3 minutes'
  where id = '50000000-0000-0000-0000-00000000000a';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a', interval '2 minutes')),
  'claimed', 'an attempt 3 minutes ago passes a 2-minute cooldown');
update public.calendar_sources set locked_until = null, last_attempt_at = null
  where id = '50000000-0000-0000-0000-00000000000a';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a', interval '2 minutes')),
  'claimed', 'a never-attempted source (first connect) passes the cooldown');

-- Per-host cap: at most 2 running syncs of one kind against one host. All the
-- moodle rows share moodle27.braude.ac.il, so release A's lock first.
update public.calendar_sources set locked_until = null
  where id = '50000000-0000-0000-0000-00000000000a';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000b')),
  'claimed', 'first claim on a host');
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000c')),
  'claimed', 'second claim on the same host');
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000d')),
  'host_busy', 'a third concurrent claim on the same host is refused');
-- A stale far-future lock does not count against the host.
update public.calendar_sources set locked_until = now() + interval '1 year'
  where id = '50000000-0000-0000-0000-00000000000c';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000d')),
  'claimed', 'a stale lock does not hold a host slot');

-- The user turned sync off: never claim, even with no lock at all.
update public.calendar_sources set status = 'disabled', locked_until = null, last_attempt_at = null
  where id = '50000000-0000-0000-0000-00000000000a';
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000a')),
  'disabled', 'a disabled source is never claimed, even with a null lock');

-- Regression (N1): one user must not be able to fill another user's host slots.
-- Attacker E inserts a moodle and a yedion source with the only columns a user
-- may insert. A row takes a slot only once the system itself claims it, and a
-- user cannot write locked_until, so F's claim (and cron's) still goes through.
reset role;
update public.calendar_sources set locked_until = null;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
select lives_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000e', 'moodle', 'moodle27.braude.ac.il')$$,
  'E inserts a moodle source on the shared host (allowed columns only)');
select lives_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000e', 'yedion', 'info.braude.ac.il')$$,
  'E inserts a yedion source on the Yedion host (allowed columns only)');
reset role;
set local role service_role;
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000f')),
  'claimed', 'E''s rows do not make F''s claim host_busy');

-- The cap is per kind: two running Yedion syncs (C's and D's) fill the Yedion
-- host but never count against Moodle, and vice versa.
reset role;
update public.calendar_sources set locked_until = now() + interval '4 minutes'
  where id in ('50000000-0000-0000-0000-0000000000c2', '50000000-0000-0000-0000-0000000000d2');
update public.calendar_sources set locked_until = null
  where id = '50000000-0000-0000-0000-00000000000f';
set local role service_role;
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000f')),
  'claimed', 'locked yedion sources do not count toward the Moodle host cap');
select is(
  (select result from public.claim_source_sync(
    (select id from public.calendar_sources where user_id = '00000000-0000-0000-0000-00000000000e' and kind = 'yedion'))),
  'host_busy', 'a third concurrent yedion claim on info.braude.ac.il is refused');

reset role;
update public.calendar_sources set locked_until = null;
update public.calendar_sources set locked_until = now() + interval '4 minutes'
  where id in ('50000000-0000-0000-0000-00000000000b', '50000000-0000-0000-0000-00000000000d');
set local role service_role;
select is(
  (select result from public.claim_source_sync('50000000-0000-0000-0000-00000000000f')),
  'host_busy', 'two running moodle syncs fill the Moodle host');
select is(
  (select result from public.claim_source_sync(
    (select id from public.calendar_sources where user_id = '00000000-0000-0000-0000-00000000000e' and kind = 'yedion'))),
  'claimed', 'two running moodle syncs do not block a yedion claim');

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
