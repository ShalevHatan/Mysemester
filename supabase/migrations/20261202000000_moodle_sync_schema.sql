-- Stage 2: courses, calendar sources, sealed secrets, sync runs, assignments.

create function public.set_updated_at() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- courses ---------------------------------------------------------------
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  code text,
  raw_code text,
  name text not null,
  color text not null,
  moodle_url text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, code)
);

-- calendar_sources ------------------------------------------------------
create table public.calendar_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('moodle', 'yedion')),
  url_host text not null,
  status text not null default 'active' check (status in ('active', 'error', 'disabled')),
  connected_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error_code text,
  consecutive_failures int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, kind, url_host)
);

-- calendar_source_secrets: sealed iCal URL, never selectable by clients ---
create table public.calendar_source_secrets (
  source_id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  ciphertext text not null,
  iv text not null,
  auth_tag text not null,
  key_version int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, source_id) references public.calendar_sources (user_id, id) on delete cascade
);

-- sync_runs -------------------------------------------------------------
create table public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source_id uuid not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text not null check (outcome in ('success', 'error', 'skipped_locked')),
  counts jsonb not null default '{}',
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, source_id) references public.calendar_sources (user_id, id) on delete cascade
);

-- assignments -----------------------------------------------------------
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_id uuid not null,
  source text not null check (source in ('moodle', 'manual')),
  source_uid text,
  kind text not null check (kind in ('assignment', 'quiz_close', 'quiz_open')),
  title text not null,
  due_at timestamptz not null,
  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'done', 'not_relevant')),
  done_at timestamptz,
  weight numeric,
  est_remaining_minutes int,
  target_date date,
  is_manual_date boolean not null default false,
  first_seen_at timestamptz not null default now(),
  seen_at timestamptz,
  previous_due_at timestamptz,
  due_changed_at timestamptz,
  missing_since timestamptz,
  removed_at timestamptz,
  pre_connection boolean not null default false,
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, source, source_uid),
  unique (user_id, client_request_id),
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade
);

-- indexes on FK columns (the composite FKs' user_id-leading columns are
-- covered by the unique (user_id, ...) keys where noted) ------------------
create index calendar_source_secrets_user_source_idx on public.calendar_source_secrets (user_id, source_id);
create index sync_runs_user_source_idx on public.sync_runs (user_id, source_id);
create index assignments_user_course_idx on public.assignments (user_id, course_id);
create index assignments_user_due_idx on public.assignments (user_id, due_at);

-- updated_at triggers ---------------------------------------------------
create trigger courses_set_updated_at before update on public.courses
  for each row execute function public.set_updated_at();
create trigger calendar_sources_set_updated_at before update on public.calendar_sources
  for each row execute function public.set_updated_at();
create trigger calendar_source_secrets_set_updated_at before update on public.calendar_source_secrets
  for each row execute function public.set_updated_at();
create trigger sync_runs_set_updated_at before update on public.sync_runs
  for each row execute function public.set_updated_at();
create trigger assignments_set_updated_at before update on public.assignments
  for each row execute function public.set_updated_at();

-- RLS -------------------------------------------------------------------
alter table public.courses enable row level security;
alter table public.calendar_sources enable row level security;
alter table public.calendar_source_secrets enable row level security;
alter table public.sync_runs enable row level security;
alter table public.assignments enable row level security;

revoke all on public.courses, public.calendar_sources, public.calendar_source_secrets,
  public.sync_runs, public.assignments from anon;

-- courses, calendar_sources, assignments: full own-row CRUD
create policy courses_select_own on public.courses for select to authenticated
  using (user_id = (select auth.uid()));
create policy courses_insert_own on public.courses for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy courses_update_own on public.courses for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy courses_delete_own on public.courses for delete to authenticated
  using (user_id = (select auth.uid()));

create policy calendar_sources_select_own on public.calendar_sources for select to authenticated
  using (user_id = (select auth.uid()));
create policy calendar_sources_insert_own on public.calendar_sources for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy calendar_sources_update_own on public.calendar_sources for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy calendar_sources_delete_own on public.calendar_sources for delete to authenticated
  using (user_id = (select auth.uid()));

-- The sync bookkeeping (last_attempt_at, locked_until, consecutive_failures,
-- last_error_code, ...) is written by the server only, so a user cannot defeat
-- the cooldown or hold the lock. A user may change status (e.g. turn sync off).
revoke update on public.calendar_sources from authenticated;
grant update (status) on public.calendar_sources to authenticated;
-- Same for INSERT: a user names only the owner, kind and host. Every other
-- column (id, status, connected_at, the sync bookkeeping) takes its default, so
-- a new row cannot arrive already locked, attempted or disabled.
revoke insert on public.calendar_sources from authenticated;
grant insert (user_id, kind, url_host) on public.calendar_sources to authenticated;

create policy assignments_select_own on public.assignments for select to authenticated
  using (user_id = (select auth.uid()));
create policy assignments_insert_own on public.assignments for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy assignments_update_own on public.assignments for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy assignments_delete_own on public.assignments for delete to authenticated
  using (user_id = (select auth.uid()));

-- calendar_source_secrets: write-only for clients; deliberately NO select policy
create policy calendar_source_secrets_insert_own on public.calendar_source_secrets for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy calendar_source_secrets_update_own on public.calendar_source_secrets for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy calendar_source_secrets_delete_own on public.calendar_source_secrets for delete to authenticated
  using (user_id = (select auth.uid()));

-- Defense in depth: on PG17, RLS with no select policy already returns 0 rows
-- (WHERE and RETURNING also need a select policy). Revoking the privilege turns
-- an accidental future select policy into a loud 42501 instead of a leak.
revoke select on public.calendar_source_secrets from authenticated;

-- Because of the above, a user session cannot upsert, or update/delete with
-- WHERE, on secrets. This definer RPC is the supported "insert or replace".
create function public.put_source_secret(
  p_source_id uuid, p_ciphertext text, p_iv text, p_auth_tag text, p_key_version int
) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.calendar_sources
    where id = p_source_id and user_id = (select auth.uid())
  ) then
    raise exception 'source not found' using errcode = '42501';
  end if;

  insert into public.calendar_source_secrets (source_id, user_id, ciphertext, iv, auth_tag, key_version)
  values (p_source_id, (select auth.uid()), p_ciphertext, p_iv, p_auth_tag, p_key_version)
  on conflict (source_id) do update set
    ciphertext = excluded.ciphertext,
    iv = excluded.iv,
    auth_tag = excluded.auth_tag,
    key_version = excluded.key_version,
    updated_at = now();

  -- A fresh link clears the old failure. A source the user turned off stays off.
  update public.calendar_sources set
    status = case when status = 'disabled' then status else 'active' end,
    consecutive_failures = 0,
    last_error_code = null
  where id = p_source_id;
end;
$$;
revoke execute on function public.put_source_secret(uuid, text, text, text, int) from public, anon;
grant execute on function public.put_source_secret(uuid, text, text, text, int) to authenticated;

-- sync_runs: read-only for clients; written by the service role only
create policy sync_runs_select_own on public.sync_runs for select to authenticated
  using (user_id = (select auth.uid()));
