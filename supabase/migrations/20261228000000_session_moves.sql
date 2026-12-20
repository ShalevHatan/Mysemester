-- The student moves one meeting of a Yedion class in the calendar (a drag in the week grid).
--
-- As with a removal (20261220000000), class_sessions belongs to the sync, so a move is a rule of
-- the student's own: the rule of one meeting (on_date), which also says where that meeting is now.
-- A rule with no new place is a removal, as before.

alter table public.session_hides
  add column new_date date,
  add column new_start_time time,
  add column new_end_time time,
  -- A new place is whole or absent.
  add constraint session_hides_move_whole check (num_nonnulls(new_date, new_start_time, new_end_time) in (0, 3)),
  -- Only one meeting moves, never a series, and it stays in its own week (Sunday to Saturday):
  -- the calendar reads class sessions by whole weeks to find the ones that moved.
  add constraint session_hides_move_week check (
    new_date is null or (on_date is not null and (new_date - on_date + weekday) between 0 and 6)
  ),
  add constraint session_hides_move_hours check (new_end_time > new_start_time);

-- Still added or taken back, never edited: moving a meeting again replaces its rule.
grant insert (new_date, new_start_time, new_end_time) on public.session_hides to authenticated;
