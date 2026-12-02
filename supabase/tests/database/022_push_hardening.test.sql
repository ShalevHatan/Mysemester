-- Stage 12: a push endpoint is a URL the server will POST to, so only the browsers' push
-- services are storable, demo (anonymous) users cannot subscribe, and devices are capped.
begin;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- the endpoint CHECK holds for every role, the service role included -------------------------
select lives_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('00000000-0000-0000-0000-00000000000b', 'https://fcm.googleapis.com/fcm/send/b1', 'k', 'a'),
  ('00000000-0000-0000-0000-00000000000b', 'https://updates.push.services.mozilla.com/wpush/v2/b2', 'k', 'a'),
  ('00000000-0000-0000-0000-00000000000b', 'https://web.push.apple.com/b3', 'k', 'a'),
  ('00000000-0000-0000-0000-00000000000b', 'https://wns2-by3p.notify.windows.com/w/?token=b4', 'k', 'a')$$,
  'the four push services are accepted');

create function pg_temp.refused(p_endpoint text, p_name text) returns text language sql as $$
  select throws_ok(
    format($q$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-00000000000b', %L, 'k', 'a')$q$, p_endpoint),
    '23514', null, p_name);
$$;
select pg_temp.refused('https://push.example/x', 'another host is refused');
select pg_temp.refused('https://169.254.169.254/latest/meta-data', 'an internal address is refused');
select pg_temp.refused('https://fcm.googleapis.com.evil.example/x', 'a lookalike suffix is refused');
select pg_temp.refused('https://evilfcm.googleapis.com/x', 'a lookalike prefix is refused');
select pg_temp.refused('https://push.apple.com/x', 'the bare wildcard parent is refused');
select pg_temp.refused('https://evilpush.apple.com/x', 'a suffix without the dot is refused');
select pg_temp.refused('https://fcm.googleapis.com@evil.example/x', 'userinfo is refused');
select pg_temp.refused('https://user:pass@fcm.googleapis.com/x', 'credentials are refused');
select pg_temp.refused('https://fcm.googleapis.com:8443/x', 'another port is refused');
select pg_temp.refused('https://FCM.googleapis.com/x', 'the host is lower case only');
select pg_temp.refused('https://fcm.googleapis.com', 'a path is required');

-- an anonymous (demo) user cannot subscribe ------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","is_anonymous":true}';
select throws_ok($$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/anon', 'key', 'secret')$$,
  '42501', null, 'an anonymous session cannot save a subscription');

-- ten devices per user ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","is_anonymous":false}';
select lives_ok($$insert into public.push_subscriptions (endpoint, p256dh, auth)
  select 'https://fcm.googleapis.com/fcm/send/a' || n, 'key', 'secret' from generate_series(1, 10) n$$, 'ten devices are saved');
select throws_ok($$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/a11', 'key', 'secret')$$,
  '54000', null, 'the eleventh device is refused');
reset role;
select lives_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('00000000-0000-0000-0000-00000000000b', 'https://fcm.googleapis.com/fcm/send/b5', 'k', 'a')$$, 'the cap is per user');

select * from finish();
rollback;
