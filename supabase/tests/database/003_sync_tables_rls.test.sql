begin;
select plan(64);

-- fixtures (as superuser): two users, each with a course, source, secret, run, assignment
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.courses (id, user_id, code, name, color, updated_at) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', '10001', 'Course A', '#112233', '2020-01-01'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', '10001', 'Course B', '#112233', '2020-01-01');

insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il'),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'moodle', 'moodle27.braude.ac.il');

insert into public.calendar_source_secrets (source_id, user_id, ciphertext, iv, auth_tag, key_version) values
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'ct', 'iv', 'tag', 1);

insert into public.sync_runs (id, user_id, source_id, outcome) values
  ('70000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'success'),
  ('70000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', '50000000-0000-0000-0000-00000000000b', 'success');

insert into public.assignments (id, user_id, course_id, source, source_uid, kind, title, due_at) values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'moodle', 'uid-a', 'assignment', 'Task A', '2030-01-01'),
  ('a0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'moodle', 'uid-b', 'assignment', 'Task B', '2030-01-01');

-- anon has no privileges (superuser role, before impersonation)
select table_privs_are('public', 'courses', 'anon', array[]::text[], 'anon has no privileges on courses');
select table_privs_are('public', 'calendar_sources', 'anon', array[]::text[], 'anon has no privileges on calendar_sources');
select table_privs_are('public', 'calendar_source_secrets', 'anon', array[]::text[], 'anon has no privileges on calendar_source_secrets');
select table_privs_are('public', 'sync_runs', 'anon', array[]::text[], 'anon has no privileges on sync_runs');
select table_privs_are('public', 'assignments', 'anon', array[]::text[], 'anon has no privileges on assignments');

-- set_updated_at trigger (fixture rows were created with an old updated_at)
update public.courses set name = 'Course A2' where id = 'c0000000-0000-0000-0000-00000000000a';
select ok(
  (select updated_at > '2020-01-01' from public.courses where id = 'c0000000-0000-0000-0000-00000000000a'),
  'set_updated_at bumps updated_at on update');

-- composite FK as superuser: a row cannot point at another user's parent even without RLS
select throws_ok(
  $$insert into public.assignments (user_id, course_id, source, kind, title, due_at)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000b', 'manual', 'assignment', 'x', now())$$,
  '23503', null, 'composite FK rejects assignment pointing at another user''s course');
select throws_ok(
  $$insert into public.sync_runs (user_id, source_id, outcome)
    values ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000b', 'success')$$,
  '23503', null, 'composite FK rejects sync_run pointing at another user''s source');
select throws_ok(
  $$insert into public.assignments (user_id, course_id, source, kind, title, due_at)
    values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'bogus', 'assignment', 'x', now())$$,
  '23514', null, 'check constraint rejects an unknown assignment source');

-- Impersonate user A
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- courses
select results_eq('select name from public.courses', $$values ('Course A2'::text)$$, 'A selects only own courses');
select is_empty($$select 1 from public.courses where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A cannot select B''s courses');
-- Since stage 12 the student only sets a course's Moodle link; courses are created, renamed
-- and removed by the sync and the definer functions.
select throws_ok(
  $$insert into public.courses (user_id, name, color) values ('00000000-0000-0000-0000-00000000000a', 'Extra', '#000000')$$,
  '42501', null, 'A cannot insert a course');
select throws_ok($$update public.courses set name = 'x' where id = 'c0000000-0000-0000-0000-00000000000a'$$, '42501', null, 'A cannot rename an own course');
select is_empty($$update public.courses set moodle_url = null where user_id = '00000000-0000-0000-0000-00000000000b' returning 1$$, 'A cannot update B''s courses');
select isnt_empty($$update public.courses set moodle_url = null where id = 'c0000000-0000-0000-0000-00000000000a' returning 1$$, 'A sets the Moodle link of an own course');
select throws_ok($$delete from public.courses where user_id = '00000000-0000-0000-0000-00000000000b'$$, '42501', null, 'A cannot delete B''s courses');
select throws_ok($$delete from public.courses where id = 'c0000000-0000-0000-0000-00000000000a'$$, '42501', null, 'A cannot delete an own course');

-- calendar_sources
select results_eq('select count(*)::int from public.calendar_sources', $$values (1)$$, 'A selects only own sources');
select is_empty($$select 1 from public.calendar_sources where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A cannot select B''s sources');
-- INSERT is limited to (user_id, kind, url_host); everything else takes its default.
-- A has no yedion source yet, so each refused insert below would succeed if the
-- column were insertable.
select throws_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host, locked_until) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il', now() + interval '5 minutes')$$,
  '42501', null, 'A cannot insert a source with locked_until');
