begin;
select plan(3);

-- Account deletion is auth.admin.deleteUser plus cascades (design §9). Every public table that
-- holds a user_id must cascade from profiles, found here through the catalog, so a new table that
-- forgets it fails this test instead of leaving rows behind.
select is(
  (
    select coalesce(array_agg(c.table_name::text order by c.table_name), '{}')
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'user_id' and t.table_type = 'BASE TABLE'
      and not exists (
        select 1
        from pg_constraint k
        join pg_class r on r.oid = k.conrelid
        join pg_namespace n on n.oid = r.relnamespace
        where n.nspname = 'public' and r.relname = c.table_name
          and k.contype = 'f' and k.confdeltype = 'c'
          and k.confrelid = 'public.profiles'::regclass
          and k.conkey = array[(select attnum from pg_attribute where attrelid = r.oid and attname = 'user_id')]::int2[]
      )
  ),
  '{}'::text[],
  'every public table with user_id cascades from profiles(id)'
);

select ok(
  exists (
    select 1 from pg_constraint k
    where k.conrelid = 'public.profiles'::regclass and k.contype = 'f'
      and k.confrelid = 'auth.users'::regclass and k.confdeltype = 'c'
  ),
  'profiles cascades from auth.users'
);

-- And it works end to end for one user with rows in several tables.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d', 'd@example.test');
insert into public.courses (id, user_id, name, color) values ('c0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'D', '#112233');
insert into public.notes (user_id, course_id, body) values ('00000000-0000-0000-0000-00000000000d', 'c0000000-0000-0000-0000-00000000000d', 'note');
insert into public.unavailable_blocks (user_id, start_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000d', '2026-12-06', '09:00', '10:00');
delete from auth.users where id = '00000000-0000-0000-0000-00000000000d';
select is(
  (select count(*)::int from public.courses where user_id = '00000000-0000-0000-0000-00000000000d')
  + (select count(*)::int from public.notes where user_id = '00000000-0000-0000-0000-00000000000d')
  + (select count(*)::int from public.activity_log where user_id = '00000000-0000-0000-0000-00000000000d')
  + (select count(*)::int from public.unavailable_blocks where user_id = '00000000-0000-0000-0000-00000000000d'),
  0,
  'deleting the auth user leaves no rows'
);

select * from finish();
rollback;
