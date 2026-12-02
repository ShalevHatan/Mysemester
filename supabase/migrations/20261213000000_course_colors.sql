-- A different color for each course of a student.
-- The sync picks a color by hashing the course code, so two courses could share one. From now on
-- a new course whose color is already used by the same student gets the first free palette color.
-- The list is the one in src/sync/course-color.ts, in the same order.

create function public.course_palette() returns text[]
  language sql immutable set search_path = '' as $$
  select array['#1d4ed8', '#047857', '#7c3aed', '#c2410c', '#0e7490', '#be185d',
               '#4d7c0f', '#a16207', '#4338ca', '#a21caf', '#475569', '#0f766e'];
$$;
revoke all on function public.course_palette() from public, anon, authenticated;

create function public.courses_distinct_color() returns trigger
  language plpgsql security invoker set search_path = '' as $$
declare
  v_free text;
begin
  if not exists (select 1 from public.courses c where c.user_id = new.user_id and c.color = new.color) then
    return new;
  end if;
  select p.color into v_free
  from unnest(public.course_palette()) with ordinality as p(color, n)
  where not exists (select 1 from public.courses c where c.user_id = new.user_id and c.color = p.color)
  order by p.n
  limit 1;
  -- More courses than colors: the asked color stays.
  new.color := coalesce(v_free, new.color);
  return new;
end;
$$;
revoke all on function public.courses_distinct_color() from public, anon, authenticated;

create trigger courses_distinct_color before insert on public.courses
  for each row execute function public.courses_distinct_color();

-- Existing courses: the oldest course of each color keeps it, the others move to free colors.
do $$
declare
  r record;
  v_free text;
begin
  for r in
    select id, user_id from (
      select id, user_id, created_at,
             row_number() over (partition by user_id, color order by created_at, id) as n
      from public.courses
    ) d
    where n > 1
    order by user_id, created_at, id
  loop
    select p.color into v_free
    from unnest(public.course_palette()) with ordinality as p(color, n)
    where not exists (select 1 from public.courses c where c.user_id = r.user_id and c.color = p.color)
    order by p.n
    limit 1;
    if v_free is not null then
      update public.courses set color = v_free where id = r.id;
    end if;
  end loop;
end;
$$;
