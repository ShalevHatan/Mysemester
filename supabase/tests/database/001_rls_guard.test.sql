begin;
select plan(2);
select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
    and (not c.relrowsecurity or not exists (select 1 from pg_policy p where p.polrelid = c.oid))
$$, 'every table in public has row level security enabled and at least one policy');
select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'v'
    and not (coalesce(c.reloptions, '{}'::text[]) && array['security_invoker=true', 'security_invoker=on'])
$$, 'every view in public sets security_invoker');
select * from finish();
rollback;
