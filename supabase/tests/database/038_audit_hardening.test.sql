-- Security audit of 11 Dec 2026: demo accounts stay demo accounts, the activity log has a ceiling and
-- keeps no note text, length limits count every character, the sealed link has a fixed shape, demo
-- sessions cannot create sources, and due dates stay in a readable range.
begin;
select plan(17);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.test');
insert into public.courses (id, user_id, name, color) values ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'קורס', '#2563eb');

-- 1. demo accounts ------------------------------------------------------------------------------------
delete from auth.users where is_anonymous;
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-0000000000d1', null, true);

select throws_ok($$update auth.users set is_anonymous = false where id = '00000000-0000-0000-0000-0000000000d1'$$,
  'P0001', 'a demo account cannot become a permanent account', 'a demo account cannot be made permanent');
select lives_ok($$update auth.users set email_change = 'x@example.test' where id = '00000000-0000-0000-0000-0000000000d1'$$,
  'other changes to a demo account still work (the Auth server keeps a pending email there)');
select lives_ok($$update auth.users set raw_user_meta_data = '{"full_name":"A"}' where id = '00000000-0000-0000-0000-00000000000a'$$,
  'a real account is updated as before');

-- 2. activity log ceiling -----------------------------------------------------------------------------
insert into public.activity_log (user_id, course_id, kind, actor, title, created_at)
  select '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'item_added', 'sync', 'old ' || n,
         now() - interval '1 day' - n * interval '1 second'
  from generate_series(1, 1000) n;
select public.log_activity('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'item_added', 'newest', '{}');
select is((select count(*)::int from public.activity_log where user_id = '00000000-0000-0000-0000-00000000000a'), 1000,
  'the log keeps at most 1000 entries per user');
select ok(exists (select 1 from public.activity_log where title = 'newest'), 'the newest entry is kept');
select ok(not exists (select 1 from public.activity_log where title = 'old 1000'), 'the oldest entry is dropped');

-- 3. note text is not copied -------------------------------------------------------------------------
insert into public.notes (user_id, course_id, body) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'סוד אישי');
select is((select title from public.activity_log where kind = 'note_added' order by created_at desc limit 1), null,
  'a new note is logged without its text');

-- 4. raw length limits ---------------------------------------------------------------------------------
select throws_ok($$insert into public.notes (user_id, course_id, body) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'x' || repeat(' ', 6000))$$,
  '23514', null, 'a note padded with spaces past 5000 characters is refused');
select throws_ok($$insert into public.practice_sheets (user_id, course_id, label) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'x' || repeat(' ', 200))$$,
  '23514', null, 'a padded practice label is refused');
select throws_ok($$insert into public.unavailable_blocks (user_id, title, start_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000a', 'x' || repeat(' ', 100), current_date, '10:00', '11:00')$$,
  '23514', null, 'a padded busy-block title is refused');
select lives_ok($$insert into public.notes (user_id, course_id, body) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', repeat('א', 5000))$$,
  'a full-length note is still accepted');

-- 5. sealed link shape ---------------------------------------------------------------------------------
insert into public.calendar_sources (id, user_id, kind, url_host) values ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'moodle', 'moodle27.braude.ac.il');
select throws_ok($$insert into public.calendar_source_secrets (source_id, user_id, ciphertext, iv, auth_tag, key_version) values ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', repeat('A', 5000), 'AAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAAAA', 1)$$,
  '23514', null, 'an oversized sealed link is refused');
select lives_ok($$insert into public.calendar_source_secrets (source_id, user_id, ciphertext, iv, auth_tag, key_version) values ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', repeat('A', 300), 'AAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAAAA', 1)$$,
  'a sealed link of the shape the app writes is accepted');

-- 6. demo sessions cannot create sources ------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","is_anonymous":true}';
select throws_ok($$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il')$$,
  '42501', null, 'a demo session cannot create a source');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","is_anonymous":false}';
select lives_ok($$insert into public.calendar_sources (user_id, kind, url_host) values ('00000000-0000-0000-0000-00000000000a', 'yedion', 'info.braude.ac.il')$$,
  'a real session still creates its source');
reset role;

-- 7. due date range ------------------------------------------------------------------------------------
select throws_ok($$insert into public.assignments (user_id, course_id, source, kind, title, due_at) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'assignment', 'x', '10000-01-01')$$,
  '23514', null, 'a due date past year 2100 is refused');
select throws_ok($$insert into public.assignments (user_id, course_id, source, kind, title, due_at) values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'assignment', 'x', 'infinity')$$,
  '23514', null, 'an infinite due date is refused');

select * from finish();
rollback;
