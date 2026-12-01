-- Stage 3: terms, course aliases, class sessions, exams and calendar markers.
-- All of it is written by the sync (service role) or by the definer RPCs in the
-- next migration; a signed-in user may only read own rows.

-- terms -------------------------------------------------------------------
create table public.terms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null,
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (user_id, id),
  unique (user_id, label, starts_on)
);

-- courses.term_id: deleting a term detaches its courses, it never deletes them.
-- The column list on SET NULL keeps user_id (part of the composite key) intact.
alter table public.courses add column term_id uuid;
alter table public.courses
  add constraint courses_term_fkey foreign key (user_id, term_id)
  references public.terms (user_id, id) on delete set null (term_id);

-- course_aliases: every name a source calls a course by ---------------------
create table public.course_aliases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_id uuid not null,
  source text not null check (source in ('moodle', 'yedion')),
  raw_name text not null,
  name_key text not null,
  confirmed boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, source, name_key),
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade
);

-- class_sessions: lectures and tutorials from the Yedion ---------------------
-- Not student data: a session belongs to the source it came from and goes with it.
create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source_id uuid not null,
  source_uid text not null,
  course_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  session_type text not null default 'unknown' check (session_type in ('lecture', 'tutorial', 'unknown')),
  lecturer text,
  room text,
  cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at >= starts_at),
  unique (user_id, id),
  unique (user_id, source_uid),
  foreign key (user_id, source_id) references public.calendar_sources (user_id, id) on delete cascade,
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade
);

-- exams ---------------------------------------------------------------------
-- source = 'manual', client_request_id and missing_since are for later stages.
create table public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('yedion', 'manual')),
  source_uid text,
  course_id uuid not null,
  kind text not null check (kind in ('midterm', 'moed_a', 'moed_b', 'other')),
  moed int,
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text,
  registered boolean,
  missing_since timestamptz,
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at),
  unique (user_id, id),
  unique (user_id, source, source_uid),
  unique (user_id, client_request_id),
  foreign key (user_id, course_id) references public.courses (user_id, id) on delete cascade
);

-- calendar_markers: holidays and term start/end days -------------------------
create table public.calendar_markers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source_uid text not null,
  kind text not null check (kind in ('holiday', 'term_start', 'term_end')),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at >= starts_at),
  unique (user_id, id),
  unique (user_id, source_uid)
);

-- calendar_sources: each kind lives on exactly one host. A row on any other
-- host can never be synced, and a row of one kind on the other kind's host
-- could otherwise sit in that host's slots.
alter table public.calendar_sources
  add constraint calendar_sources_kind_host_check check (
    (kind = 'moodle' and url_host = 'moodle27.braude.ac.il')
    or (kind = 'yedion' and url_host = 'info.braude.ac.il')
  );

-- indexes on FK columns and the common reads --------------------------------
create index courses_user_term_idx on public.courses (user_id, term_id);
create index course_aliases_user_course_idx on public.course_aliases (user_id, course_id);
create index class_sessions_user_course_idx on public.class_sessions (user_id, course_id);
create index class_sessions_user_source_idx on public.class_sessions (user_id, source_id);
create index class_sessions_user_starts_idx on public.class_sessions (user_id, starts_at);
create index exams_user_course_idx on public.exams (user_id, course_id);
create index exams_user_starts_idx on public.exams (user_id, starts_at);
create index calendar_markers_user_starts_idx on public.calendar_markers (user_id, starts_at);

-- updated_at triggers -------------------------------------------------------
create trigger terms_set_updated_at before update on public.terms
  for each row execute function public.set_updated_at();
create trigger course_aliases_set_updated_at before update on public.course_aliases
  for each row execute function public.set_updated_at();
create trigger class_sessions_set_updated_at before update on public.class_sessions
  for each row execute function public.set_updated_at();
create trigger exams_set_updated_at before update on public.exams
  for each row execute function public.set_updated_at();
create trigger calendar_markers_set_updated_at before update on public.calendar_markers
  for each row execute function public.set_updated_at();

-- RLS: read own rows only -----------------------------------------------------
alter table public.terms enable row level security;
alter table public.course_aliases enable row level security;
alter table public.class_sessions enable row level security;
alter table public.exams enable row level security;
alter table public.calendar_markers enable row level security;

revoke all on public.terms, public.course_aliases, public.class_sessions,
  public.exams, public.calendar_markers from anon, authenticated;
grant select on public.terms, public.course_aliases, public.class_sessions,
  public.exams, public.calendar_markers to authenticated;

create policy terms_select_own on public.terms for select to authenticated
  using (user_id = (select auth.uid()));
create policy course_aliases_select_own on public.course_aliases for select to authenticated
  using (user_id = (select auth.uid()));
create policy class_sessions_select_own on public.class_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy exams_select_own on public.exams for select to authenticated
  using (user_id = (select auth.uid()));
create policy calendar_markers_select_own on public.calendar_markers for select to authenticated
  using (user_id = (select auth.uid()));