select throws_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host, last_attempt_at) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il', now())$$,
  '42501', null, 'A cannot insert a source with last_attempt_at');
select throws_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host, consecutive_failures) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il', 0)$$,
  '42501', null, 'A cannot insert a source with consecutive_failures');
select throws_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host, status) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il', 'disabled')$$,
  '42501', null, 'A cannot insert a source with status');
select throws_ok(
  $$insert into public.calendar_sources (id, user_id, kind, url_host) values ('50000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il')$$,
  '42501', null, 'A cannot choose the id of a new source');
select is_empty($$select 1 from public.calendar_sources where kind = 'yedion'$$, 'none of the refused inserts left a row');
select lives_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il')$$,
  'A inserts own source (user_id, kind, url_host only)');
select results_eq(
  $$select status, consecutive_failures, locked_until is null, last_attempt_at is null, connected_at is not null
    from public.calendar_sources where kind = 'yedion'$$,
  $$values ('active'::text, 0, true, true, true)$$,
  'a plain insert gets the column defaults');
select throws_ok(
  $$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000b', 'yedion', 'info.braude.ac.il')$$,
  '42501', null, 'A cannot insert a source for B');
select is_empty($$update public.calendar_sources set status = 'disabled' where user_id = '00000000-0000-0000-0000-00000000000b' returning 1$$, 'A cannot update B''s sources');
select isnt_empty($$update public.calendar_sources set status = 'disabled' where kind = 'yedion' returning 1$$, 'A updates own source');
-- Only status is user-writable; the sync bookkeeping belongs to the server.
select throws_ok($$update public.calendar_sources set last_attempt_at = now() where id = '50000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot write last_attempt_at on an own source');
select throws_ok($$update public.calendar_sources set locked_until = now() + interval '1 year' where id = '50000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot write locked_until on an own source');
select throws_ok($$update public.calendar_sources set consecutive_failures = 0 where id = '50000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot write consecutive_failures on an own source');
select throws_ok($$update public.calendar_sources set last_error_code = null where id = '50000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot write last_error_code on an own source');
select isnt_empty($$update public.calendar_sources set status = 'active' where id = '50000000-0000-0000-0000-00000000000a' returning 1$$,
  'A can still write status on an own source');
select is_empty($$delete from public.calendar_sources where user_id = '00000000-0000-0000-0000-00000000000b' returning 1$$, 'A cannot delete B''s sources');
select isnt_empty($$delete from public.calendar_sources where kind = 'yedion' returning 1$$, 'A deletes own source');

-- calendar_source_secrets: no privilege at all since stage 12 (written through put_source_secret, 004)
select throws_ok(
  $$insert into public.calendar_source_secrets (source_id, user_id, ciphertext, iv, auth_tag, key_version) values ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'ct', 'iv', 'tag', 1)$$,
  '42501', null, 'A cannot insert an own secret directly');
select throws_ok($$select 1 from public.calendar_source_secrets$$, '42501', null, 'A cannot select any secret, not even their own');
select throws_ok($$select ciphertext from public.calendar_source_secrets$$, '42501', null, 'A cannot read ciphertext');
select throws_ok(
  $$insert into public.calendar_source_secrets (source_id, user_id, ciphertext, iv, auth_tag, key_version) values ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'ct', 'iv', 'tag', 1)$$,
  '42501', null, 'A cannot insert a secret for B');
