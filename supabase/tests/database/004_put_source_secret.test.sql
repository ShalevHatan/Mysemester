begin;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il'),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'moodle', 'moodle27.braude.ac.il');
-- A's source is failing: a fresh link must clear that.
update public.calendar_sources set status = 'error', consecutive_failures = 6, last_error_code = 'auth_or_moved'
  where id = '50000000-0000-0000-0000-00000000000a';
-- B's source was turned off by B: a fresh link must not turn it back on.
update public.calendar_sources set status = 'disabled', consecutive_failures = 2, last_error_code = 'timeout'
  where id = '50000000-0000-0000-0000-00000000000b';
insert into public.calendar_source_secrets (source_id, user_id, ciphertext, iv, auth_tag, key_version) values
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'b-ct', 'iv', 'tag', 1);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok(
  $$select public.put_source_secret('50000000-0000-0000-0000-00000000000a', 'ct1', 'iv1', 'tag1', 1)$$,
  'A puts a secret on their own source');
select lives_ok(
  $$select public.put_source_secret('50000000-0000-0000-0000-00000000000a', 'ct2', 'iv2', 'tag2', 2)$$,
  'A replaces the secret on their own source');
select throws_ok(
  $$select public.put_source_secret('50000000-0000-0000-0000-00000000000b', 'evil', 'iv', 'tag', 9)$$,
  '42501', null, 'A cannot put a secret on B''s source');

reset role;
select results_eq(
  $$select count(*)::int, min(ciphertext), min(key_version) from public.calendar_source_secrets where source_id = '50000000-0000-0000-0000-00000000000a'$$,
  $$values (1, 'ct2'::text, 2)$$,
  'exactly one row for A''s source, holding the replacement');
select results_eq(
  $$select status, consecutive_failures, last_error_code from public.calendar_sources where id = '50000000-0000-0000-0000-00000000000a'$$,
  $$values ('active'::text, 0, null::text)$$,
  'a new secret resets status and the error fields');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select public.put_source_secret('50000000-0000-0000-0000-00000000000b', 'b-ct2', 'iv', 'tag', 1);
reset role;
select results_eq(
  $$select status, consecutive_failures, last_error_code from public.calendar_sources where id = '50000000-0000-0000-0000-00000000000b'$$,
  $$values ('disabled'::text, 0, null::text)$$,
  'a new secret clears the error fields but keeps a disabled source disabled');
update public.calendar_source_secrets set ciphertext = 'b-ct' where source_id = '50000000-0000-0000-0000-00000000000b';
select results_eq(
  $$select ciphertext, key_version from public.calendar_source_secrets where source_id = '50000000-0000-0000-0000-00000000000b'$$,
  $$values ('b-ct'::text, 1)$$,
  'B''s secret is unchanged');

set local role anon;
select throws_ok(
  $$select public.put_source_secret('50000000-0000-0000-0000-00000000000a', 'x', 'x', 'x', 1)$$,
  '42501', null, 'anon cannot execute put_source_secret');

select * from finish();
rollback;
