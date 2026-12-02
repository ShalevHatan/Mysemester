-- "מעקב תרגולים": a practice sheet is a record of practice that was done, not a task to close.
-- A new sheet is done when it is entered. Sheets that were entered as tasks and never closed are
-- removed: there is nothing to record for them (study time planned for them goes with them,
-- through the existing foreign key).
delete from public.practice_sheets where done_at is null;
alter table public.practice_sheets alter column done_at set default now();
