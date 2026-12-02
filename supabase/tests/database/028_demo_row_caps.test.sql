-- A demo (anonymous) session is a throwaway account: it gets small caps, so demo visitors
-- cannot fill the database (security review M-1). What the demo seed inserts with the service
-- role is not limited, and a signed-in student keeps the full caps.
begin;
select plan(9);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', null, true),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test', false);
insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Demo course', '#112233'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Course B', '#112233');

-- the seed (service role) may go past the demo cap
select lives_ok($$insert into public.notes (user_id, course_id, body)
  select '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'seed ' || n from generate_series(1, 60) n$$,
  'rows inserted for a demo user by the service role are not capped at the demo limit');
delete from public.notes where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.notes (user_id, course_id, body)
  select '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'note ' || n from generate_series(1, 49) n;
insert into public.assignments (user_id, course_id, source, kind, title, due_at)
  select '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'manual', 'task', 'manual ' || n, now()
  from generate_series(1, 49) n;
insert into public.unavailable_blocks (user_id, title, start_date, start_time, end_time)
  select '00000000-0000-0000-0000-00000000000a', 'block ' || n, current_date, '10:00', '11:00' from generate_series(1, 49) n;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","is_anonymous":true}';
select lives_ok($$insert into public.notes (course_id, body) values ('c0000000-0000-0000-0000-00000000000a', 'note 50')$$, 'a demo session saves its 50th note');
select throws_ok($$insert into public.notes (course_id, body) values ('c0000000-0000-0000-0000-00000000000a', 'note 51')$$,
  '54000', null, 'the 51st note of a demo session is refused');
select lives_ok($$select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'task', 'manual 50', now(), null)$$, 'a demo session saves its 50th manual item');
select throws_ok($$select public.create_manual_item('c0000000-0000-0000-0000-00000000000a', 'task', 'manual 51', now(), null)$$,
  '54000', null, 'the 51st manual item of a demo session is refused');
select lives_ok($$insert into public.unavailable_blocks (title, start_date, start_time, end_time) values ('block 50', current_date, '10:00', '11:00')$$, 'a demo session saves its 50th block');
select throws_ok($$insert into public.unavailable_blocks (title, start_date, start_time, end_time) values ('block 51', current_date, '10:00', '11:00')$$,
  '54000', null, 'the 51st block of a demo session is refused');

-- a student is not affected
reset role;
set local request.jwt.claims = '';
insert into public.notes (user_id, course_id, body)
  select '00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'note ' || n from generate_series(1, 60) n;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated","is_anonymous":false}';
select lives_ok($$insert into public.notes (course_id, body) values ('c0000000-0000-0000-0000-00000000000b', 'note 61')$$, 'a signed-in student keeps the full cap');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select lives_ok($$insert into public.notes (course_id, body) values ('c0000000-0000-0000-0000-00000000000b', 'note 62')$$, 'a token without the claim counts as a student');

select * from finish();
rollback;
