-- Stage 12: least privilege, checked through the catalog. Every table and column the student's
-- role (authenticated) can write must be in the explicit lists below, so a new table that
-- forgets `revoke all` (Supabase's default privileges grant everything) fails here.
begin;
select plan(6);

create function pg_temp.column_writes(p_role text, p_priv text) returns table (tbl text, cols text) language sql as $$
  select c.relname::text, string_agg(a.attname::text, ',' order by a.attname)
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and has_column_privilege(p_role, c.oid, a.attnum, p_priv)
  group by 1 order by 1
$$;
create function pg_temp.table_privs(p_role text, p_privs text[]) returns table (tbl text, priv text) language sql as $$
  select c.relname::text, p.priv
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join unnest(p_privs) p(priv)
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and has_table_privilege(p_role, c.oid, p.priv)
  order by 1, 2
$$;

select is_empty(
  $$select * from pg_temp.table_privs('anon', array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
    union all select tbl, 'column' from pg_temp.column_writes('anon', 'SELECT')
    union all select tbl, 'column' from pg_temp.column_writes('anon', 'INSERT')
    union all select tbl, 'column' from pg_temp.column_writes('anon', 'UPDATE')$$,
  'anon has no privilege on any table or column in public');

select is_empty(
  $$select * from pg_temp.table_privs('authenticated', array['TRUNCATE', 'REFERENCES', 'TRIGGER'])
    union all select tbl, 'column' from pg_temp.column_writes('authenticated', 'REFERENCES')$$,
  'authenticated cannot truncate, reference or add triggers to any table');

select results_eq(
  $$select tbl from pg_temp.table_privs('authenticated', array['DELETE'])$$,
  $$values ('calendar_sources'), ('notes'), ('practice_sheets'), ('push_subscriptions'), ('reminder_states'),
           ('session_hides'), ('study_allocations'), ('unavailable_blocks'), ('unavailable_exceptions')$$,
  'authenticated deletes only from the listed tables');

select results_eq(
  $$select * from pg_temp.column_writes('authenticated', 'INSERT')$$,
  $$values
    ('calendar_sources', 'kind,url_host,user_id'),
    ('notes', 'body,client_request_id,course_id'),
    ('practice_sheets', 'available_from,client_request_id,course_id,label,sort,topic'),
    ('push_subscriptions', 'auth,endpoint,p256dh'),
    ('reminder_settings', 'enabled,reminder_type'),
    ('reminder_states', 'reminder_key,snooze_count,snoozed_until'),
    ('session_hides', 'course_id,new_date,new_end_time,new_start_time,on_date,session_type,start_time,weekday'),
    ('study_allocations', 'assignment_id,client_request_id,course_id,day,duration_minutes,kind,makeup_of,note,practice_sheet_id,start_time'),
    ('unavailable_blocks', 'client_request_id,end_time,repeat_until,repeats_weekly,start_date,start_time,title'),
    ('unavailable_exceptions', 'block_id,cancelled,new_date,new_end_time,new_start_time,original_date')$$,
  'authenticated inserts only the listed columns');

select results_eq(
  $$select * from pg_temp.column_writes('authenticated', 'UPDATE')$$,
  $$values
    ('assignments', 'seen_at,status,target_date'),
    ('calendar_sources', 'status'),
    ('courses', 'moodle_url'),
    ('notes', 'body'),
    ('practice_sheets', 'done_at,label,sort,target_date'),
    ('reminder_settings', 'enabled'),
    ('reminder_states', 'snooze_count,snoozed_until'),
    ('study_allocations', 'day,duration_minutes,note,outcome,start_time'),
    ('unavailable_blocks', 'end_time,repeat_until,repeats_weekly,start_date,start_time,title'),
    ('unavailable_exceptions', 'cancelled,new_date,new_end_time,new_start_time')$$,
  'authenticated updates only the listed columns');

-- PUBLIC (every role) must hold nothing either: a grant to PUBLIC would reach anon.
select is_empty(
  $$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) acl
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f') and acl.grantee = 0$$,
  'nothing in public is granted to PUBLIC');

select * from finish();
rollback;
