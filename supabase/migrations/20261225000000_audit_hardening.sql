-- Security audit of 11 Dec 2026 (private report, sections 1.2, 1.5, 1.6 and 2). Every limit below was
-- checked against the production rows before it was written, so no existing row breaks a new check.

-- 1. A demo account can never become a permanent one -----------------------------------------------
-- Every demo limit (5 accounts, 50 rows, 2-hour cleanup, no push, no sources) keys on is_anonymous.
-- The Auth API can flip it (a confirmed email or phone, or a linked identity), and the only thing that
-- stops that today is a dashboard switch. The app never upgrades a demo account, so refuse it here.
create function public.keep_demo_accounts_anonymous() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if old.is_anonymous and not coalesce(new.is_anonymous, false) then
    raise exception 'a demo account cannot become a permanent account' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.keep_demo_accounts_anonymous() from public, anon, authenticated;

create trigger keep_demo_accounts_anonymous
  before update of is_anonymous on auth.users
  for each row execute function public.keep_demo_accounts_anonymous();

-- 2. The activity log keeps the newest 1000 entries per user ------------------------------------------
-- Status toggles and create-then-delete loops wrote one row each with no ceiling, past the M-1 row caps.
-- The pages read at most 150 entries, and the (user_id, created_at desc) index serves the trim.
create or replace function public.log_activity(
  p_user_id uuid, p_course_id uuid, p_kind text, p_title text, p_details jsonb
) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activity_log (user_id, course_id, kind, actor, title, details)
  values (p_user_id, p_course_id, p_kind,
          case when (select auth.uid()) is null then 'sync' else 'user' end,
          p_title, coalesce(p_details, '{}'::jsonb));

  delete from public.activity_log
  where id in (
    select id from public.activity_log
    where user_id = p_user_id
    order by created_at desc, id desc
    offset 1000
  );
end;
$$;
revoke execute on function public.log_activity(uuid, uuid, text, text, jsonb) from public, anon, authenticated;

-- 3. The log no longer copies note text --------------------------------------------------------------
-- The first 60 characters stayed after the note was edited or deleted, and the student could not erase
-- them. The entry now says only that a note was added.
create or replace function public.notes_log() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_activity(new.user_id, new.course_id, 'note_added', null, '{}'::jsonb);
  return null;
end;
$$;
revoke execute on function public.notes_log() from public, anon, authenticated;

update public.activity_log set title = null where kind = 'note_added';

-- 4. Length limits count every character, not only what is left after trimming spaces ---------------
-- The trimmed checks let a direct API call store a value of any size made of spaces.
alter table public.notes
  add constraint notes_body_raw_length_check check (length(body) <= 5000);
alter table public.practice_sheets
  add constraint practice_sheets_label_raw_length_check check (length(label) <= 120),
  add constraint practice_sheets_topic_raw_length_check check (topic is null or length(topic) <= 80);
alter table public.assignments
  add constraint assignments_topic_raw_length_check check (topic is null or length(topic) <= 80);
alter table public.unavailable_blocks
  add constraint unavailable_blocks_title_raw_length_check check (length(title) <= 80);
alter table public.study_allocations
  add constraint study_allocations_note_raw_length_check check (note is null or length(note) <= 80);

-- 5. The sealed link has a size limit ---------------------------------------------------------------
-- secret-box.ts writes 16 characters of IV and 24 of tag (base64), and real links seal to a few hundred.
-- put_source_secret stored text of any size, past the M-1 row caps.
alter table public.calendar_source_secrets
  add constraint calendar_source_secrets_iv_length_check check (length(iv) <= 64),
  add constraint calendar_source_secrets_auth_tag_length_check check (length(auth_tag) <= 64),
  add constraint calendar_source_secrets_ciphertext_length_check check (length(ciphertext) <= 4096);

-- 6. Demo sessions cannot create sources --------------------------------------------------------------
-- The app already refuses them in connectSource; a direct API insert could still take places at the head
-- of the scheduled sync. Same rule as push_subscriptions_insert_own.
drop policy calendar_sources_insert_own on public.calendar_sources;
create policy calendar_sources_insert_own on public.calendar_sources for insert to authenticated
  with check (user_id = (select auth.uid()) and ((select auth.jwt()) ->> 'is_anonymous')::boolean is not true);

-- 7. Due dates stay in a range every part of the app can read ----------------------------------------
-- A date JavaScript cannot parse (year 10000, 'infinity') stopped the reminder run for every user after
-- the one who stored it.
alter table public.assignments
  add constraint assignments_due_at_range_check
  check (due_at >= '2000-01-01T00:00:00Z' and due_at < '2100-01-01T00:00:00Z');
