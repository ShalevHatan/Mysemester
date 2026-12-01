begin;
select plan(10);

select is(
  (select schedule from cron.job where jobname = 'moodle-sync'),
  '*/15 * * * *',
  'the moodle-sync job exists and runs every 15 minutes'
);
select is(
  (select command from cron.job where jobname = 'moodle-sync'),
  'select public.trigger_sync()',
  'the job calls public.trigger_sync()'
);
select has_function('public', 'trigger_sync', array[]::text[], 'trigger_sync() exists');
select is(
  (select prosecdef from pg_proc where oid = 'public.trigger_sync()'::regprocedure),
  true,
  'trigger_sync() is security definer'
);

-- The sync takes minutes; pg_net's 5 s default would drop the response early.
select ok(
  pg_get_functiondef('public.trigger_sync()'::regprocedure) ~ 'timeout_milliseconds := 290000',
  'trigger_sync() gives pg_net a 290 s timeout'
);

-- Local Vault is empty, so the trigger does nothing and says so.
select is((select public.trigger_sync()), false, 'trigger_sync() returns false when Vault has no cron secrets');

select is(
  (select count(*)::int from net.http_request_queue),
  0,
  'no HTTP request was queued'
);

set local role authenticated;
select throws_ok('select public.trigger_sync()', '42501', null, 'authenticated cannot execute trigger_sync()');
reset role;
set local role anon;
select throws_ok('select public.trigger_sync()', '42501', null, 'anon cannot execute trigger_sync()');
reset role;
set local role service_role;
select throws_ok('select public.trigger_sync()', '42501', null, 'service_role cannot execute trigger_sync()');
reset role;

select * from finish();
rollback;
