begin;
select plan(3);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'd1@example.test');
insert into public.courses (id, user_id, code, raw_code, name, color) values
  ('c0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', '61181', '2027_1_6_61181', 'פיזיקה', '#047857'),
  ('c0000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1', null, null, 'פיזיקה ל''', '#1d4ed8');

-- Is the transaction-level advisory lock on hashtext(key) held by this backend?
create function pg_temp.holds(key text) returns boolean language sql as $$
  select exists (
    select 1 from pg_locks l
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted
      and ((l.classid::bigint << 32) | l.objid::bigint) = hashtext(key)::bigint
  )
$$;
grant execute on function pg_temp.holds(text) to authenticated;

select ok(not pg_temp.holds('course_match:00000000-0000-0000-0000-0000000000d1'), 'no lock before the merge');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
select lives_ok(
  $$select public.merge_courses('c0000000-0000-0000-0000-0000000000d2', 'c0000000-0000-0000-0000-0000000000d1')$$,
  'the merge succeeds');
reset role;

select ok(pg_temp.holds('course_match:00000000-0000-0000-0000-0000000000d1'),
  'merge_courses holds the per-user course_match lock the apply functions use');

select * from finish();
rollback;
