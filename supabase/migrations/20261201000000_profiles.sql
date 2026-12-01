create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text, -- nullable: anonymous demo users (stage 11) have no email
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
-- No insert/update/delete policies: rows are created by the trigger below
-- and removed only by the cascade from auth.users.

create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email);
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