select throws_ok(
  $$insert into public.calendar_source_secrets (source_id, user_id, ciphertext, iv, auth_tag, key_version) values ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'ct', 'iv', 'tag', 1)$$,
  '42501', null, 'A cannot probe B''s secret row through the primary key');
select throws_ok($$update public.calendar_source_secrets set key_version = 2 returning ciphertext$$, '42501', null, 'A cannot read secrets back through update returning');
select throws_ok($$delete from public.calendar_source_secrets returning ciphertext$$, '42501', null, 'A cannot read secrets back through delete returning');
select throws_ok($$update public.calendar_source_secrets set key_version = 3$$, '42501', null, 'A cannot update secrets');
select throws_ok($$delete from public.calendar_source_secrets$$, '42501', null, 'A cannot delete secrets');
reset role;
select is((select count(*) from public.calendar_source_secrets where user_id = '00000000-0000-0000-0000-00000000000a'), 0::bigint, 'A has no secret row');
select is((select key_version from public.calendar_source_secrets where user_id = '00000000-0000-0000-0000-00000000000b'), 1, 'B''s secret is untouched');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- sync_runs: select only
select results_eq('select count(*)::int from public.sync_runs', $$values (1)$$, 'A selects only own sync runs');
select is_empty($$select 1 from public.sync_runs where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A cannot select B''s sync runs');
select throws_ok(
  $$insert into public.sync_runs (user_id, source_id, outcome) values ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'success')$$,
  '42501', null, 'A cannot insert a sync run for themself');
select throws_ok(
  $$insert into public.sync_runs (user_id, source_id, outcome) values ('00000000-0000-0000-0000-00000000000b', '50000000-0000-0000-0000-00000000000b', 'success')$$,
  '42501', null, 'A cannot insert a sync run for B');
select throws_ok($$update public.sync_runs set outcome = 'error'$$, '42501', null, 'A cannot update sync runs');
select throws_ok($$delete from public.sync_runs$$, '42501', null, 'A cannot delete sync runs');

-- assignments
select results_eq('select title from public.assignments', $$values ('Task A'::text)$$, 'A selects only own assignments');
select is_empty($$select 1 from public.assignments where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A cannot select B''s assignments');
-- Since stage 4 the student writes only status; manual items go through
-- create/update/delete_manual_item (014, 015 cover the details).
select throws_ok(
  $$insert into public.assignments (id, user_id, course_id, source, kind, title, due_at) values ('a0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'assignment', 'Extra', now())$$,
  '42501', null, 'A cannot insert an own assignment directly');
select throws_ok(
  $$insert into public.assignments (user_id, course_id, source, kind, title, due_at) values ('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'manual', 'assignment', 'Evil', now())$$,
  '42501', null, 'A cannot insert an assignment for B');
select throws_ok(
  $$insert into public.assignments (user_id, course_id, source, kind, title, due_at) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000b', 'manual', 'assignment', 'Link', now())$$,
  '42501', null, 'A cannot insert an assignment on B''s course');
select is_empty($$update public.assignments set status = 'done' where user_id = '00000000-0000-0000-0000-00000000000b' returning 1$$, 'A cannot update B''s assignments');
select isnt_empty($$update public.assignments set status = 'in_progress' where id = 'a0000000-0000-0000-0000-00000000000a' returning 1$$, 'A updates status on an own assignment');
select throws_ok($$delete from public.assignments where user_id = '00000000-0000-0000-0000-00000000000b'$$, '42501', null, 'A cannot delete B''s assignments');
select throws_ok($$delete from public.assignments where id = 'a0000000-0000-0000-0000-00000000000a'$$, '42501', null, 'A cannot delete an own assignment directly');

-- deleting a course cascades to its assignments (checked as superuser)
reset role;
delete from public.courses where id = 'c0000000-0000-0000-0000-00000000000a';
select is((select count(*) from public.assignments where course_id = 'c0000000-0000-0000-0000-00000000000a'), 0::bigint, 'deleting a course cascades to its assignments');

select * from finish();
rollback;
