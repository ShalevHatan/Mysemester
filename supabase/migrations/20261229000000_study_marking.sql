-- Marking study time (ADR-0020): once it has started, the student says "למדתי" or "לא הספקתי",
-- and what was missed can be planned again at a free time.
--
--   outcome    empty (not marked: every existing row), 'done' or 'missed'.
--   makeup_of  on the make-up copy of a missed row: the row it makes up for. At most one copy per
--              row. The original stays where it was; removing it leaves the copy.
--
-- The student may write `outcome` on their own rows directly (and so skip the "has it started"
-- check below). That is accepted: it is their own data and nobody else reads it.

alter table public.study_allocations
  add column outcome text,
  add column makeup_of uuid,
  add constraint study_allocations_outcome_check check (outcome in ('done', 'missed')),
  add constraint study_allocations_makeup_not_self check (makeup_of <> id),
  -- Only makeup_of is cleared when the original goes: a plain "set null" would clear user_id too.
  add constraint study_allocations_makeup_fkey foreign key (user_id, makeup_of)
    references public.study_allocations (user_id, id) on delete set null (makeup_of),
  add constraint study_allocations_makeup_key unique (user_id, makeup_of);

grant update (outcome) on public.study_allocations to authenticated;
grant insert (makeup_of) on public.study_allocations to authenticated;

-- Marks one study time that has started, and with 'missed' and a day also plans its make-up, in
-- one transaction. Answers the make-up's id, or null when there is none.
-- The row is locked, so a double click or a second tab waits and then finds the row marked: the
-- same mark again answers the make-up that is already there (whatever time was picked this time),
-- and a different mark is refused. Never two make-ups.
--   P0002 not the student's row · 22023 bad arguments · SM001 not started yet
--   SM002 already marked otherwise · SM004 the make-up's time has passed
create function public.mark_allocation(p_id uuid, p_outcome text, p_makeup_day date default null, p_makeup_start time default null)
returns uuid
  language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  -- The wall clock in Jerusalem: days and hours are stored as local time (ADR-0009).
  v_now timestamp := now() at time zone 'Asia/Jerusalem';
  v_row public.study_allocations;
  v_copy uuid;
begin
  if p_outcome is null or p_outcome not in ('done', 'missed')
     or (p_makeup_day is null and p_makeup_start is not null)
     or (p_makeup_day is not null and p_outcome <> 'missed') then
    raise exception 'bad arguments' using errcode = '22023';
  end if;

  select * into v_row from public.study_allocations where id = p_id and user_id = v_user for update;
  if not found then
    raise exception 'no such study time' using errcode = 'P0002';
  end if;
  -- With no hour it starts with its day.
  if v_row.day + coalesce(v_row.start_time, time '00:00') > v_now then
    raise exception 'not started yet' using errcode = 'SM001';
  end if;

  if v_row.outcome is not null then
    if v_row.outcome <> p_outcome then
      raise exception 'already marked' using errcode = 'SM002';
    end if;
    return (select id from public.study_allocations where user_id = v_user and makeup_of = p_id);
  end if;

  update public.study_allocations set outcome = p_outcome where id = p_id;
  if p_makeup_day is null then
    return null;
  end if;

  -- With no hour the make-up has its whole day.
  if p_makeup_day + coalesce(p_makeup_start, time '23:59:59') < v_now then
    raise exception 'the make-up is in the past' using errcode = 'SM004';
  end if;
  -- A failure here (the row cap, a time that crosses midnight) undoes the mark above too.
  insert into public.study_allocations (course_id, assignment_id, practice_sheet_id, day, duration_minutes, start_time, kind, note, makeup_of)
  values (v_row.course_id, v_row.assignment_id, v_row.practice_sheet_id, p_makeup_day, v_row.duration_minutes, p_makeup_start, v_row.kind, v_row.note, p_id)
  returning id into v_copy;
  return v_copy;
end;
$$;
revoke execute on function public.mark_allocation(uuid, text, date, time) from public, anon;
grant execute on function public.mark_allocation(uuid, text, date, time) to authenticated;

-- Takes a mark back, and with it the make-up. Refused while the make-up itself is marked (SM003):
-- the student takes that mark back first. On a row that is not marked it succeeds and changes nothing.
create function public.unmark_allocation(p_id uuid) returns void
  language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_outcome text;
  v_copy public.study_allocations;
begin
  select outcome into v_outcome from public.study_allocations where id = p_id and user_id = v_user for update;
  if not found then
    raise exception 'no such study time' using errcode = 'P0002';
  end if;
  if v_outcome is null then
    return;
  end if;
  select * into v_copy from public.study_allocations where user_id = v_user and makeup_of = p_id for update;
  if found then
    if v_copy.outcome is not null then
      raise exception 'the make-up is marked' using errcode = 'SM003';
    end if;
    delete from public.study_allocations where id = v_copy.id;
  end if;
  update public.study_allocations set outcome = null where id = p_id;
end;
$$;
revoke execute on function public.unmark_allocation(uuid) from public, anon;
grant execute on function public.unmark_allocation(uuid) to authenticated;
