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

revoke select on public.calendar_source_secrets from authenticated;

-- sync_runs: read-only for clients; written by the service role only
create policy sync_runs_select_own on public.sync_runs for select to authenticated
  using (user_id = (select auth.uid()));
